// Per-beat narration generator + stitcher.
//   node lib/narrate.mjs <spec.json>
//
// Generates ONE mp3 per beat (eleven_v3 rushes long Hebrew when given the whole script at once —
// per-beat keeps a calm ~130 wpm), measures each with ffprobe, then stitches a single narration.mp3
// with a lead-in, even gaps, and a tail. Writes <outDir>/narration.json with the measured timeline
// (beat starts + suggested scene starts for the HyperFrames background).
//
// spec.json:
// {
//   "voiceId": "EXAVITQu4vr4xnSDxMaL",
//   "elevenModel": "eleven_v3",
//   "language": "he",
//   "outDir": "projects/agent-he/audio",
//   "lead": 0.6, "gap": 0.8, "tail": 2.4,
//   "beats": [ { "id": "b1", "text": "..." }, ... ]
// }
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";

export async function generateNarration(spec, { ffmpeg, ffprobe, apiKey }) {
  const lead = num(spec.lead, 0.6);
  const gap = num(spec.gap, 0.8);
  const tail = num(spec.tail, 2.4);
  const model = spec.elevenModel || "eleven_v3";
  const language = spec.language || "he";
  const outDir = path.resolve(spec.outDir || "audio");
  const beatsDir = path.join(outDir, "beats");
  fs.mkdirSync(beatsDir, { recursive: true });

  if (!spec.voiceId) throw new Error("spec.voiceId is required");
  if (!Array.isArray(spec.beats) || !spec.beats.length) throw new Error("spec.beats must be a non-empty array");

  // 1. TTS each beat
  const files = [];
  for (const beat of spec.beats) {
    const id = beat.id || `b${files.length + 1}`;
    const file = path.join(beatsDir, `${id}.mp3`);
    process.stdout.write(`  • narrating ${id} … `);
    const buf = await ttsBeat(beat.text, { voiceId: spec.voiceId, model, language, apiKey });
    fs.writeFileSync(file, buf);
    const dur = probeDuration(ffprobe, file);
    files.push({ id, file, duration: dur });
    console.log(`${dur.toFixed(2)}s`);
  }

  // 2. timeline (sequential concat with delays)
  let cursor = lead;
  const beats = files.map((f, i) => {
    const start = cursor;
    cursor += f.duration + (i < files.length - 1 ? gap : 0);
    return { id: f.id, start: round(start), duration: round(f.duration), sceneStart: round(Math.max(0, start - 0.2)) };
  });
  const total = round(cursor + tail);

  // 3. stitch
  const narrationPath = path.join(outDir, "narration.mp3");
  stitch(ffmpeg, files, { lead, gap, tail, out: narrationPath });

  const timeline = { narrationPath, totalDuration: total, lead, gap, tail, beats };
  fs.writeFileSync(path.join(outDir, "narration.json"), JSON.stringify(timeline, null, 2) + "\n");
  return timeline;
}

async function ttsBeat(text, { voiceId, model, language, apiKey }) {
  const resp = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      text,
      model_id: model,
      language_code: language,
      voice_settings: { stability: 0.5, similarity_boost: 0.85, style: 0.15, use_speaker_boost: true },
    }),
  });
  if (!resp.ok) throw new Error(`ElevenLabs ${resp.status}: ${await resp.text()}`);
  return Buffer.from(await resp.arrayBuffer());
}

function probeDuration(ffprobe, file) {
  const r = run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nokey=1", file]);
  const d = parseFloat((r.stdout || "").trim());
  if (!isFinite(d)) throw new Error(`ffprobe could not read duration of ${file}`);
  return d;
}

// Build the adelay/apad/concat filtergraph for any number of beats.
function stitch(ffmpeg, files, { lead, gap, tail, out }) {
  const args = ["-y"];
  for (const f of files) args.push("-i", f.file);
  const parts = [];
  files.forEach((f, i) => {
    const delayMs = Math.round((i === 0 ? lead : gap) * 1000);
    const padded = i === files.length - 1 ? `,apad=pad_dur=${tail}` : "";
    parts.push(`[${i}:a]aresample=44100,adelay=${delayMs}|${delayMs}${padded}[s${i}]`);
  });
  const labels = files.map((_, i) => `[s${i}]`).join("");
  const fc = `${parts.join(";")};${labels}concat=n=${files.length}:v=0:a=1[out]`;
  args.push("-filter_complex", fc, "-map", "[out]", "-ar", "44100", "-ac", "2", out);
  const r = run(ffmpeg, args);
  if (!r.ok) throw new Error(`ffmpeg stitch failed:\n${r.stderr}`);
}

const num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
const round = (n) => Math.round(n * 100) / 100;

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const specPath = process.argv[2];
  if (!specPath) {
    console.error("usage: node lib/narrate.mjs <spec.json>");
    process.exit(2);
  }
  const apiKey = process.env.ELEVEN_API_KEY;
  if (!apiKey) {
    console.error("ELEVEN_API_KEY is not set. Get one at elevenlabs.io → Profile → API key.");
    process.exit(3);
  }
  const cfg = readConfig();
  const tools = resolveTools(cfg);
  const ffmpeg = requireTool(tools, "ffmpeg");
  const ffprobe = requireTool(tools, "ffprobe");
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  console.log(`Narrating ${spec.beats?.length || 0} beats (voice ${spec.voiceId}, ${spec.language || "he"})…`);
  const timeline = await generateNarration(spec, { ffmpeg, ffprobe, apiKey });
  console.log(`\n✓ narration.mp3 — ${timeline.totalDuration}s total`);
  console.log("  scene starts for the bg timeline:", timeline.beats.map((b) => `${b.id}@${b.sceneStart}`).join("  "));
}
