// Preview stills of every look, so the member can choose one.
//   node lib/previews.mjs [he|en] [outDir] [--brand] [--frame side|full|bubble|off|none]
// Builds a one-scene demo per look (no narration, no cost) with the sample presenter (an invented person,
// template/assets/presenter-sample.png), renders one still with HyperFrames, and writes <outDir>/<look>-<lang>.jpg
// plus looks-<lang>.jpg (all looks in a 2×2 sheet). --brand shows the looks in the member's brand colours.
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

export async function previews(lang = "he", outDir = path.join(SKILL_DIR, "looks"), { brand = false, frame = "side" } = {}) {
  const tools = resolveTools(readConfig());
  const ffmpeg = tools.ffmpeg.path || "ffmpeg";
  fs.mkdirSync(outDir, { recursive: true });
  const sample = path.join(SKILL_DIR, "template", "assets", "presenter-sample.png");
  const meta = JSON.parse(fs.readFileSync(path.join(SKILL_DIR, "template", "assets", "presenter-sample.json"), "utf8"));
  const shots = [];
  for (const id of Object.keys(LOOKS)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `look-${id}-`));
    const d = DEMO[lang] || DEMO.en;
    const say = "one two three four five six seven eight nine ten eleven twelve";
    const spec = {
      language: lang, look: id, brand: brand ? undefined : false,
      presenter: { mode: frame === "none" ? "none" : "invented" },
      scenes: [{ id: "s1", type: "points", frame: frame === "none" ? undefined : frame, say, kicker: d.kicker, title: d.title, items: d.items }],
    };
    fs.writeFileSync(path.join(dir, "spec.json"), JSON.stringify(spec));
    const r = await build(path.join(dir, "spec.json"), { draft: true, presenterImage: frame === "none" ? null : sample, presenterMeta: meta });
    const snapDir = path.join(dir, "snap");
    const s = hyperframes(["snapshot", r.bgDir, "--at", String(Math.max(1, r.total - 0.6)), "--no-end", "-o", snapDir]);
    const png = fs.existsSync(snapDir) ? fs.readdirSync(snapDir).find((f) => f.endsWith(".png")) : null;
    if (!png) throw new Error(`snapshot failed for ${id}:\n${(s.stderr || s.stdout).slice(-600)}`);
    const out = path.join(outDir, `${id}-${lang}.jpg`);
    run(ffmpeg, ["-v", "error", "-y", "-i", path.join(snapDir, png), "-vf", "scale=1280:-2", "-q:v", "3", out]);
    shots.push(out);
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`✓ ${LOOKS[id].name} → ${out}`);
  }
  const sheet = path.join(outDir, `looks-${lang}.jpg`);
  const inputs = shots.flatMap((f) => ["-i", f]);
  run(ffmpeg, ["-v", "error", "-y", ...inputs, "-filter_complex", "[0:v][1:v]hstack[a];[2:v][3:v]hstack[b];[a][b]vstack,scale=1920:-2", "-q:v", "3", sheet]);
  console.log(`✓ all looks: ${sheet}`);
  return { shots, sheet };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  const fi = argv.indexOf("--frame");
  const args = argv.filter((a, i) => !a.startsWith("--") && argv[i - 1] !== "--frame");
  await previews(args[0] || "he", args[1] ? path.resolve(args[1]) : undefined, { brand: argv.includes("--brand"), frame: fi >= 0 ? argv[fi + 1] : "side" });
}
