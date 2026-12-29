// One command for the whole film once spec.json is approved:
//   node lib/make.mjs <spec.json> [--look <id>] [--skip-narration] [--from S --to S --out name] [--gemini]
// narrate (Eleven v4 + word timings) → build the page (presenter included) → HyperFrames render → mix + master → QA.
// Paid presenter steps are NOT run here: make the presenter first (lib/presenter.mjs or lib/heygen.mjs), then run this.
// Without a filmed presenter the layouts are still built, with a faint placeholder figure, so the design can be judged.
// --from/--to render an excerpt of the same script (another look, a social cut) into <out>.mp4 without new costs.
import * as fs from "node:fs";
import * as path from "node:path";
import { resolveTools, requireTool, hyperframes } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { generateNarration } from "./narrate.mjs";
import { build } from "./build.mjs";
import { composite } from "./composite.mjs";
import { qa } from "./qa.mjs";

const args = process.argv.slice(2);
const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const specPath = args.find((a, i) => !a.startsWith("--") && !["--look", "--from", "--to", "--out"].includes(args[i - 1]));
if (!specPath) { console.error("usage: node lib/make.mjs <spec.json> [--look studio|workbook|poster|blueprint] [--skip-narration] [--from S --to S --out name] [--gemini]"); process.exit(2); }
const dir = path.dirname(path.resolve(specPath));
const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
const tools = resolveTools(readConfig());
const ffmpeg = requireTool(tools, "ffmpeg");
const ffprobe = requireTool(tools, "ffprobe");
const from = val("--from") != null ? +val("--from") : null;
const to = val("--to") != null ? +val("--to") : null;
const name = val("--out") || (from != null || to != null || val("--look") ? `final-${val("--look") || spec.look || "studio"}${from != null ? `-${from}s` : ""}` : "final");
const bgName = name === "final" ? "bg" : `bg-${name}`;

try {
  const narFile = path.resolve(dir, spec.outDir || "audio", "narration.json");
  if (!args.includes("--skip-narration") || !fs.existsSync(narFile)) {
    console.log("1/5 narration (Eleven v4 + word timings; unchanged lines are re-used for free)");
    await generateNarration(spec, { ffmpeg, ffprobe, specDir: dir });
  } else console.log("1/5 narration: kept the existing take");

  console.log("2/5 page");
  const b = await build(specPath, { lookId: val("--look"), from, to, outDir: bgName });
  console.log(`    look ${b.look}, ${b.total}s, layouts ${b.frames.join(" → ")}, presenter: ${b.presenter}, fonts ${b.fonts.display}/${b.fonts.body}, brand: ${b.brand}`);
  if (b.presenter === "placeholder") console.log("    ! presenter not filmed yet: a placeholder figure holds its place. See SKILL.md section 5.");

  console.log("3/5 HyperFrames render (about 2-3 s of rendering per second of film)");
  const out = path.join(b.bgDir, "out.mp4");
  const r = hyperframes(["render", b.bgDir, "--quality", "high", "--fps", "30", "--output", out]);
  if (!fs.existsSync(out)) throw new Error(`render failed:\n${(r.stderr || r.stdout).slice(-1500)}`);

  console.log("4/5 mix + master");
  const final = composite(ffmpeg, spec, dir, { from: b.from, to: b.to, bgPath: path.relative(dir, out), outPath: `${name}.mp4` });

  console.log("5/5 check");
  await qa(specPath, { video: path.basename(final), gemini: args.includes("--gemini"), from: b.from, to: b.to });
  console.log(`\n✓ film: ${final}`);
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
