// Format B helper: map a pixel in a screenshot to canvas coordinates inside the 1208×680 screen frame,
// accounting for the letterbox produced by object-fit:contain. Use it to place the simulated cursor
// and highlight boxes precisely over UI elements.
//
//   node lib/capture.mjs <imgW> <imgH> <pixelX> <pixelY>   ->  { cx, cy, scale, letterboxTop }
//
// The real screen captures themselves are taken with the Playwright MCP (see SKILL.md / references.md);
// this module only does the geometry.
import * as path from "node:path";
import * as url from "node:url";

// Default Format B frame (1920×1080 canvas). Override if you move the frame in the bg.
export const FRAME = { left: 656, top: 138, width: 1208, height: 680 };

// Map screenshot pixel (ix, iy) → canvas (cx, cy) for an image shown with object-fit:contain.
export function mapPixelToCanvas(imgW, imgH, ix, iy, frame = FRAME) {
  const scale = frame.width / imgW; // contain is width-anchored when the image is wider than the frame ratio
  const displayedH = imgH * scale;
  const letterboxTop = (frame.height - displayedH) / 2;
  return {
    cx: frame.left + ix * scale,
    cy: frame.top + letterboxTop + iy * scale,
    scale,
    letterboxTop,
    displayedH,
  };
}

// For a tall capture that scrolls inside the frame: how far it must travel.
export function scrollDistance(imgW, imgH, frame = FRAME) {
  const displayedH = imgH * (frame.width / imgW);
  return Math.max(0, displayedH - frame.height);
}

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const [iw, ih, ix, iy] = process.argv.slice(2).map(Number);
  if ([iw, ih, ix, iy].some((n) => !isFinite(n))) {
    console.error("usage: node lib/capture.mjs <imgW> <imgH> <pixelX> <pixelY>");
    process.exit(2);
  }
  console.log(JSON.stringify(mapPixelToCanvas(iw, ih, ix, iy), null, 2));
}
