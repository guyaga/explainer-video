// Build the film page (a HyperFrames composition) from spec.json + the narration timings + the presenter.
//   node lib/build.mjs <spec.json> [--look studio|workbook|poster|blueprint] [--draft] [--from S --to S]
//
// Writes <project>/bg/index.html (+ local fonts, gsap, presenter, logo). Every scene starts on its narration line,
// items land on the word the narrator says ("cue"), **highlighted** words light up when they are spoken, and the
// presenter moves between layouts (full, side, bubble, off) with graphics kept clear of the face by construction.
// --draft builds without narration (timings estimated) for free previews. --from/--to build a short excerpt.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { LOOKS, UI, RTL_LANGS, resolveLookId } from "./looks.mjs";
import { resolveBrand } from "./brand-source.mjs";
import { SKILL_DIR, readConfig } from "./config.mjs";
import { run, resolveTools } from "./env.mjs";
import { localizeFonts } from "./localize-fonts.mjs";
import { CSS } from "./look-css.mjs";

const W = 1920, H = 1080;
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r2 = (n) => Math.round(n * 100) / 100;
const norm = (s) => String(s).normalize("NFKD").replace(/[\u0591-\u05C7]/g, "").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();

// Weights each family really has on Google Fonts (asking for a missing weight breaks the whole CSS request).
const FONT_WEIGHTS = {
  "Secular One": [400], "Suez One": [400], "Karantina": [400, 700], "Heebo": [400, 500, 600, 700, 800],
  "Rubik": [400, 500, 700, 900], "Archivo": [400, 600, 800, 900], "Inter": [400, 500, 600], "Young Serif": [400],
  "Anton": [400], "Space Grotesk": [400, 500, 700], "IBM Plex Sans": [400, 500, 600],
};
const weightOf = (fam, want) => { const ws = FONT_WEIGHTS[fam] || [400, 700]; return ws.reduce((b, w) => (w <= want && w > b ? w : b), ws[0]); };
// average advance width per em, to size headlines so they fit their zone (deterministic, no layout pass)
const ADV = { "Secular One": 0.56, "Suez One": 0.6, "Karantina": 0.36, "Archivo": 0.62, "Young Serif": 0.6, "Anton": 0.44, "Space Grotesk": 0.58, "Heebo": 0.52, "Rubik": 0.54, "Inter": 0.55, "IBM Plex Sans": 0.55 };

// ---------- colours ----------
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const isDark = (hex) => lum(hex) < 0.2;
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// Brand colours go into the roles the look names (look.brand); text that would lose contrast falls back to the look's ink.
export function paletteFor(look, brand) {
  const p = { ...look.palette };
  const c = brand?.colors || {};
  if (brand) {
    const dark = [c.primary, c.secondary, c.text].find((x) => x && isDark(x));
    if (c.accent && look.brand.accent) p[look.brand.accent] = c.accent;
    if (dark && look.brand.dark) p[look.brand.dark] = dark;
  }
  const base = p.bg;
  p.accentText = contrast(p.accent, base) >= 3 ? p.accent : (isDark(base) ? "#FFFFFF" : p.ink);
  p.onAccent = isDark(p.accent) ? "#FFFFFF" : "#111111";
  return p;
}

// ---------- timing ----------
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
function wordTime(beat, cue, after = 0) {
  if (!cue || !beat?.words) return null;
  const c = norm(cue);
  if (!c) return null;
  const w = beat.words.find((w) => w.start >= after - 0.01 && (norm(w.text).includes(c) || (c.length > 3 && c.includes(norm(w.text)) && norm(w.text).length > 2)));
  return w ? w.start : null;
}

// ---------- presenter geometry ----------
// Everything is derived from where the face is in the presenter video (meta.face, fractions of the frame).
// Each layout returns the wrapper transform (x, y, s), the clip circle (bubble), and the text zone that stays clear of it.
function layouts(meta, rtl, bar) {
  const { w, h } = meta;
  const Fx = meta.face.cx * w, Fy = meta.face.cy * h, Fh = meta.face.h * h;
  const halfW = (s) => Math.min(0.5 * w, 2.0 * Fh) * s;
  const side = (sx) => (rtl ? sx : W - sx); // presenter sits on the reading-end side
  const zone = (inner) => (rtl ? { left: inner, right: 150 } : { left: 150, right: W - inner });
  const big = 9999;
  const L = {};
  { // full: presenter large, title beside
    const s = 340 / Fh, X = side(560), Y = 390;
    L.full = { x: X - Fx * s, y: Y - Fy * s, s, clip: big, disc: 0, zone: zone(rtl ? X + halfW(s) + 50 : X - halfW(s) - 50), faceX: X, faceY: Y };
  }
  { // side: presenter medium at the side, graphics build in the rest
    const s = 238 / Fh, X = side(440), Y = 330;
    L.side = { x: X - Fx * s, y: Y - Fy * s, s, clip: big, disc: 0, zone: zone(rtl ? X + halfW(s) + 60 : X - halfW(s) - 60), faceX: X, faceY: Y };
  }
  { // bubble: a circle in the lower corner, graphics take the frame
    const R = 178, Cx = side(300), Cy = H - 270 - (bar ? 20 : 0);
    const s = (R * 1.02) / Fh, cyl = Fy + 0.45 * Fh;
    L.bubble = { x: Cx - Fx * s, y: Cy - cyl * s, s, clip: R / s, disc: 1, cx: Fx, cy: cyl, zone: zone(rtl ? Cx + R + 80 : Cx - R - 80), faceX: Cx, faceY: Cy, R };
  }
  { // off: the presenter steps out to the side
    const s = L.side.s, X = rtl ? -halfW(s) - 120 : W + halfW(s) + 120, Y = 330;
    L.off = { x: X - Fx * s, y: Y - Fy * s, s, clip: big, disc: 0, zone: zone(rtl ? 160 : W - 160), faceX: X, faceY: Y };
  }
  for (const k of Object.keys(L)) { L[k].cxl = L[k].cx ?? Fx; L[k].cyl = L[k].cy ?? Fy + 0.45 * Fh; }
  return L;
}
const NO_PRESENTER_ZONE = (rtl) => ({ left: 190, right: 190 });

function autoFrame(s, i, n) {
  if (s.frame) return s.frame;
  if (i === 0) return "full";
  if (i === n - 1) return "full"; // the presenter comes back big for the close: a bookend with the opening
  if (["big", "chapter"].includes(s.type)) return "off";
  if (["steps", "quiz", "summary"].includes(s.type)) return "bubble";
  return "side";
}

// ---------- text helpers ----------
// split a line into word spans; **marked** words become highlight targets. Punctuation stays with its word
// ("AI**?" keeps the question mark on AI), so right-to-left lines never get a stray space before "?".
function words(s, cls = "w") {
  let inHl = false, group = -1;
  return String(s ?? "").split(/\s+/).filter(Boolean).map((tok) => {
    let html = "", isHl = false;
    for (const [k, part] of tok.split("**").entries()) {
      if (k > 0) { inHl = !inHl; if (inHl) group++; }
      if (!part) continue;
      if (inHl) { isHl = true; html += `<span class="hl" data-g="${group}">${esc(part)}<i class="hlbar"></i></span>`; }
      else html += esc(part);
    }
    return `<span class="${cls}${isHl ? " hlw" : ""}"><span class="wi">${html}</span></span>`;
  }).join(" ");
}
const plain = (s) => String(s ?? "").replace(/\*\*/g, "");
// a headline size that fits `lines` lines in the zone width
function fit(text, base, zoneW, lines, fam, min = 40) {
  const adv = ADV[fam] || 0.56;
  const longest = Math.max(...plain(text).split(/\s+/).map((w) => w.length), 1);
  let size = base;
  while (size > min && (plain(text).length * adv * size > zoneW * lines * 0.92 || longest * adv * size > zoneW * 0.95)) size -= 4;
  return size;
}

// ---------- scenes ----------
function sceneHtml(s, i, ctx) {
  const ui = ctx.ui;
  const zw = ctx.zoneW;
  const items = (s.items || []).map((it) => (typeof it === "string" ? { text: it } : it));
  const F = ctx.fonts;
  const k = s.kicker ? `<div class="kick a"><span class="kl"></span><span>${esc(plain(s.kicker))}</span></div>` : "";
  const T = ctx.T;
  switch (s.type || "points") {
    case "title": {
      const fs1 = fit(s.title, T.h1, zw, 2, F.display);
      return `${k}<h1 class="ttl" style="font-size:${fs1}px">${words(s.title)}</h1>${s.sub ? `<p class="sub a">${esc(plain(s.sub))}</p>` : ""}`;
    }
    case "chapter": {
      const n = s.number ?? ctx.chapterNo;
      return `<div class="chapno a"><span dir="ltr">${String(n).padStart(2, "0")}</span></div><div class="kick a"><span class="kl"></span><span>${esc(ui.chapter)} ${n}${ctx.chapters ? ` ${esc(ui.of)} ${ctx.chapters}` : ""}</span></div><h1 class="ttl" style="font-size:${fit(s.title, T.h1, zw, 2, F.display)}px">${words(s.title)}</h1>`;
    }
    case "big":
      return `${k}<div class="big ttl" style="font-size:${fit(s.title, T.big, zw, 1, F.display, 120)}px">${words(s.title)}</div>${s.sub ? `<p class="sub a">${esc(plain(s.sub))}</p>` : ""}`;
    case "steps": {
      const n = items.length;
      return `${k}<h2 class="ttl" style="font-size:${fit(s.title, T.h2, zw, 1, F.display)}px">${words(s.title)}</h2>
<div class="stp" style="--n:${n}"><div class="rail"><i class="railfill"></i></div>${items.map((it, j) => `<div class="st item" data-cue="${esc(it.cue || "")}"><div class="sn"><svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" pathLength="1"/></svg><span dir="ltr">${j + 1}</span></div><div class="tx">${esc(plain(it.text))}</div></div>`).join("")}</div>`;
    }
    case "summary":
    case "points": {
      const check = s.type === "summary";
      const kk = check ? `<div class="kick a"><span class="kl"></span><span>${esc(plain(s.kicker || ui.summary))}</span></div>` : k;
      return `${kk}<h2 class="ttl" style="font-size:${fit(s.title, T.h2, zw, 2, F.display)}px">${words(s.title)}</h2><ol class="pts${check ? " check" : ""}">${items.map((it, j) => `<li class="item" data-cue="${esc(it.cue || "")}"><span class="mk"><svg viewBox="0 0 60 60"><rect class="box" x="6" y="6" width="48" height="48" rx="6" pathLength="1"/><path class="tick" d="M15 31 L26 42 L46 17" pathLength="1"/><circle class="node" cx="30" cy="30" r="9"/></svg><span class="num" dir="ltr">${j + 1}</span></span><span class="tx">${esc(plain(it.text))}</span><i class="lead"></i></li>`).join("")}</ol>`;
    }
    case "quiz": {
      const letters = ctx.rtl ? ["א", "ב", "ג", "ד"] : ["A", "B", "C", "D"];
      const opts = (s.options || []).map((o) => (typeof o === "string" ? { text: o } : o));
      return `<div class="kick a"><span class="kl"></span><span>${esc(plain(s.kicker || ui.quiz))}</span></div><h2 class="ttl" style="font-size:${fit(s.title, T.h2, zw, 2, F.display)}px">${words(s.title)}</h2><div class="opts">${opts.map((o, j) => `<div class="opt item${o.correct ? " correct" : ""}" data-cue="${esc(o.cue || "")}"><span class="letter">${letters[j] || j + 1}</span><span>${esc(plain(o.text))}</span></div>`).join("")}</div>`;
    }
    case "end":
      return `<h1 class="ttl" style="font-size:${fit(s.title, T.h1, zw, 2, F.display)}px">${words(s.title)}</h1>${s.sub ? `<p class="sub a">${esc(plain(s.sub))}</p>` : ""}${ctx.logo ? `<img class="logo a" src="assets/${ctx.logo}" alt="">` : ""}`;
    default:
      throw new Error(`unknown scene type "${s.type}" in scene ${i + 1}. Types: title, points, steps, big, chapter, summary, quiz, end`);
  }
}

// how each look brings words and items in (GSAP vars)
function motion(lookId, rtl) {
  const dx = rtl ? -1 : 1; // reading direction: +1 = left→right
  switch (lookId) {
    case "workbook": return {
      word: `{yPercent:105,rotation:${rtl ? 3 : -3},duration:.62,ease:"back.out(1.6)",stagger:.07}`,
      item: `{x:${-40 * dx},opacity:0,duration:.5,ease:"power3.out"}`,
      a: `{y:24,opacity:0,duration:.55,ease:"power3.out",stagger:.1}`,
    };
    case "poster": return {
      word: `{scale:1.6,opacity:0,duration:.32,ease:"power4.out",stagger:.06,transformOrigin:"50% 60%"}`,
      item: `{scale:1.15,opacity:0,duration:.28,ease:"power4.out"}`,
      a: `{opacity:0,duration:.2,stagger:.06}`,
    };
    case "blueprint": return {
      word: `{clipPath:"inset(0 ${rtl ? "0 0 100%" : "100% 0 0"})",opacity:.2,duration:.7,ease:"expo.out",stagger:.08}`,
      item: `{opacity:0,x:${-24 * dx},duration:.5,ease:"expo.out"}`,
      a: `{opacity:0,duration:.5,stagger:.1}`,
    };
    default: return { // studio
      word: `{yPercent:110,duration:.8,ease:"expo.out",stagger:.07}`,
      item: `{clipPath:"inset(0 ${rtl ? "0 0 100%" : "100% 0 0"})",duration:.65,ease:"expo.out"}`,
      a: `{y:30,opacity:0,duration:.7,ease:"expo.out",stagger:.1}`,
    };
  }
}

// ---------- build ----------
export async function build(specPath, { lookId, draft = false, from = null, to = null, presenterImage = null, presenterMeta = null, outDir = "bg" } = {}) {
  const specDir = path.dirname(path.resolve(specPath));
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const lid = resolveLookId(lookId || spec.look);
  const look = LOOKS[lid];
  const lang = (spec.language || "en").slice(0, 2);
  const rtl = RTL_LANGS.includes(lang);
  const ui = UI[lang] || UI.en;

  const resolved = spec.brand === false ? { brand: null } : await resolveBrand({ skillDir: SKILL_DIR, interactive: false, projectDir: specDir });
  const brand = resolved.brand;
  const pal = paletteFor(look, brand);
  const bt = brand?.typography || {};
  const fontSet = look.fonts[rtl ? "he" : "en"];
  const fonts = { display: (rtl ? bt.rtlDisplay || bt.rtl : bt.headline) || fontSet.display, body: (rtl ? bt.rtl : bt.body) || fontSet.body };
  fonts.wDisplay = weightOf(fonts.display, look.weights.display);
  fonts.wBody = weightOf(fonts.body, look.weights.body);
  fonts.wStrong = weightOf(fonts.body, look.weights.strong);

  const narFile = path.resolve(specDir, spec.outDir || "audio", "narration.json");
  const tl = !draft && fs.existsSync(narFile) ? JSON.parse(fs.readFileSync(narFile, "utf8")) : estimateTimeline(spec);
  if (tl.beats.length !== spec.scenes.length) throw new Error(`narration has ${tl.beats.length} lines but spec has ${spec.scenes.length} scenes: run narrate again`);
  const fullTotal = r2(spec.totalDuration && !tl.estimated ? Math.max(spec.totalDuration, tl.totalDuration) : tl.totalDuration);
  // excerpt window (film clock); the page is built on its own clock starting at 0
  const T0 = from != null ? Math.max(0, from) : 0;
  const T1 = to != null ? Math.min(fullTotal, to) : fullTotal;
  const total = r2(T1 - T0);

  const bgDir = path.resolve(specDir, outDir);
  const assets = path.join(bgDir, "assets");
  fs.mkdirSync(assets, { recursive: true });
  let logo = null;
  const logoSrc = spec.logoPath ? path.resolve(specDir, spec.logoPath) : resolved.resolved?.logo;
  if (logoSrc && fs.existsSync(logoSrc)) { logo = "logo" + path.extname(logoSrc); fs.copyFileSync(logoSrc, path.join(assets, logo)); }

  // presenter: presenter.webm (+ presenter/meta.json) from either route, or a still for previews
  const pmode = spec.presenter?.mode || "none";
  let pres = null;
  if (pmode !== "none") {
    const metaFile = path.join(specDir, "presenter", "meta.json");
    let meta = presenterMeta || (fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : null);
    // a presenter.webm from an older version (no meta.json): measure its size and assume a centred head
    const oldWebm = path.resolve(specDir, spec.presenterPath || "presenter.webm");
    if (!meta && !presenterImage && fs.existsSync(oldWebm)) {
      const pr = run(resolveTools(readConfig()).ffprobe.path || "ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", oldWebm]).stdout.trim().split(",");
      meta = { w: +pr[0] || 1080, h: +pr[1] || 1920, face: { cx: 0.5, cy: 0.27, h: 0.17 }, matte: /\.webm$/i.test(oldWebm) ? "alpha" : "none", src: path.basename(oldWebm) };
      console.log("  (presenter has no presenter/meta.json: face position assumed. node lib/heygen.mjs meta <spec> measures it.)");
    }
    const vid = path.resolve(specDir, spec.presenterPath || meta?.src || "presenter.webm");
    if (presenterImage) {
      fs.copyFileSync(presenterImage, path.join(assets, "presenter" + path.extname(presenterImage)));
      pres = { kind: "img", src: "assets/presenter" + path.extname(presenterImage), meta };
    } else if (fs.existsSync(vid) && meta) {
      fs.copyFileSync(vid, path.join(assets, path.basename(vid)));
      pres = { kind: "video", src: "assets/" + path.basename(vid), meta, framed: meta.matte !== "alpha" };
    } else if (meta && meta.matte !== "alpha" && fs.existsSync(path.resolve(specDir, meta.src))) {
      const src = path.resolve(specDir, meta.src);
      fs.copyFileSync(src, path.join(assets, "presenter" + path.extname(src)));
      pres = { kind: "video", src: "assets/presenter" + path.extname(src), meta, framed: true };
    } else {
      // not filmed yet: a placeholder figure holds the layout so the design can be judged
      const ph = path.join(SKILL_DIR, "template", "assets", "presenter-placeholder.png");
      fs.copyFileSync(ph, path.join(assets, "presenter-placeholder.png"));
      pres = { kind: "img", src: "assets/presenter-placeholder.png", meta: { w: 600, h: 1080, face: { cx: 0.5, cy: 0.2, h: 0.16 } }, placeholder: true };
    }
  }
  const bar = (spec.mode || "explainer") === "lesson";
  const L = pres ? layouts(pres.meta, rtl, bar) : null;

  const T = { h1: 118, h2: 88, big: 300 };
  if (lid === "poster") Object.assign(T, { h1: 230, h2: 170, big: 460 });
  if (lid === "workbook") Object.assign(T, { h1: 112, h2: 86, big: 250 });
  if (lid === "blueprint") Object.assign(T, { h1: 104, h2: 80, big: 260 });

  const ctx = { rtl, dir: rtl ? "rtl" : "ltr", ui, logo, fonts, T, chapters: spec.scenes.filter((s) => s.type === "chapter").length, chapterNo: 0 };
  const M = motion(lid, rtl);
  const scenesHtml = [];
  const js = [];
  const n = spec.scenes.length;
  // a presenter without a transparent background (an mp4 take) only appears in the round bubble
  const frames = spec.scenes.map((s, i) => (pres ? autoFrame(s, i, n) : "none")).map((f) => (pres?.framed && (f === "full" || f === "side") ? "bubble" : f));
  const at = (t) => r2(t - T0); // film clock → page clock
  let shown = 0;

  spec.scenes.forEach((s, i) => {
    if (s.type === "chapter") ctx.chapterNo++;
    const b = tl.beats[i];
    const start = i === 0 ? 0 : b.sceneStart;
    const end = i < n - 1 ? tl.beats[i + 1].sceneStart : fullTotal;
    if (end <= T0 || start >= T1) return; // outside the excerpt
    const fr = frames[i];
    const z = pres ? L[fr].zone : NO_PRESENTER_ZONE(rtl);
    ctx.zoneW = W - z.left - z.right;
    const id = `sc${i + 1}`;
    const cs = Math.max(start, T0), ce = Math.min(end, T1);
    const tone = lid === "poster" ? ["paper", "red", "ink"][(i + (s.type === "big" ? 1 : 0)) % 3] : "";
    scenesHtml.push(`<div class="scene clip t-${s.type || "points"} f-${fr}${tone ? " tone-" + tone : ""}" id="${id}" data-start="${at(cs)}" data-duration="${r2(ce - cs)}" data-track-index="${(i % 2) + 1}"><div class="zone" style="left:${Math.round(z.left)}px;right:${Math.round(z.right)}px;top:${fr === "bubble" ? 110 : 120}px;bottom:${bar ? 150 : 120}px">${sceneHtml(s, i, ctx)}</div></div>`);
    const t0 = at(cs);
    const lead = shown && pres && frames[i - 1] !== fr ? 0.42 : 0.18; // let the presenter move first
    const ts = r2(t0 + lead);
    // scene change: the look's transition (only between scenes, not at the very start)
    if (shown) js.push(transition(lid, id, t0, i, rtl, pal));
    // headline words
    const big = s.type === "big";
    if (big && !tl.estimated) {
      // a big word lands when it is spoken
      const ws = plain(s.title).split(/\s+/).filter(Boolean);
      let after = b.start - 0.1;
      ws.forEach((w, j) => {
        const wt = wordTime(b, w, after);
        // the first word opens the scene (no empty frame); the rest land when spoken
        const t = j === 0 ? ts : wt != null ? Math.max(ts, at(wt) - 0.08) : r2(ts + j * 0.12);
        if (wt != null) after = wt;
        js.push(`tl.from(document.querySelectorAll("#${id} .ttl .wi")[${j}],${M.word.replace(/,stagger:[\d.]+/, "")},${r2(t)});`);
      });
    } else js.push(`tl.from("#${id} .ttl .wi",${M.word},${ts});`);
    js.push(`tl.from("#${id} .a",${M.a},${r2(ts + 0.25)});`);
    // highlight: when the word is spoken, else just after the headline lands (every word of a **group** together)
    (String(s.title || "").match(/\*\*(.+?)\*\*/g) || []).forEach((m, g) => {
      const w = m.replace(/\*\*/g, "").split(/\s+/)[0];
      const wt = tl.estimated ? null : wordTime(b, w, b.start - 0.1);
      const t = wt != null && at(wt) > ts + 0.4 ? at(wt) : r2(ts + 0.75 + g * 0.2);
      const hlInk = { studio: pal.accent, poster: "#FFFFFF", blueprint: pal.accent }[lid];
      js.push(`tl.to("#${id} .hl[data-g='${g}'] .hlbar",{scaleX:1,duration:${lid === "poster" ? 0.2 : 0.45},ease:"power2.out",stagger:.08},${r2(t)});`);
      if (hlInk) js.push(`tl.to("#${id} .hl[data-g='${g}']",{color:"${hlInk}",duration:.25},${r2(t)});`);
    });
    // items on their cue words, else spread over the line
    const list = s.items || s.options || [];
    // steps: the numbered stations are drawn faintly at once, so the frame shows where it is going; each lights on its cue
    if (s.type === "steps") js.push(`tl.fromTo("#${id} .sn",{opacity:0,scale:.6},{opacity:.3,scale:1,duration:.45,stagger:.1,ease:"back.out(2)"},${r2(ts + 0.3)});`);
    let after = b.start + 0.3;
    const span = Math.max(0.55, (b.end - after - 0.4) / Math.max(1, list.length));
    list.forEach((it, j) => {
      const cue = typeof it === "object" ? it.cue : null;
      const wt = tl.estimated ? null : wordTime(b, cue, after);
      const t = wt != null ? Math.max(wt - 0.12, after) : after + (j ? span : 0.35);
      after = t + 0.05;
      // a step lights only after its faint draw-in (ts+0.3, 0.45 s, stagger 0.1) has ended, or that tween puts it back to 0.3
      const pt = Math.max(at(t), s.type === "steps" ? ts + 0.8 + j * 0.1 : ts + 0.35 + j * 0.12);
      if (s.type === "steps") {
        js.push(`tl.to(document.querySelectorAll("#${id} .sn")[${j}],{opacity:1,scale:1.12,duration:.22,ease:"power2.out"},${r2(pt)});tl.to(document.querySelectorAll("#${id} .sn")[${j}],{scale:1,duration:.3,ease:"power2.inOut"},${r2(pt + 0.22)});`);
        js.push(`tl.from(document.querySelectorAll("#${id} .tx")[${j}],${M.item},${r2(pt + 0.05)});`);
      } else js.push(`tl.from(document.querySelectorAll("#${id} .item")[${j}],${M.item},${r2(pt)});`);
      js.push(itemExtras(lid, id, j, r2(pt), s.type, list.length, rtl));
    });
    if (s.type === "quiz") {
      const rt = (tl.estimated ? null : wordTime(b, s.revealCue, b.start)) ?? b.start + (b.end - b.start) * 0.75;
      js.push(`tl.to("#${id} .opt.correct",{backgroundColor:"${pal.accent}",borderColor:"${pal.accent}",color:"${pal.onAccent}",duration:.3},${at(rt)});`);
      js.push(`tl.to("#${id} .opt:not(.correct)",{opacity:.35,duration:.3},${at(rt)});`);
    }
    // exit: clear the words just before the next scene so cuts never catch half-read text
    if (i < n - 1 && ce < T1) js.push(`tl.to("#${id} .zone",{opacity:0,${lid === "poster" ? "" : `y:-14,`}duration:.22,ease:"power2.in"},${r2(at(ce) - 0.24)});`);
    // presenter layout for this scene
    if (pres) js.push(presenterTo(lid, L[fr], fr, shown ? r2(at(cs) - 0.12) : 0, shown ? 0.9 : 0, rtl));
    shown++;
  });
  if (bar) js.push(`tl.fromTo("#bar",{scaleX:${r2(T0 / fullTotal)}},{scaleX:${r2(T1 / fullTotal)},duration:${total},ease:"none"},0);`);
  // ambient life: a slow push on the set and grain that moves at 12 fps
  js.push(`tl.fromTo("#set",{scale:1},{scale:1.035,duration:${total},ease:"none"},0);`);
  js.push(`tl.fromTo("#grain",{backgroundPosition:"0px 0px"},{backgroundPosition:"${Math.round(total * 12) * 37}px ${Math.round(total * 12) * 53}px",duration:${total},ease:"steps(${Math.max(1, Math.round(total * 12))})"},0);`);

  const families = [...new Set([fonts.display, fonts.body])];
  const fontUrl = `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f.replace(/ /g, "+")}:wght@${(FONT_WEIGHTS[f] || [400, 700]).join(";")}`).join("&")}&display=swap`;
  await ensureGsap(assets);
  const presHtml = pres ? presenterHtml(pres, total, L, lid, ui, rtl, T0) : "";
  const html = `<!doctype html>
<!-- explainer-video · look: ${look.name} · ${lang} (${ctx.dir}) · frames: ${frames.join(",")} · built by lib/build.mjs: edit spec.json and rebuild -->
<html lang="${lang}" dir="${ctx.dir}">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=${W}, height=${H}">
<link href="${fontUrl}" rel="stylesheet">
<script src="assets/gsap.min.js"></script>
<style>${CSS(lid, { pal, fonts, rtl, W, H, look, bar })}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="${W}" data-height="${H}">
${setHtml(lid, rtl, ui)}
${scenesHtml.join("\n")}
<div id="wipe"></div>
${presHtml}
${bar ? `<div class="bar" id="bar"></div>` : ""}
<div id="grain"></div><div id="vig"></div>
</div>
<script>
window.__timelines = window.__timelines || {};
const tl = gsap.timeline({ paused: true });
${js.filter(Boolean).join("\n")}
window.__timelines["main"] = tl;
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(bgDir, "index.html"), html);
  await localizeFonts(bgDir, fontUrl);
  return { bgDir, total, from: T0, to: T1, look: look.name, lookId: lid, dir: ctx.dir, fonts, frames, estimated: !!tl.estimated, brand: resolved.source || "none", presenter: pres ? (pres.placeholder ? "placeholder" : pres.kind) : "none" };
}

// ---------- the set (background layers) ----------
function setHtml(lid, rtl, ui) {
  switch (lid) {
    case "workbook":
      return `<div id="set"><div class="paper"></div><div class="margin"></div><div class="holes"><i></i><i></i><i></i></div></div>`;
    case "poster":
      return `<div id="set"><div class="paper"></div><div class="dots"></div></div>`;
    case "blueprint":
      return `<div id="set"><div class="grid" id="grid"></div><svg class="reg" viewBox="0 0 1920 1080"><g><path d="M60 40v40M40 60h40M1860 40v40M1840 60h40M60 1000v40M40 1020h40M1860 1000v40M1840 1020h40"/></g></svg><div class="tblock"><span>${rtl ? "גיליון 01" : "SHEET 01"}</span><span>${rtl ? "קנ״מ 1:1" : "SCALE 1:1"}</span></div></div><div id="scan"></div>`;
    default:
      return `<div id="set"><div class="far" id="far"><i></i><i></i><i></i><i></i></div><div class="pool" id="pool"></div><div class="floor"></div></div>`;
  }
}

// ---------- presenter ----------
function presenterHtml(p, total, L, lid, ui, rtl, T0 = 0) {
  const { w, h } = p.meta;
  const Fx = p.meta.face.cx * w, Fy = p.meta.face.cy * h, Fh = p.meta.face.h * h;
  const b = L.bubble;
  const media = p.kind === "video"
    ? `<video id="pvid" class="clip" src="${p.src}" muted playsinline data-start="0"${T0 ? ` data-media-start="${T0}"` : ""} data-duration="${total}" data-track-index="6" data-layout-allow-occlusion style="width:${w}px;height:${h}px"></video>`
    : `<img id="pvid" src="${p.src}" alt="" style="width:${w}px;height:${h}px;${p.placeholder ? "opacity:.55" : ""}">`;
  const label = lid === "blueprint" ? `<div id="plabel"><span>${ui.detail} A</span></div>` : "";
  return `<div id="pres" style="width:${w}px;height:${h}px">
  <div id="pdisc" style="left:${r2(b.cxl - b.clip)}px;top:${r2(b.cyl - b.clip)}px;width:${r2(b.clip * 2)}px;height:${r2(b.clip * 2)}px"></div>
  <div id="pslab" style="left:${r2(Fx - 1.55 * Fh)}px;top:${r2(Fy + 0.2 * Fh - 1.55 * Fh)}px;width:${r2(3.1 * Fh)}px;height:${r2(3.1 * Fh)}px"></div>
  <div id="pclip" style="clip-path:circle(9999px at ${r2(b.cxl)}px ${r2(b.cyl)}px)">${media}</div>
  <div id="pring" style="left:${r2(b.cxl - b.clip)}px;top:${r2(b.cyl - b.clip)}px;width:${r2(b.clip * 2)}px;height:${r2(b.clip * 2)}px"></div>
</div>${label}`;
}

function presenterTo(lid, P, fr, t, dur, rtl) {
  const set = `{x:${r2(P.x)},y:${r2(P.y)},scale:${P.s.toFixed(4)}}`;
  const clip = `"circle(${r2(P.clip)}px at ${r2(P.cxl)}px ${r2(P.cyl)}px)"`;
  const disc = fr === "bubble" ? 1 : 0;
  const ease = lid === "poster" ? "power4.inOut" : "expo.inOut";
  const out = [];
  if (!dur) {
    out.push(`gsap.set("#pres",${set});gsap.set("#pclip",{clipPath:${clip}});gsap.set("#pdisc,#pring",{opacity:${disc}});gsap.set("#pslab",{opacity:${fr === "bubble" || fr === "off" ? 0 : 1}});`);
  } else {
    out.push(`tl.to("#pres",{x:${r2(P.x)},y:${r2(P.y)},scale:${P.s.toFixed(4)},duration:${dur},ease:"${ease}"},${t});`);
    out.push(`tl.to("#pclip",{clipPath:${clip},duration:${dur},ease:"${ease}"},${t});`);
    out.push(`tl.to("#pdisc,#pring",{opacity:${disc},duration:${disc ? 0.35 : 0.25}},${r2(t + (disc ? dur * 0.45 : 0))});`);
    out.push(`tl.to("#pslab",{opacity:${fr === "bubble" || fr === "off" ? 0 : 1},duration:.3},${r2(t + (fr === "bubble" || fr === "off" ? 0 : dur * 0.5))});`);
  }
  if (lid === "studio") out.push(dur ? `tl.to("#pool",{x:${r2(P.faceX - 960)},duration:${dur + 0.3},ease:"power2.inOut"},${t});` : `gsap.set("#pool",{x:${r2(P.faceX - 960)}});`);
  if (lid === "blueprint") {
    const lx = rtl ? P.faceX + (P.R || 0) + 26 : P.faceX - (P.R || 0) - 26 - 220;
    out.push(dur ? `tl.set("#plabel",{left:${r2(lx)},top:${r2(P.faceY - 30)}},${r2(t + dur * 0.5)});tl.to("#plabel",{opacity:${disc},duration:.3},${r2(t + dur * 0.7)});` : `gsap.set("#plabel",{left:${r2(lx)},top:${r2(P.faceY - 30)},opacity:${disc}});`);
  }
  return out.join("");
}

// ---------- transitions that carry meaning ----------
function transition(lid, id, t, i, rtl, pal) {
  const dir = rtl ? -1 : 1;
  switch (lid) {
    case "workbook": // turn to the next page: a sheet slides over the words (the presenter stays on top)
      return `tl.fromTo("#wipe",{xPercent:${-100 * dir}},{xPercent:0,duration:.34,ease:"power2.in"},${r2(t - 0.34)});tl.to("#wipe",{xPercent:${100 * dir},duration:.42,ease:"power2.out"},${r2(t)});tl.set("#wipe",{xPercent:${-100 * dir}},${r2(t + 0.43)});`;
    case "poster": // paste the next poster: a colour block sweeps across, the new poster is under it
      return `tl.fromTo("#wipe",{xPercent:${-100 * dir},backgroundColor:"${[pal.bg2, pal.bg3, pal.rare][i % 3]}"},{xPercent:0,duration:.22,ease:"power4.in"},${r2(t - 0.22)});tl.to("#wipe",{xPercent:${100 * dir},duration:.28,ease:"power4.out"},${r2(t + 0.04)});tl.set("#wipe",{xPercent:${-100 * dir}},${r2(t + 0.33)});`;
    case "blueprint": // refocus the drawing: the grid pulls back into place and a scan line passes in reading order
      return `tl.fromTo("#grid",{scale:1.18,opacity:.5},{scale:1,opacity:1,duration:1.0,ease:"expo.out"},${r2(t)});tl.fromTo("#scan",{xPercent:${rtl ? 100 : -100},opacity:1},{xPercent:${rtl ? -100 : 100},opacity:.0,duration:.8,ease:"power2.inOut"},${r2(t - 0.1)});`;
    default: // studio: the camera trucks to the next station of the set (parallax: far layer moves less)
      return `tl.to("#far",{x:${-dir * 160 * i},duration:1.1,ease:"power3.inOut"},${r2(t - 0.2)});`;
  }
}

// per-look details on each item: drawn rings, ticks, rails
function itemExtras(lid, id, j, t, type, n, rtl) {
  const q = (sel) => `document.querySelectorAll("#${id} ${sel}")[${j}]`;
  const out = [];
  if (type === "steps") {
    out.push(`tl.to("#${id} .railfill",{scaleX:${r2((j + 1) / n)},duration:.5,ease:"power2.out"},${t});`);
    if (lid === "workbook" || lid === "blueprint") out.push(`tl.fromTo(${q(".ring circle")},{strokeDashoffset:1},{strokeDashoffset:0,duration:.55,ease:"power2.inOut"},${r2(t + 0.05)});`);
  } else if (type === "points" || type === "summary") {
    if (lid === "workbook") {
      out.push(`tl.fromTo(${q(".box")},{strokeDashoffset:1},{strokeDashoffset:0,duration:.35,ease:"power1.inOut"},${t});`);
      out.push(`tl.fromTo(${q(".tick")},{strokeDashoffset:1},{strokeDashoffset:0,duration:.3,ease:"power2.out"},${r2(t + 0.3)});`);
    }
    if (lid === "blueprint") out.push(`tl.from(${q(".lead")},{scaleX:0,duration:.45,ease:"expo.out"},${t});`);
    if (lid === "studio") out.push(`tl.from(${q(".num")},{yPercent:100,opacity:0,duration:.5,ease:"expo.out"},${r2(t + 0.1)});`);
  }
  return out.join("");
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
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const specPath = args.find((a, i) => !a.startsWith("--") && !["--look", "--from", "--to", "--out"].includes(args[i - 1]));
  if (!specPath) { console.error("usage: node lib/build.mjs <spec.json> [--look studio|workbook|poster|blueprint] [--draft] [--from S --to S] [--out bg]"); process.exit(2); }
  try {
    const r = await build(specPath, { lookId: val("--look"), draft: args.includes("--draft"), from: val("--from") != null ? +val("--from") : null, to: val("--to") != null ? +val("--to") : null, outDir: val("--out") || "bg" });
    console.log(`✓ ${r.bgDir}${path.sep}index.html  look=${r.look}  ${r.dir}  ${r.total}s  frames=${r.frames.join(",")}  presenter=${r.presenter}  fonts=${r.fonts.display}/${r.fonts.body}  brand=${r.brand}${r.estimated ? "  (draft timing)" : ""}`);
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
