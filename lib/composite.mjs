// Final composite: presenter (transparent) over the HyperFrames background + logo + narration + music.
//   node lib/composite.mjs <spec.json>
//
// Handles BOTH formats:
//   format "A" — presenter overlaid full-frame on the left, animated graphics on the right (logo bottom-right).
//   format "B" — presenter cropped to a left figure beside a real screen capture (logo usually baked into the bg).
//
// VP9 alpha is dropped by ffmpeg's `overlay` inside a filtergraph, so the .webm is first transcoded to
// ProRes 4444 (.mov) which carries alpha cleanly.
//
// spec.json fields used:
//   { "format":"A"|"B", "bgPath", "presenterWebm", "narrationPath", "musicPath"?, "logoPath"?,
//     "outPath", "totalDuration", "cropB"?:{w,h,x,y} }
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";

export function transcodeAlpha(ffmpeg, webm, outMov) {
  const r = run(ffmpeg, [
    "-y", "-c:v", "libvpx-vp9", "-i", webm,
    "-an", "-pix_fmt", "yuva444p10le", "-c:v", "prores_ks", "-profile:v", "4", outMov,
  ]);
  if (!r.ok) throw new Error(`alpha transcode failed:\n${r.stderr}`);
  return outMov;
}

export function composite(ffmpeg, spec) {
  const format = (spec.format || "A").toUpperCase();
  const dur = Number(spec.totalDuration);
  if (!isFinite(dur) || dur <= 0) throw new Error("spec.totalDuration must be a positive number");
  const bg = must(spec.bgPath, "bgPath");
  const presenterWebm = must(spec.presenterWebm, "presenterWebm");
  const narration = must(spec.narrationPath, "narrationPath");
  const music = spec.musicPath && fs.existsSync(spec.musicPath) ? spec.musicPath : null;
  let logo = spec.logoPath && fs.existsSync(spec.logoPath) ? spec.logoPath : null;
  if (logo && !/\.(png|jpe?g|webp)$/i.test(logo)) {
    // ffmpeg's overlay can't rasterize SVG — keep the logo on the HyperFrames end card instead.
    console.log(`• note: logo "${path.basename(logo)}" isn't a raster — skipping the ffmpeg watermark (use a PNG for the overlay).`);
    logo = null;
  }
  const out = must(spec.outPath, "outPath");
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });

  // 1. transcode presenter to ProRes 4444 (alpha)
  const presenterMov = path.join(path.dirname(path.resolve(out)), "presenter_alpha.mov");
  console.log("• transcoding presenter webm → ProRes 4444 …");
  transcodeAlpha(ffmpeg, presenterWebm, presenterMov);

  // 2. assemble inputs (track indices as we add)
  const inputs = [bg, presenterMov, narration];
  const I = { bg: 0, pres: 1, nar: 2 };
  if (music) { I.mus = inputs.length; inputs.push(music); }
  if (logo) { I.logo = inputs.length; inputs.push(logo); }

  // 3. video chain
  const fcParts = [];
  if (format === "B") {
    const c = spec.cropB || { w: 600, h: 1080, x: 60, y: 0 };
    fcParts.push(`[${I.pres}:v]crop=${c.w}:${c.h}:${c.x}:${c.y}[pres]`);
    if (logo) {
      fcParts.push(`[${I.bg}:v][pres]overlay=0:0[base]`);
      fcParts.push(`[${I.logo}:v]scale=-1:50,format=rgba,colorchannelmixer=aa=0.9[lg]`);
      fcParts.push(`[base][lg]overlay=W-w-44:H-h-40[v]`);
    } else {
      fcParts.push(`[${I.bg}:v][pres]overlay=0:0[v]`);
    }
  } else {
    // format A — presenter full-frame, logo bottom-right
    if (logo) {
      fcParts.push(`[${I.bg}:v][${I.pres}:v]overlay=0:0[base]`);
      fcParts.push(`[${I.logo}:v]scale=-1:50,format=rgba,colorchannelmixer=aa=0.9[lg]`);
      fcParts.push(`[base][lg]overlay=W-w-44:H-h-40[v]`);
    } else {
      fcParts.push(`[${I.bg}:v][${I.pres}:v]overlay=0:0[v]`);
    }
  }

  // 4. audio chain
  const narVol = format === "B" ? 1.0 : 1.0;
  const musVol = format === "B" ? 0.18 : 0.22;
  if (music) {
    const fadeOut = Math.max(0, dur - 4);
    fcParts.push(`[${I.nar}:a]volume=${narVol}[nar]`);
    fcParts.push(`[${I.mus}:a]volume=${musVol},afade=t=in:st=0:d=1.5,afade=t=out:st=${fadeOut}:d=2.5[mus]`);
    fcParts.push(`[nar][mus]amix=inputs=2:duration=longest:dropout_transition=0:normalize=0[a]`);
  } else {
    fcParts.push(`[${I.nar}:a]volume=${narVol}[a]`);
  }

  const args = ["-y"];
  for (const inp of inputs) args.push("-i", inp);
  args.push(
    "-filter_complex", fcParts.join(";"),
    "-map", "[v]", "-map", "[a]", "-t", String(dur),
    "-c:v", "libx264", "-preset", "slow", "-crf", format === "B" ? "18" : "17",
    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", out,
  );
  console.log(`• compositing format ${format} → ${out} …`);
  const r = run(ffmpeg, args);
  if (!r.ok) throw new Error(`composite failed:\n${r.stderr}`);
  return out;
}

const must = (v, name) => {
  if (!v) throw new Error(`spec.${name} is required`);
  if (!fs.existsSync(v) && name !== "outPath") throw new Error(`spec.${name} not found: ${v}`);
  return v;
};

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const specPath = process.argv[2];
  if (!specPath) {
    console.error("usage: node lib/composite.mjs <spec.json>");
    process.exit(2);
  }
  const ffmpeg = requireTool(resolveTools(readConfig()), "ffmpeg");
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const out = composite(ffmpeg, spec);
  console.log(`\n✓ ${out}`);
}
