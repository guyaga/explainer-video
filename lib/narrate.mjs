// Per-scene narration with Eleven v4 + word timestamps, then one stitched narration.mp3.
//   node lib/narrate.mjs <spec.json>
//
// Route, best first:
//   1. the official ElevenLabs CLI (`elevenlabs auth login`, or ELEVENLABS_API_KEY in the environment)
//   2. the ElevenLabs REST API directly, with ELEVENLABS_API_KEY (the old ELEVEN_API_KEY works too)
//
// Each scene's `say` is narrated on its own (better pacing; a fix costs one line), measured,
// and joined with a lead-in, even gaps and a tail. Writes <outDir>/narration.json:
//   { totalDuration, lead, gap, tail, beats:[{id,start,duration,end,sceneStart,words:[{text,start,end}]}] }
// Word times are on the film clock (seconds from the start of narration.mp3).
// The text sent to the voice has your saved spellings applied; after narrating, the shared voice check listens back
// to every line (written / heard / fix) before anything is paid. --redo s3 retakes a line, --no-check skips the check.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { homedir } from "node:os";
import { run, cli, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { elevenKey } from "./keys.mjs";
import { applyList, checkLines, polish } from "./voicecheck.mjs";

const VOICE_SKILL = path.join(homedir(), ".claude", "skills", "ai-voice-audio", "scripts", "el.mjs");
export const voiceSkillInstalled = () => fs.existsSync(VOICE_SKILL);

export function sceneLines(spec) {
  const list = Array.isArray(spec.scenes) && spec.scenes.length ? spec.scenes : spec.beats || [];
  return list.map((s, i) => ({ id: s.id || `s${i + 1}`, text: s.say ?? s.text ?? "" })).filter((s) => s.text.trim());
}

export async function generateNarration(spec, { ffmpeg, ffprobe, specDir }) {
  const lead = num(spec.lead, 0.5);
  const gap = num(spec.gap, 0.6);
  const tail = num(spec.tail, 1.6);
  const model = spec.elevenModel && !/v3|v2|flash|turbo_v2/.test(spec.elevenModel) ? spec.elevenModel : "eleven_v4";
  const language = spec.language || "en";
  const voice = spec.voiceId || "EXAVITQu4vr4xnSDxMaL";
  const outDir = path.resolve(specDir, spec.outDir || "audio");
  const linesDir = path.join(outDir, "lines");
  fs.mkdirSync(linesDir, { recursive: true });
  const lines = sceneLines(spec);
  if (!lines.length) throw new Error("spec.scenes[].say is empty: write the narration first");

  const files = [];
  for (const [i, line] of lines.entries()) {
    const file = path.join(linesDir, `${line.id}.mp3`);
    process.stdout.write(`  • ${line.id} … `);
    fs.writeFileSync(path.join(linesDir, `${line.id}.txt`), line.text);   // the script the voice check compares with
    const words = await ttsLine({ ...line, text: applyList(line.text) }, { voice, model, language, file, ffprobe, prevText: lines[i - 1]?.text, nextText: lines[i + 1]?.text });
    const dur = probeDuration(ffprobe, file);
    files.push({ ...line, file, duration: dur, words });
    console.log(`${dur.toFixed(2)}s`);
  }

  let cursor = lead;
  const beats = files.map((f, i) => {
    const start = cursor;
    cursor += f.duration + (i < files.length - 1 ? gap : 0);
    return {
      id: f.id,
      start: r2(start),
      duration: r2(f.duration),
      end: r2(start + f.duration),
      sceneStart: r2(Math.max(0, start - (i === 0 ? start : 0.25))),
      words: f.words.map((w) => ({ text: w.text, start: r3(start + w.start), end: r3(start + w.end) })),
    };
  });
  const total = r2(cursor + tail);
  const narrationPath = path.join(outDir, "narration.mp3");
  stitch(ffmpeg, files, { lead, gap, tail, out: narrationPath });
  // the default free polish (subtle EQ, de-esser, -16 LUFS), picked in a blind test; timing is untouched
  const pol = narrationPath.replace(/\.mp3$/, ".polish.wav");
  if (polish(narrationPath, pol) && run(ffmpeg, ["-y", "-i", pol, "-c:a", "libmp3lame", "-q:a", "2", narrationPath]).ok) fs.rmSync(pol, { force: true });
  const timeline = { schema: "explainer-narration/2", narrationPath, totalDuration: total, model, voiceId: voice, language, lead, gap, tail, beats };
  fs.writeFileSync(path.join(outDir, "narration.json"), JSON.stringify(timeline, null, 2) + "\n");
  return timeline;
}

async function ttsLine(line, { voice, model, language, file, ffprobe, prevText, nextText }) {
  const timingsFile = file.replace(/\.mp3$/, ".timings.json");
  // re-use an unchanged line: same words, voice, model and language → no new cost
  const sig = JSON.stringify({ text: line.text, voice, model, language });
  const sigFile = file.replace(/\.mp3$/, ".sig.json");
  if (fs.existsSync(file) && fs.existsSync(timingsFile) && fs.existsSync(sigFile) && fs.readFileSync(sigFile, "utf8") === sig) {
    process.stdout.write("(unchanged) ");
    return JSON.parse(fs.readFileSync(timingsFile, "utf8")).words || [];
  }
  const words = await ttsFresh(line, { voice, model, language, file, timingsFile, prevText, nextText });
  fs.writeFileSync(sigFile, sig);
  return words;
}

// Route 1: the official ElevenLabs CLI (`npm i -g @elevenlabs/cli`, then `elevenlabs auth login`, or a key in the env).
// Route 2: the ai-voice-audio skill script, if a member has the old version with scripts/el.mjs.
// Route 3: the REST API with ELEVENLABS_API_KEY (the old ELEVEN_API_KEY also works).
export function elevenCli() {
  const tools = resolveTools(readConfig());
  if (!tools.elevenlabs?.found) return null;
  const st = cli(tools.elevenlabs.path, ["auth", "status", "--format", "json"]);
  const loggedIn = /"logged_in"\s*:\s*true/.test(st.stdout);
  const { key } = elevenKey();
  return loggedIn || key ? { bin: tools.elevenlabs.path, loggedIn, key } : { bin: tools.elevenlabs.path, loggedIn: false, key: "" , unusable: true };
}

async function ttsFresh(line, { voice, model, language, file, timingsFile, prevText, nextText }) {
  const settings = { stability: 0.5, similarity_boost: 0.8 }; // on Eleven v4 only these two apply
  let j = null;
  const cl = elevenCli();
  if (cl && !cl.unusable) {
    // the request body goes in through stdin (--json -), so Hebrew text never passes through a shell
    const body = { text: line.text, model_id: model, language_code: language, voice_settings: settings,
      ...(prevText ? { previous_text: prevText } : {}), ...(nextText ? { next_text: nextText } : {}) };
    const args = ["text-to-speech", "convert_with_timestamps", "--voice-id", voice, "--json", "-", "--format", "json"];
    // a key is passed through the environment only, never on the command line
    const env = { ...process.env, ...(cl.key && !cl.loggedIn ? { ELEVENLABS_API_KEY: cl.key } : {}) };
    const r = cli(cl.bin, args, { env, input: JSON.stringify(body) });
    if (r.ok) { try { j = JSON.parse(r.stdout); } catch { j = null; } }
    if (!j) process.stdout.write("(CLI failed, trying the API) ");
  }
  if (!j && voiceSkillInstalled()) {
    const txt = file.replace(/\.mp3$/, ".txt");
    fs.writeFileSync(txt, line.text, "utf8");
    const r = run(process.execPath, [VOICE_SKILL, "tts", "--file", txt, "--voice", voice, "--model", model, "--lang", language, "--timestamps", "-o", file]);
    if (!r.ok) throw new Error(`voice skill failed for ${line.id}:\n${r.stderr || r.stdout}`);
    return JSON.parse(fs.readFileSync(timingsFile, "utf8")).words || [];
  }
  if (!j) {
    const { key } = elevenKey();
    if (!key) throw new Error("No ElevenLabs connection. Install the CLI (npm i -g @elevenlabs/cli) and run `elevenlabs auth login`, or set ELEVENLABS_API_KEY. Run `node setup.mjs`.");
    const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ text: line.text, model_id: model, language_code: language, voice_settings: settings,
        ...(prevText ? { previous_text: prevText } : {}), ...(nextText ? { next_text: nextText } : {}) }),
    });
    if (!resp.ok) throw new Error(`ElevenLabs ${resp.status}: ${(await resp.text()).slice(0, 400)}`);
    j = await resp.json();
  }
  fs.writeFileSync(file, Buffer.from(j.audio_base64, "base64"));
  const words = wordsFromAlignment(j.alignment || j.normalized_alignment);
  fs.writeFileSync(timingsFile, JSON.stringify({ schema: "voice-timings/1", audio: path.basename(file), text: line.text, words }, null, 2));
  return words;
}

// Character alignment → spoken words (audio tags like [warm] are skipped).
function wordsFromAlignment(al) {
  if (!al?.characters) return [];
  const out = [];
  let cur = null, depth = 0;
  const flush = () => { if (cur && cur.text.trim()) out.push(cur); cur = null; };
  al.characters.forEach((ch, i) => {
    if (ch === "[") { flush(); depth++; return; }
    if (ch === "]") { depth = Math.max(0, depth - 1); return; }
    if (depth || /\s/.test(ch)) { if (!depth) flush(); return; }
    if (!cur) cur = { text: "", start: al.character_start_times_seconds[i], end: 0 };
    cur.text += ch;
    cur.end = al.character_end_times_seconds[i];
  });
  flush();
  return out;
}

function probeDuration(ffprobe, file) {
  const r = run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nokey=1", file]);
  const d = parseFloat((r.stdout || "").trim());
  if (!isFinite(d)) throw new Error(`ffprobe could not read duration of ${file}`);
  return d;
}

function stitch(ffmpeg, files, { lead, gap, tail, out }) {
  const args = ["-y"];
  for (const f of files) args.push("-i", f.file);
  const parts = files.map((f, i) => {
    const ms = Math.round((i === 0 ? lead : gap) * 1000);
    return `[${i}:a]aresample=44100,adelay=${ms}|${ms}${i === files.length - 1 ? `,apad=pad_dur=${tail}` : ""}[s${i}]`;
  });
  const fc = `${parts.join(";")};${files.map((_, i) => `[s${i}]`).join("")}concat=n=${files.length}:v=0:a=1[out]`;
  args.push("-filter_complex", fc, "-map", "[out]", "-ar", "44100", "-ac", "2", out);
  const r = run(ffmpeg, args);
  if (!r.ok) throw new Error(`ffmpeg stitch failed:\n${r.stderr}`);
}

const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const specPath = process.argv[2];
  if (!specPath) { console.error("usage: node lib/narrate.mjs <spec.json>"); process.exit(2); }
  const tools = resolveTools(readConfig());
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const specDir = path.dirname(path.resolve(specPath));
  const redo = process.argv.indexOf("--redo");
  if (redo > 0) for (const id of String(process.argv[redo + 1] || "").split(",")) fs.rmSync(path.join(path.resolve(specDir, spec.outDir || "audio"), "lines", `${id}.sig.json`), { force: true });
  console.log(`Narrating ${sceneLines(spec).length} lines (Eleven v4, ${spec.language || "en"}, via ${elevenCli() && !elevenCli().unusable ? "the ElevenLabs CLI" : "the ElevenLabs API"})…`);
  const t = await generateNarration(spec, { ffmpeg: requireTool(tools, "ffmpeg"), ffprobe: requireTool(tools, "ffprobe"), specDir: path.dirname(path.resolve(specPath)) });
  console.log(`\n✓ ${t.narrationPath} — ${t.totalDuration}s`);
  console.log("  scene starts:", t.beats.map((b) => `${b.id}@${b.sceneStart}`).join("  "));
  if (!process.argv.includes("--no-check")) {
    const code = checkLines(spec, specDir);
    if (code !== 0) {
      console.log("\nFix before the presenter: a misread word -> node scripts/voicecheck/vc.mjs say \"word=spelling\" (saved for next time), " +
        "then run narrate again (only changed lines are re-voiced); a one-off slip -> narrate again with --redo <line id>.");
      process.exit(code);
    }
  }
}
