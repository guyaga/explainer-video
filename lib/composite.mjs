// Final film: background (HyperFrames render) + optional presenter + narration + optional music.
//   node lib/composite.mjs <spec.json>
//
// Presenter handling:
//   none            → background + audio only
//   avatar (.webm)  → transparent presenter on the left (VP9 alpha → ProRes 4444 first, or ffmpeg drops it)
//   photo / .mp4    → presenter in a framed box on the left (no transparency)
// Paths in spec.json are relative to the spec's folder: bg/out.mp4, audio/narration.mp3, music.mp3, final.mp4.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";

export function composite(ffmpeg, spec, dir) {
  const P = (p) => (p ? path.resolve(dir, p) : null);
  const nar = JSON.parse(fs.readFileSync(path.resolve(dir, spec.outDir || "audio", "narration.json"), "utf8"));
  const dur = Math.max(Number(spec.totalDuration) || 0, nar.totalDuration);
  const bg = P(spec.bgPath || "bg/out.mp4");
  const narration = nar.narrationPath;
  const music = spec.musicPath && fs.existsSync(P(spec.musicPath)) ? P(spec.musicPath) : null;
  const mode = spec.presenter?.mode || "none";
  const presenter = mode !== "none" ? P(spec.presenterPath || (fs.existsSync(P("presenter.webm")) ? "presenter.webm" : "presenter.mp4")) : null;
  const out = P(spec.outPath || "final.mp4");
  for (const [n, f] of [["background", bg], ["narration", narration], ["presenter", presenter]]) if (f && !fs.existsSync(f)) throw new Error(`${n} not found: ${f}`);

  const inputs = [bg, narration];
  const fc = [];
  let v = "[0:v]";
  if (presenter) {
    let pres = presenter;
    if (/\.webm$/i.test(presenter)) {
      pres = path.join(path.dirname(out), "presenter_alpha.mov");
      console.log("• presenter webm → ProRes 4444 (keeps transparency)…");
      const r = run(ffmpeg, ["-y", "-c:v", "libvpx-vp9", "-i", presenter, "-an", "-pix_fmt", "yuva444p10le", "-c:v", "prores_ks", "-profile:v", "4", pres]);
      if (!r.ok) throw new Error(`alpha transcode failed:\n${r.stderr.slice(-800)}`);
      inputs.push(pres);
      fc.push(`[2:v]scale=-2:1080,crop=720:1080:(iw-720)/2:0[p]`, `[0:v][p]overlay=20:0[v]`);
    } else {
      inputs.push(pres);
      fc.push(`[2:v]scale=-2:760,crop=560:760,pad=572:772:6:6:color=white[p]`, `[0:v][p]overlay=110:160[v]`);
    }
    v = "[v]";
  }
  let a = "[1:a]";
  if (music) {
    const mi = inputs.length;
    inputs.push(music);
    fc.push(`[${mi}:a]aloop=loop=-1:size=2e9,atrim=0:${dur},volume=${spec.musicVolume ?? 0.2},afade=t=in:st=0:d=1.2,afade=t=out:st=${Math.max(0, dur - 2.5)}:d=2.5[m]`);
    fc.push(`[1:a][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`);
    a = "[a]";
  }
  const args = ["-y"];
  for (const i of inputs) args.push("-i", i);
  if (fc.length) args.push("-filter_complex", fc.join(";"));
  args.push("-map", v === "[0:v]" ? "0:v" : v, "-map", a === "[1:a]" ? "1:a" : a, "-t", String(dur),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out);
  console.log(`• compositing (${mode === "none" ? "no presenter" : mode}${music ? " + music" : ""}) → ${out}`);
  const r = run(ffmpeg, args);
  if (!r.ok) throw new Error(`composite failed:\n${r.stderr.slice(-1500)}`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const specPath = process.argv[2];
  if (!specPath) { console.error("usage: node lib/composite.mjs <spec.json>"); process.exit(2); }
  const ffmpeg = requireTool(resolveTools(readConfig()), "ffmpeg");
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  try { console.log(`\n✓ ${composite(ffmpeg, spec, path.dirname(path.resolve(specPath)))}`); }
  catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
