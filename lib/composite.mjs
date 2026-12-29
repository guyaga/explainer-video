// Final film: the rendered page (presenter included) + the narration + an optional music bed, mastered.
//   node lib/composite.mjs <spec.json> [--from S --to S]
//
// Sound: the original narration is the only voice (a presenter's own audio is never used). Music loops to length,
// fades in and out, and ducks under the voice with a sidechain compressor (about 10 dB under speech). The mix is
// then normalised in two passes to about -15 LUFS (-1.5 dBTP), the range social platforms and course sites expect.
// Paths in spec.json are relative to the spec's folder: bg/out.mp4, audio/narration.mp3, music.mp3, final.mp4.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";

export function composite(ffmpeg, spec, dir, { from = null, to = null, bgPath, outPath } = {}) {
  const P = (p) => (p ? path.resolve(dir, p) : null);
  const nar = JSON.parse(fs.readFileSync(path.resolve(dir, spec.outDir || "audio", "narration.json"), "utf8"));
  const full = Math.max(Number(spec.totalDuration) || 0, nar.totalDuration);
  const T0 = from ?? 0, T1 = to ?? full, dur = +(T1 - T0).toFixed(3);
  const bg = P(bgPath || spec.bgPath || "bg/out.mp4");
  const narration = nar.narrationPath;
  const music = spec.musicPath && fs.existsSync(P(spec.musicPath)) ? P(spec.musicPath) : null;
  const out = P(outPath || spec.outPath || "final.mp4");
  for (const [n, f] of [["background", bg], ["narration", narration]]) if (!fs.existsSync(f)) throw new Error(`${n} not found: ${f}`);
  const mixWav = out.replace(/\.mp4$/i, ".mix.wav");

  // 1. mix (voice first, music ducked under it)
  const vol = spec.musicVolume ?? 0.5;
  const inputs = ["-i", narration];
  const fc = [`[0:a]aresample=48000,atrim=${T0}:${T1},asetpts=PTS-STARTPTS,apad=whole_dur=${dur},atrim=0:${dur},asplit=2[v][sc]`];
  if (music) {
    inputs.push("-stream_loop", "-1", "-i", music);
    fc.push(`[1:a]aresample=48000,atrim=${T0}:${T0 + dur},asetpts=PTS-STARTPTS,volume=${vol},afade=t=in:st=0:d=${T0 ? 0.4 : 1.2},afade=t=out:st=${Math.max(0, dur - 2.2)}:d=2.2[m]`);
    fc.push(`[m][sc]sidechaincompress=threshold=0.02:ratio=8:attack=25:release=420:makeup=1[md]`);
    fc.push(`[v][md]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`);
  } else fc.push(`[v]anull[a]`, `[sc]anullsink`);
  let r = run(ffmpeg, ["-v", "error", "-y", ...inputs, "-filter_complex", fc.join(";"), "-map", "[a]", "-ac", "2", "-ar", "48000", mixWav]);
  if (!r.ok) throw new Error(`mix failed:\n${r.stderr.slice(-1200)}`);

  // 2. loudness, two passes (measure, then a linear correction)
  const target = spec.loudness ?? -15;
  const m = run(ffmpeg, ["-v", "info", "-i", mixWav, "-af", `loudnorm=I=${target}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"]);
  const j = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf("{"), m.stderr.lastIndexOf("}") + 1));
  const ln = `loudnorm=I=${target}:TP=-1.5:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;

  // 3. picture + mastered sound
  const vin = T0 && !bgPath ? ["-ss", String(T0), "-i", bg] : ["-i", bg];
  r = run(ffmpeg, ["-v", "error", "-y", ...vin, "-i", mixWav, "-map", "0:v", "-map", "1:a", "-af", `${ln},aresample=48000`, "-t", String(dur),
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]);
  if (!r.ok) throw new Error(`composite failed:\n${r.stderr.slice(-1500)}`);
  fs.rmSync(mixWav, { force: true });
  console.log(`• mixed: narration${music ? ` + music (ducked, volume ${vol})` : ""}, mastered to ${target} LUFS → ${out}`);
  return out;
}

// Measure a finished file's integrated loudness and true peak.
export function loudness(ffmpeg, file) {
  const m = run(ffmpeg, ["-v", "info", "-i", file, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const j = JSON.parse(m.stderr.slice(m.stderr.lastIndexOf("{"), m.stderr.lastIndexOf("}") + 1));
  return { lufs: +j.input_i, tp: +j.input_tp };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : null; };
  const specPath = args.find((a, i) => !a.startsWith("--") && !["--from", "--to"].includes(args[i - 1]));
  if (!specPath) { console.error("usage: node lib/composite.mjs <spec.json> [--from S --to S]"); process.exit(2); }
  const ffmpeg = requireTool(resolveTools(readConfig()), "ffmpeg");
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  try { console.log(`\n✓ ${composite(ffmpeg, spec, path.dirname(path.resolve(specPath)), { from: val("--from"), to: val("--to") })}`); }
  catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
