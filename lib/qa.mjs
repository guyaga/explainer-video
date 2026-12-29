// Check a finished film before showing it.
//   node lib/qa.mjs <spec.json> [--video final.mp4] [--gemini]
//
// 1. Frame sheet (qa/sheet.jpg): the middle of every scene and the moment after every layout change, labelled.
//    Look at it yourself: right-to-left text, nothing over the face, no word cut off, no empty frame.
// 2. Lip sync (presenter route B or HeyGen): mouth movement against the narration's loudness, per line, compared
//    with the same measure on the presenter's own take (mouths open a little before the sound). + means lips late.
// 3. Loudness: integrated LUFS and true peak (aim for -14 to -16 LUFS, peak under -1 dBTP).
// 4. --gemini: one Gemini Helium pass over a small proxy of the film (GEMINI_API_KEY, about $0.01). Treat what it says
//    as leads to check on the frames, not as facts.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { geminiKey } from "./keys.mjs";
import { loudness } from "./composite.mjs";

const r2 = (n) => Math.round(n * 100) / 100;

export function frameSheet(ffmpeg, video, times, out) {
  const dir = path.join(path.dirname(out), "frames");
  fs.mkdirSync(dir, { recursive: true });
  const files = times.map(({ t, label }, i) => {
    const f = path.join(dir, `f${String(i).padStart(2, "0")}.png`);
    const txt = String(label).replace(/[:\\']/g, " ");
    run(ffmpeg, ["-v", "error", "-y", "-ss", t.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=640:-2,drawbox=x=0:y=0:w=640:h=34:color=black@0.6:t=fill,drawtext=text='${txt}':x=10:y=8:fontsize=20:fontcolor=white`, f]);
    return f;
  }).filter((f) => fs.existsSync(f));
  const cols = 3, rows = Math.ceil(files.length / cols);
  const ins = files.flatMap((f) => ["-i", f]);
  const pads = [];
  for (let k = files.length; k < rows * cols; k++) { ins.push("-f", "lavfi", "-i", "color=c=black:s=640x360:d=1"); pads.push(k); }
  const rowsF = [];
  for (let r = 0; r < rows; r++) rowsF.push(`${[0, 1, 2].map((c) => `[${r * cols + c}:v]`).join("")}hstack=3[r${r}]`);
  const fc = rows > 1 ? `${rowsF.join(";")};${Array.from({ length: rows }, (_, r) => `[r${r}]`).join("")}vstack=${rows}` : rowsF[0].replace(/\[r0\]$/, "");
  run(ffmpeg, ["-v", "error", "-y", ...ins, "-filter_complex", fc, "-frames:v", "1", "-q:v", "3", out]);
  return out;
}

// mouth movement (frame-to-frame change in the mouth area) vs narration loudness, both at 30 per second
export function lipSync(ffmpeg, presenterVideo, meta, narrationPath, { from = 0, to = null } = {}) {
  const { w, h, face } = meta;
  const fh = face.h * h;
  const mw = Math.round(fh * 0.7), mh = Math.round(fh * 0.42);
  const mx = Math.round(face.cx * w - mw / 2), my = Math.round(face.cy * h + fh * 0.12);
  const seg = to ? ["-ss", String(from), "-t", String(to - from)] : [];
  const v = run(ffmpeg, ["-v", "error", ...seg, "-i", presenterVideo, "-vf", `fps=30,crop=${mw}:${mh}:${mx}:${my},scale=32:16,format=gray`, "-f", "rawvideo", "-"], { encoding: "buffer" });
  const fr = 32 * 16;
  const nV = Math.floor(v.stdout.length / fr);
  const mouth = [];
  for (let i = 1; i < nV; i++) {
    let s = 0;
    for (let k = 0; k < fr; k++) s += Math.abs(v.stdout[i * fr + k] - v.stdout[(i - 1) * fr + k]);
    mouth.push(s / fr);
  }
  const a = run(ffmpeg, ["-v", "error", ...seg, "-i", narrationPath, "-ac", "1", "-ar", "6000", "-f", "s16le", "-"], { encoding: "buffer" });
  const pcm = new Int16Array(a.stdout.buffer, a.stdout.byteOffset, Math.floor(a.stdout.length / 2));
  const env = [];
  for (let i = 0; i * 200 < pcm.length; i++) { let s = 0; for (let k = i * 200; k < Math.min(pcm.length, (i + 1) * 200); k++) s += pcm[k] * pcm[k]; env.push(Math.sqrt(s / 200)); }
  // the mouth moves when loudness changes, so compare with the envelope's rate of change
  const denv = env.slice(1).map((x, i) => Math.abs(x - env[i]));
  const n = Math.min(mouth.length, denv.length);
  const z = (arr) => { const m = arr.reduce((p, c) => p + c, 0) / arr.length; const sd = Math.sqrt(arr.reduce((p, c) => p + (c - m) ** 2, 0) / arr.length) || 1; return arr.map((x) => (x - m) / sd); };
  const A = z(mouth.slice(0, n)), B = z(denv.slice(0, n));
  let best = { lag: 0, r: -1 };
  for (let lag = -15; lag <= 15; lag++) {
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) { const j = i + lag; if (j < 0 || j >= n) continue; s += A[j] * B[i]; c++; }
    const r = s / Math.max(1, c);
    if (r > best.r) best = { lag, r };
  }
  return { offsetMs: Math.round((best.lag * 1000) / 30), r: r2(best.r) };
}

export async function geminiPass(ffmpeg, video, spec, out) {
  const { key } = geminiKey();
  if (!key) return { skipped: "no GEMINI_API_KEY" };
  const proxy = out.replace(/\.json$/, ".proxy.mp4");
  run(ffmpeg, ["-v", "error", "-y", "-i", video, "-vf", "scale=960:-2,fps=15", "-c:v", "libx264", "-crf", "30", "-preset", "fast", "-c:a", "aac", "-b:a", "64k", proxy]);
  const lines = (spec.scenes || []).map((s, i) => `${i + 1}. ${s.say}`).join("\n");
  const prompt = `You are checking a short ${spec.language === "he" ? "Hebrew (right-to-left)" : spec.language || ""} explainer video before delivery. ` +
    `A presenter talks; animated text and graphics appear beside her. The narration script is:\n${lines}\n\n` +
    `Watch and listen to the whole video. Report only real problems, each with a timestamp: (1) on-screen text in the wrong reading direction, mirrored, ` +
    `with words in the wrong order, or cut off; (2) any text or graphic covering the presenter's face; (3) lips clearly out of sync with the voice ` +
    `(say how much and where); (4) visual glitches: flicker, a frame of black, the presenter's edges showing a green fringe; (5) audio problems: music too ` +
    `loud over speech, clicks, missing words. Answer as JSON: {"issues":[{"t":"mm:ss","kind":"...","what":"..."}],"overall":"one sentence"}.`;
  const body = { contents: [{ role: "user", parts: [{ inline_data: { mime_type: "video/mp4", data: fs.readFileSync(proxy).toString("base64") } }, { text: prompt }] }], generationConfig: { responseMimeType: "application/json" } };
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent", { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
  const j = await r.json();
  fs.rmSync(proxy, { force: true });
  const t = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || JSON.stringify(j).slice(0, 400);
  let res;
  try { res = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); } catch { res = { raw: t }; }
  res.usage = j.usageMetadata;
  fs.writeFileSync(out, JSON.stringify(res, null, 2));
  return res;
}

export async function qa(specPath, { video, gemini = false, from = null, to = null } = {}) {
  const dir = path.dirname(path.resolve(specPath));
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const tools = resolveTools(readConfig());
  const ffmpeg = requireTool(tools, "ffmpeg");
  const film = path.resolve(dir, video || spec.outPath || "final.mp4");
  const nar = JSON.parse(fs.readFileSync(path.resolve(dir, spec.outDir || "audio", "narration.json"), "utf8"));
  const T0 = from ?? 0, T1 = to ?? nar.totalDuration;
  const qdir = path.join(dir, "qa");
  fs.mkdirSync(qdir, { recursive: true });
  const times = [];
  nar.beats.forEach((b, i) => {
    const s = (spec.scenes[i] || {});
    const next = nar.beats[i + 1]?.sceneStart ?? T1;
    const start = i ? b.sceneStart : 0;
    if (next <= T0 || start >= T1) return;
    const a = Math.max(start, T0), z = Math.min(next, T1);
    times.push({ t: Math.min(z - 0.1, a + 1.0) - T0, label: `${(Math.min(z - 0.1, a + 1.0)).toFixed(1)}s ${s.id || i + 1} ${s.frame || ""} in` });
    times.push({ t: Math.max(a, z - 0.6) - T0, label: `${(Math.max(a, z - 0.6)).toFixed(1)}s ${s.id || i + 1} full` });
  });
  const sheet = frameSheet(ffmpeg, film, times, path.join(qdir, `${path.basename(film, ".mp4")}.sheet.jpg`));
  console.log(`✓ frame sheet: ${sheet}  (look: RTL order, nothing on the face, no cut-off words)`);
  const L = loudness(ffmpeg, film);
  console.log(`✓ loudness: ${L.lufs} LUFS, true peak ${L.tp} dBTP ${L.lufs <= -13.5 && L.lufs >= -16.5 ? "(in range)" : "(OUT OF RANGE: aim for -14 to -16)"}`);
  let lips = null;
  const metaF = path.join(dir, "presenter", "meta.json");
  const pv = [path.join(dir, "presenter", "take.aligned.mp4"), path.join(dir, "presenter.webm")].find((f) => fs.existsSync(f));
  if (fs.existsSync(metaF) && pv) {
    const meta = JSON.parse(fs.readFileSync(metaF, "utf8"));
    // Mouths open a little before the sound, so the raw measure has a natural lead. The presenter's own take,
    // measured against its own audio, gives that baseline; we report the difference from it, per line.
    const take = path.join(dir, "presenter", "take.mp4");
    const base = fs.existsSync(take) ? lipSync(ffmpeg, take, meta, take).offsetMs : -200;
    const per = nar.beats.map((b, i) => {
      const a = Math.max(T0, i ? b.sceneStart : 0), z = Math.min(T1, nar.beats[i + 1]?.sceneStart ?? T1);
      if (z - a < 2) return null;
      const m = lipSync(ffmpeg, pv, meta, nar.narrationPath, { from: a, to: z });
      return { line: i + 1, offsetMs: m.offsetMs - base, r: m.r };
    }).filter(Boolean);
    const worst = per.reduce((w, p) => (Math.abs(p.offsetMs) > Math.abs(w.offsetMs) ? p : w), { offsetMs: 0 });
    lips = { baseMs: base, per, worstMs: worst.offsetMs };
    const ok = Math.abs(worst.offsetMs) <= 200;
    console.log(`✓ lip sync per line (ms, + = lips late): ${per.map((p) => `${p.line}:${p.offsetMs >= 0 ? "+" : ""}${p.offsetMs}`).join("  ")} ${ok ? "(within 200 ms)" : "(CHECK the worst line by eye and ear)"}`);
    console.log("   This is a rough measure (mouth movement against loudness). Watch one line with sound before you deliver.");
  }
  let gem = null;
  if (gemini) {
    gem = await geminiPass(ffmpeg, film, spec, path.join(qdir, `${path.basename(film, ".mp4")}.gemini.json`));
    console.log(`✓ Gemini Helium: ${gem.skipped || gem.overall || "see json"}`);
    for (const i of gem.issues || []) console.log(`   ${i.t}  ${i.kind}: ${i.what}`);
  }
  return { sheet, loudness: L, lips, gemini: gem };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const specPath = args.find((a, i) => !a.startsWith("--") && !["--video", "--from", "--to"].includes(args[i - 1]));
  if (!specPath) { console.error("usage: node lib/qa.mjs <spec.json> [--video final.mp4] [--gemini] [--from S --to S]"); process.exit(2); }
  try { await qa(specPath, { video: val("--video"), gemini: args.includes("--gemini"), from: val("--from") != null ? +val("--from") : null, to: val("--to") != null ? +val("--to") : null }); }
  catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
