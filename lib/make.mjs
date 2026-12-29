// One command for the whole film once spec.json is approved:
//   node lib/make.mjs <spec.json> [--look <id>] [--skip-narration]
// narrate (Eleven v4 + word timings) → build the background → HyperFrames render → frame check sheet → composite.
// The HeyGen presenter is NOT made here (it costs money): run lib/heygen.mjs check / run --pay first,
// then make.mjs picks up presenter.webm / presenter.mp4 from the project folder.
import * as fs from "node:fs";
import * as path from "node:path";
import { resolveTools, requireTool, run, hyperframes } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { generateNarration } from "./narrate.mjs";
import { build } from "./build.mjs";
import { composite } from "./composite.mjs";

const args = process.argv.slice(2);
const specPath = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--look");
if (!specPath) { console.error("usage: node lib/make.mjs <spec.json> [--look clean|night|classroom|bold] [--skip-narration]"); process.exit(2); }
const li = args.indexOf("--look");
const dir = path.dirname(path.resolve(specPath));
const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
const tools = resolveTools(readConfig());
const ffmpeg = requireTool(tools, "ffmpeg");
const ffprobe = requireTool(tools, "ffprobe");

try {
  const narFile = path.resolve(dir, spec.outDir || "audio", "narration.json");
  if (!args.includes("--skip-narration") || !fs.existsSync(narFile)) {
    console.log("1/4 narration (Eleven v4 + word timings)");
    await generateNarration(spec, { ffmpeg, ffprobe, specDir: dir });
  } else console.log("1/4 narration: kept the existing take");

  console.log("2/4 background");
  const b = await build(specPath, { lookId: li >= 0 ? args[li + 1] : undefined });
  console.log(`    look ${b.look}, ${b.dir}, ${b.total}s, fonts ${b.fonts.display}, brand: ${b.brand}`);

  console.log("3/4 HyperFrames render (about 2-3 s of rendering per second of film)");
  const out = path.join(b.bgDir, "out.mp4");
  const r = hyperframes(["render", b.bgDir, "--quality", "looks", "--fps", "30", "--output", out]);
  if (!fs.existsSync(out)) throw new Error(`render failed:\n${(r.stderr || r.stdout).slice(-1500)}`);

  console.log("4/4 composite");
  const final = composite(ffmpeg, { ...spec, bgPath: "bg/out.mp4" }, dir);

  // a 6-frame sheet to look at before showing the user
  const dur = b.total;
  const shots = [0.1, 0.3, 0.45, 0.6, 0.8, 0.97].map((f, i) => {
    const png = path.join(dir, `check_${i}.png`);
    run(ffmpeg, ["-v", "error", "-y", "-ss", String((dur * f).toFixed(2)), "-i", final, "-frames:v", "1", "-vf", "scale=640:-2", png]);
    return png;
  });
  const sheet = path.join(dir, "check.jpg");
  run(ffmpeg, ["-v", "error", "-y", ...shots.flatMap((s) => ["-i", s]), "-filter_complex", "[0][1][2]hstack=3[a];[3][4][5]hstack=3[b];[a][b]vstack", sheet]);
  shots.forEach((s) => fs.rmSync(s, { force: true }));
  console.log(`\n✓ film: ${final}\n✓ check sheet: ${sheet}  (look at it: text direction, cut-off words, empty frames)`);
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
