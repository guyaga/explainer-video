// Build the animated background (a HyperFrames composition) from spec.json + the narration timings.
//   node lib/build.mjs <spec.json> [--look clean|night|classroom|bold] [--draft]
//
// Writes <project>/bg/index.html (+ local fonts, gsap, logo). Every scene starts on its narration line,
// and every item can wait for a word ("cue") the narrator says. --draft builds without narration
// (timings estimated from the text) for previews.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { LOOKS, UI, RTL_LANGS } from "./looks.mjs";
import { resolveBrand } from "./brand-source.mjs";
import { SKILL_DIR } from "./config.mjs";
import { localizeFonts } from "./localize-fonts.mjs";

const W = 1920, H = 1080;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// **word** in scene text = accent colour
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<span class="hl">$1</span>');
const r2 = (n) => Math.round(n * 100) / 100;

// ---------- colours ----------
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const isDark = (hex) => lum(hex) < 0.2;

export function paletteFor(look, brand) {
  const p = { ...look.palette };
  const c = brand?.colors || {};
  if (!brand) { p.accentText = p.accent; return p; }
  if (c.accent) p.accent = c.accent;
  const dark = [c.primary, c.secondary, c.text].find((x) => x && isDark(x));
  const light = [c.secondary, c.text, c.primary].find((x) => x && !isDark(x));
  if (look.motion === "punch") {
    if (c.accent) { p.bg = c.accent; p.accent = light || "#FFFFFF"; }
    if (dark) { p.ink = dark; p.surface = dark; }
    if (c.secondary && c.secondary !== c.accent) p.alt = c.secondary;
  } else if (isDark(look.palette.bg)) {
    if (dark) p.bg = dark;
    if (light) p.ink = light;
  } else {
    if (light) p.bg = light;
    if (dark) p.ink = dark;
  }
  // accent used as TEXT must stay readable on the background; fills (badges, bars) keep the brand accent
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  p.accentText = ratio(p.accent, p.bg) >= 2.6 ? p.accent : p.ink;
  return p;
}

// ---------- timing ----------
const norm = (s) => String(s).normalize("NFKD").replace(/[\u0591-\u05C7]/g, "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

function estimateTimeline(spec) {
  let t = 0.5;
  const beats = spec.scenes.map((s, i) => {
    const words = String(s.say || "").replace(/\[[^\]]*\]/g, " ").split(/\s+/).filter(Boolean);
    const dur = Math.max(2.2, words.length / 2.3);
    const ws = words.map((w, k) => ({ text: w, start: t + (k * dur) / words.length, end: t + ((k + 1) * dur) / words.length }));
    const b = { id: s.id || `s${i + 1}`, start: t, duration: dur, end: t + dur, sceneStart: i ? t - 0.25 : 0, words: ws };
    t += dur + 0.6;
    return b;
  });
  return { totalDuration: r2(t + 1.0), beats, estimated: true };
}

function cueTime(beat, cue, after) {
  if (!cue || !beat?.words) return null;
  const c = norm(cue);
  const w = beat.words.find((w) => w.start >= after - 0.01 && norm(w.text).includes(c));
  return w ? Math.max(after, w.start - 0.15) : null;
}

// ---------- scenes ----------
function sceneHtml(s, i, ctx) {
  const ui = ctx.ui;
  const items = (s.items || []).map((it) => (typeof it === "string" ? { text: it } : it));
  const k = s.kicker ? `<div class="kicker a">${rich(s.kicker)}</div>` : "";
  switch (s.type || "points") {
    case "title":
      return `${k}<h1 class="a">${rich(s.title)}</h1>${s.sub ? `<p class="sub a">${rich(s.sub)}</p>` : ""}`;
    case "chapter": {
      const n = s.number ?? ctx.chapterNo;
      return `<div class="chapno a">${String(n).padStart(2, "0")}</div><div class="kicker a">${esc(ui.chapter)} ${n}${ctx.chapters ? ` ${esc(ui.of)} ${ctx.chapters}` : ""}</div><h1 class="a">${rich(s.title)}</h1>`;
    }
    case "big":
      return `${k}<div class="bignum a">${rich(s.title)}</div>${s.sub ? `<p class="sub a">${rich(s.sub)}</p>` : ""}`;
    case "steps":
      return `${k}<h2 class="a">${rich(s.title)}</h2><div class="steps">${items.map((it, j) => `<div class="step item" data-cue="${esc(it.cue || "")}"><div class="badge">${j + 1}</div><div class="stxt">${rich(it.text)}</div></div>`).join(`<div class="arrow item-follow">${ctx.rtl ? "←" : "→"}</div>`)}</div>`;
    case "summary":
      return `<div class="kicker a">${esc(s.kicker || ui.summary)}</div><h2 class="a">${rich(s.title)}</h2><ul class="list check">${items.map((it) => `<li class="item" data-cue="${esc(it.cue || "")}"><span class="mark">✓</span><span>${rich(it.text)}</span></li>`).join("")}</ul>`;
    case "quiz": {
      const letters = ctx.rtl ? ["א", "ב", "ג", "ד"] : ["A", "B", "C", "D"];
      const opts = (s.options || []).map((o) => (typeof o === "string" ? { text: o } : o));
      return `<div class="kicker a">${esc(s.kicker || ui.quiz)}</div><h2 class="a">${rich(s.title)}</h2><div class="opts">${opts.map((o, j) => `<div class="opt item${o.correct ? " correct" : ""}" data-cue="${esc(o.cue || "")}"><span class="letter">${letters[j] || j + 1}</span><span>${rich(o.text)}</span></div>`).join("")}</div>`;
    }
    case "end":
      return `<h1 class="a">${rich(s.title)}</h1>${s.sub ? `<p class="sub a">${rich(s.sub)}</p>` : ""}${ctx.logo ? `<img class="logo a" src="assets/${ctx.logo}" alt="">` : ""}`;
    default: // points
      return `${k}<h2 class="a">${rich(s.title)}</h2><ul class="list">${items.map((it, j) => `<li class="item" data-cue="${esc(it.cue || "")}"><span class="mark">${String(j + 1).padStart(2, "0")}</span><span>${rich(it.text)}</span></li>`).join("")}</ul>`;
  }
}

function css(look, pal, fonts, ctx) {
  const L = ctx.presenter ? 760 : 170, R = ctx.presenter ? 130 : 170;
  const rad = look.radius;
  const k = ctx.presenter ? 1 : 1.22; // more room without a presenter
  const px = (n) => Math.round(n * k) + "px";
  const grid = look.motion === "draw" ? `background-image:linear-gradient(${pal.ink}0d 1px,transparent 1px),linear-gradient(90deg,${pal.ink}0d 1px,transparent 1px);background-size:80px 80px;` : "";
  return `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:${pal.bg}}
body{font-family:"${fonts.body}",sans-serif;color:${pal.ink};-webkit-font-smoothing:antialiased}
#root{position:relative;width:${W}px;height:${H}px}
.scene{position:absolute;inset:0;background:${pal.bg};overflow:hidden;${grid}}
.scene.alt{background:${pal.alt || pal.surface}}
.zone{position:absolute;left:${L}px;right:${R}px;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:34px;direction:${ctx.dir};text-align:start}
.kicker{font-size:${px(28)};font-family:"${ctx.rtl ? fonts.body : look.mono || fonts.body}",sans-serif;font-weight:700;letter-spacing:${ctx.rtl ? "0" : ".14em"};text-transform:${ctx.rtl ? "none" : "uppercase"};color:${pal.accentText}}
h1,h2{text-wrap:balance}
h1{font-family:"${fonts.display}",sans-serif;font-weight:${look.weights.display};font-size:${px(look.motion === "punch" ? 150 : 112)};line-height:1.02;letter-spacing:${ctx.rtl ? "0" : "-.02em"}}
h2{font-family:"${fonts.display}",sans-serif;font-weight:${look.weights.display};font-size:${px(look.motion === "punch" ? 104 : 80)};line-height:1.06;letter-spacing:${ctx.rtl ? "0" : "-.015em"}}
.sub{font-size:${px(40)};line-height:1.35;color:${pal.muted};max-width:1150px;font-weight:${look.weights.body}}
.hl{color:${pal.accentText};${look.motion === "pop" ? `background:linear-gradient(transparent 58%,${pal.highlight} 58%);color:inherit;padding:0 6px;` : ""}}
.list{list-style:none;display:flex;flex-direction:column;gap:26px;margin-top:6px}
.list li{display:flex;align-items:baseline;gap:26px;font-size:${px(44)};line-height:1.3;font-weight:${look.weights.body}}
.list .mark{font-family:"${look.mono || fonts.display}",sans-serif;font-weight:800;font-size:30px;color:${pal.accentText};min-width:56px}
.list.check .mark{font-size:40px}
${look.motion === "pop" ? `.list li,.opt,.step{background:${pal.surface};border-radius:${rad}px;padding:22px 34px;box-shadow:0 10px 30px rgba(0,0,0,.07)}` : ""}
${look.motion === "clean" || look.motion === "rise" ? `.list li{border-top:2px solid ${pal.ink}1f;padding-top:22px}` : ""}
.steps{display:flex;flex-direction:row;align-items:stretch;gap:22px;margin-top:10px}
.step{flex:1;display:flex;flex-direction:column;gap:18px;padding:30px;border:2px solid ${pal.ink}26;border-radius:${rad}px;background:${look.motion === "punch" ? pal.surface : "transparent"};color:${look.motion === "punch" ? pal.accent : pal.ink}}
.badge{width:64px;height:64px;border-radius:${rad ? "50%" : "0"};background:${pal.accent};color:${look.motion === "punch" ? pal.surface : pal.bg};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:34px;font-family:"${fonts.display}",sans-serif}
.stxt{font-size:${px(36)};line-height:1.3;font-weight:${look.weights.body}}
.arrow{align-self:center;font-size:48px;color:${pal.accentText};font-family:sans-serif}
.opts{display:grid;grid-template-columns:1fr 1fr;gap:22px}
.opt{display:flex;align-items:center;gap:22px;font-size:${px(40)};padding:24px 30px;border:2px solid ${pal.ink}2e;border-radius:${rad}px}
.letter{width:58px;height:58px;flex:none;border-radius:${rad ? "50%" : "0"};border:2px solid ${pal.accent};color:${pal.accent};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:30px}
.opt.revealed{background:${pal.accent};color:${isDark(pal.accent) ? "#fff" : "#111"};border-color:${pal.accent}}
.opt.revealed .letter{border-color:currentColor;color:inherit}
.opt.dim{opacity:.35}
.chapno{font-family:"${fonts.display}",sans-serif;font-weight:900;font-size:260px;line-height:.85;color:${pal.accentText}}
.bignum{font-family:"${fonts.display}",sans-serif;font-weight:900;font-size:300px;line-height:.9;color:${pal.accentText}}
.logo{max-height:120px;max-width:420px;object-fit:contain;margin-top:20px}
.bar{position:absolute;left:0;bottom:0;height:10px;width:${W}px;background:${pal.accent};transform-origin:${ctx.rtl ? "right" : "left"} center}
.rule{position:absolute;top:120px;${ctx.rtl ? "right" : "left"}:${ctx.rtl ? R : L}px;width:220px;height:6px;background:${pal.accent};transform-origin:${ctx.rtl ? "right" : "left"} center}
`;
}

function motionFrom(look, rtl) {
  const dx = rtl ? 40 : -40;
  switch (look.motion) {
    case "draw": return `{x:${dx},opacity:0,duration:.6,ease:"power2.out"}`;
    case "pop": return `{scale:.86,opacity:0,duration:.55,ease:"back.out(1.8)"}`;
    case "punch": return `{scale:1.18,opacity:0,duration:.35,ease:"power4.out"}`;
    default: return `{y:44,opacity:0,duration:.7,ease:"power3.out"}`;
  }
}

// ---------- build ----------
export async function build(specPath, { lookId, draft = false } = {}) {
  const specDir = path.dirname(path.resolve(specPath));
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const look = LOOKS[lookId || spec.look || "clean"];
  if (!look) throw new Error(`unknown look "${lookId || spec.look}". Looks: ${Object.keys(LOOKS).join(", ")}`);
  const lang = (spec.language || "en").slice(0, 2);
  const rtl = RTL_LANGS.includes(lang);
  const ui = UI[lang] || UI.en;

  const resolved = spec.brand === false ? { brand: null } : await resolveBrand({ skillDir: SKILL_DIR, interactive: false, projectDir: specDir });
  const brand = resolved.brand;
  const pal = paletteFor(look, brand);
  const bt = brand?.typography || {};
  const fontSet = look.fonts[rtl ? "he" : "en"];
  const fonts = {
    display: (rtl ? bt.rtl : bt.headline) || fontSet.display,
    body: (rtl ? bt.rtl : bt.body) || fontSet.body,
  };

  const narFile = path.resolve(specDir, spec.outDir || "audio", "narration.json");
  const tl = !draft && fs.existsSync(narFile) ? JSON.parse(fs.readFileSync(narFile, "utf8")) : estimateTimeline(spec);
  if (tl.beats.length !== spec.scenes.length) throw new Error(`narration has ${tl.beats.length} lines but spec has ${spec.scenes.length} scenes: run narrate again`);
  const total = r2(spec.totalDuration && !tl.estimated ? Math.max(spec.totalDuration, tl.totalDuration) : tl.totalDuration);

  const bgDir = path.resolve(specDir, "bg");
  const assets = path.join(bgDir, "assets");
  fs.mkdirSync(assets, { recursive: true });
  let logo = null;
  const logoSrc = spec.logoPath ? path.resolve(specDir, spec.logoPath) : resolved.resolved?.logo;
  if (logoSrc && fs.existsSync(logoSrc)) { logo = "logo" + path.extname(logoSrc); fs.copyFileSync(logoSrc, path.join(assets, logo)); }

  const ctx = { rtl, dir: rtl ? "rtl" : "ltr", ui, logo, presenter: (spec.presenter?.mode || "none") !== "none", chapters: spec.scenes.filter((s) => s.type === "chapter").length, chapterNo: 0 };
  const from = motionFrom(look, rtl);
  const scenesHtml = [];
  const js = [];
  spec.scenes.forEach((s, i) => {
    if (s.type === "chapter") ctx.chapterNo++;
    const b = tl.beats[i];
    const start = i === 0 ? 0 : b.sceneStart;
    const end = i < spec.scenes.length - 1 ? tl.beats[i + 1].sceneStart : total;
    const id = `sc${i + 1}`;
    const alt = look.motion === "punch" && i % 2 === 1 ? " alt" : "";
    scenesHtml.push(`<div class="scene clip${alt}" id="${id}" data-start="${r2(start)}" data-duration="${r2(end - start)}" data-track-index="${(i % 2) + 1}"><div class="zone">${sceneHtml(s, i, ctx)}</div></div>`);
    const t0 = r2(start);
    if (look.motion !== "punch") js.push(`tl.from("#${id}",{opacity:0,duration:.45,ease:"power1.out"},${t0});`);
    js.push(`tl.from("#${id} .a",{...${from},stagger:.12},${r2(t0 + 0.2)});`);
    // items: on their cue word, else spread over the line
    const n = (s.items || s.options || []).length;
    let after = b.start + 0.4;
    const span = Math.max(0.6, (b.end - after - 0.4) / Math.max(1, n));
    for (let j = 0; j < n; j++) {
      const it = (s.items || s.options)[j];
      const cue = typeof it === "object" ? it.cue : null;
      const t = cueTime(b, cue, after) ?? after + (j ? span : 0.25);
      after = t;
      js.push(`tl.from(document.querySelectorAll("#${id} .item")[${j}],{...${from}},${r2(t)});`);
      if (s.type === "steps" && j > 0) js.push(`tl.from(document.querySelectorAll("#${id} .arrow")[${j - 1}],{opacity:0,duration:.3},${r2(t)});`);
    }
    if (s.type === "quiz") {
      const rt = cueTime(b, s.revealCue, b.start) ?? r2(b.start + (b.end - b.start) * 0.75);
      const on = isDark(pal.accent) ? "#FFFFFF" : "#111111";
      js.push(`tl.to("#${id} .opt.correct",{backgroundColor:"${pal.accent}",borderColor:"${pal.accent}",color:"${on}",duration:.3},${r2(rt)});`);
      js.push(`tl.to("#${id} .opt.correct .letter",{borderColor:"${on}",color:"${on}",duration:.3},${r2(rt)});`);
      js.push(`tl.to("#${id} .opt:not(.correct)",{opacity:.35,duration:.3},${r2(rt)});`);
    }
  });
  if ((spec.mode || "explainer") === "lesson") js.push(`tl.fromTo("#bar",{scaleX:0},{scaleX:1,duration:${total},ease:"none"},0);`);

  const families = [...new Set([fonts.display, fonts.body, look.mono].filter(Boolean))];
  const fontUrl = `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f.replace(/ /g, "+")}:wght@400;500;700;800;900`).join("&")}&display=swap`;
  await ensureGsap(assets);
  const html = `<!doctype html>
<!-- explainer-video · look: ${look.name} · ${lang} (${ctx.dir}) · built by lib/build.mjs: edit spec.json and rebuild, or edit this file by hand -->
<html lang="${lang}" dir="${ctx.dir}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=${W}, height=${H}">
<link href="${fontUrl}" rel="stylesheet">
<script src="assets/gsap.min.js"></script>
<style>${css(look, pal, fonts, ctx)}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${W}" data-height="${H}">
${scenesHtml.join("\n")}
${spec.mode === "lesson" ? '<div class="bar clip" id="bar" data-start="0" data-duration="' + total + '" data-track-index="3"></div>' : ""}
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${js.join("\n")}
window.__timelines["main"] = tl;
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(bgDir, "index.html"), html);
  await localizeFonts(bgDir, fontUrl);
  return { bgDir, total, look: look.name, dir: ctx.dir, fonts, estimated: !!tl.estimated, brand: resolved.source || "none" };
}

async function ensureGsap(assets) {
  const dest = path.join(assets, "gsap.min.js");
  if (fs.existsSync(dest)) return;
  const local = path.join(SKILL_DIR, "template", "assets", "gsap.min.js");
  if (fs.existsSync(local)) return fs.copyFileSync(local, dest);
  const r = await fetch("https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js");
  if (!r.ok) throw new Error("could not download gsap");
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const specPath = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--look");
  if (!specPath) { console.error("usage: node lib/build.mjs <spec.json> [--look clean|night|classroom|bold] [--draft]"); process.exit(2); }
  const li = args.indexOf("--look");
  try {
    const r = await build(specPath, { lookId: li >= 0 ? args[li + 1] : undefined, draft: args.includes("--draft") });
    console.log(`✓ ${r.bgDir}${path.sep}index.html  look=${r.look}  ${r.dir}  ${r.total}s  fonts=${r.fonts.display}/${r.fonts.body}  brand=${r.brand}${r.estimated ? "  (draft timing)" : ""}`);
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
