// Preview frames of every look, so the member can choose one.
//   node lib/previews.mjs [he|en] [outDir] [--brand]
// Builds a one-scene demo per look (no narration, no cost), renders one still with HyperFrames,
// and writes <outDir>/<look>-<lang>.jpg plus looks.jpg (all looks side by side).
// --brand applies the member's brand (brand-kit or brand.json) so they see the looks in their colours.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import * as os from "node:os";
import { LOOKS } from "./looks.mjs";
import { build } from "./build.mjs";
import { run, resolveTools, hyperframes } from "./env.mjs";
import { readConfig, SKILL_DIR } from "./config.mjs";

const DEMO = {
  he: { kicker: "הסבר בדקה", title: "מה עושה **סוכן AI**?", items: ["מתכנן את הצעדים לבד", "משתמש בכלים כמו חיפוש", "בודק את התוצאה בסוף"] },
  en: { kicker: "One-minute explainer", title: "What does an **AI agent** do?", items: ["Plans the steps itself", "Uses tools like web search", "Checks the result at the end"] },
};

export async function previews(lang = "he", outDir = path.join(SKILL_DIR, "looks"), { brand = false } = {}) {
  const tools = resolveTools(readConfig());
  const ffmpeg = tools.ffmpeg.path || "ffmpeg";
  fs.mkdirSync(outDir, { recursive: true });
  const shots = [];
  for (const id of Object.keys(LOOKS)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `look-${id}-`));
    const d = DEMO[lang] || DEMO.en;
    const spec = { language: lang, look: id, brand: brand ? undefined : false, presenter: { mode: "none" }, scenes: [{ id: "s1", type: "points", say: "one two three four five six seven eight nine ten eleven twelve", kicker: d.kicker, title: d.title, items: d.items }] };
    fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
    const r = await build(path.join(dir, "spec.json"), { draft: true });
    const snapDir = path.join(dir, "snap");
    const s = hyperframes(["snapshot", r.bgDir, "--at", String(Math.max(1, r.total - 0.6)), "--no-end", "-o", snapDir]);
    const png = fs.existsSync(snapDir) ? fs.readdirSync(snapDir).find((f) => f.endsWith(".png")) : null;
    if (!png) throw new Error(`snapshot failed for ${id}:\n${(s.stderr || s.stdout).slice(-600)}`);
    const out = path.join(outDir, `${id}-${lang}.jpg`);
    run(ffmpeg, ["-y", "-i", path.join(snapDir, png), "-vf", "scale=960:-2", "-q:v", "4", out]);
    shots.push(out);
    console.log(`✓ ${LOOKS[id].name} → ${out}`);
  }
  const sheet = path.join(outDir, `looks-${lang}.jpg`);
  const inputs = shots.flatMap((f) => ["-i", f]);
  run(ffmpeg, ["-y", ...inputs, "-filter_complex", "[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack", "-q:v", "4", sheet]);
  console.log(`✓ all looks: ${sheet}`);
  return { shots, sheet };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  await previews(args[0] || "he", args[1] ? path.resolve(args[1]) : undefined, { brand: process.argv.includes("--brand") });
}
