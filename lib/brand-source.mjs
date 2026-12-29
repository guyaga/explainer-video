// Brand source fallback chain (same pattern as the social-carousel bonus):
//   1. ~/.claude/skills/brand-kit  (active brand via getActiveBrand)
//   2. <skill>/brand.json          (local cache)
//   3. inline interview            (saved to local cache)
// Returns { brand, source, sourcePath, resolved: { logo, person } }.
import * as fs from "node:fs";
import * as path from "node:path";
import { homedir } from "node:os";
import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

const BRAND_KIT_LIB = path.join(homedir(), ".claude", "skills", "brand-kit", "lib", "render.mjs");

export function brandKitInstalled() {
  return fs.existsSync(BRAND_KIT_LIB);
}

export async function resolveBrand({ skillDir, interactive = false, projectDir } = {}) {
  // 0. a brand.json in the project folder wins (Claude writes it from the chat when there is no brand-kit)
  if (projectDir && fs.existsSync(path.join(projectDir, "brand.json"))) {
    const f = path.join(projectDir, "brand.json");
    const brand = JSON.parse(fs.readFileSync(f, "utf8"));
    return { brand, source: "project brand.json", sourcePath: f, resolved: resolveLocalAssets(brand, projectDir) };
  }
  // 1. brand-kit
  if (brandKitInstalled()) {
    try {
      const url = "file:///" + BRAND_KIT_LIB.replace(/\\/g, "/");
      const mod = await import(url);
      const active = await mod.getActiveBrand();
      if (active) return { ...active, source: "brand-kit" };
    } catch (err) {
      console.warn("(brand-kit found but failed to load:", err.message + ")");
    }
  }

  // 2. local cache
  const localFile = path.join(skillDir, "brand.json");
  if (fs.existsSync(localFile)) {
    const brand = JSON.parse(fs.readFileSync(localFile, "utf8"));
    return { brand, source: "local", sourcePath: localFile, resolved: resolveLocalAssets(brand, skillDir) };
  }

  // 3. inline interview (only if a TTY is driving it)
  if (!interactive) {
    return { brand: null, source: "none", sourcePath: localFile, resolved: { logo: null, person: null } };
  }
  const brand = await runInlineInterview();
  fs.writeFileSync(localFile, JSON.stringify(brand, null, 2) + "\n");
  console.log(`✓ Saved brand to ${localFile}`);
  return { brand, source: "inline", sourcePath: localFile, resolved: resolveLocalAssets(brand, skillDir) };
}

function resolveLocalAssets(brand, skillDir) {
  const resolve = (v) => {
    if (!v) return null;
    if (path.isAbsolute(v)) return fs.existsSync(v) ? v : null;
    const p = path.join(skillDir, v);
    return fs.existsSync(p) ? p : null;
  };
  return { logo: resolve(brand?.assets?.logo), person: resolve(brand?.assets?.person) };
}

async function runInlineInterview() {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const ask = async (q, def) => {
    const a = (await rl.question(def ? `${q} [${def}]: ` : `${q}: `)).trim();
    return a || def;
  };

  console.log("\nNo brand-kit found. Quick brand setup (you only do this once — cached to brand.json).\n");

  const brand = {
    schema_version: 1,
    name: await ask("Brand name (lowercase slug)", "my-brand"),
    colors: {
      primary: await ask("Canvas / dark background (hex)", "#111111"),
      accent: await ask("Accent / highlight (hex)", "#E63B2E"),
      secondary: await ask("Secondary / paper (hex)", "#E8E4DD"),
      text: await ask("Text on dark background (hex)", "#F5F3EE"),
    },
    typography: {
      headline: await ask("Headline font (Latin)", "Space Grotesk"),
      body: await ask("Body font (Latin)", "Space Grotesk"),
      mono: await ask("Mono / label font", "Space Mono"),
      rtl: await ask("RTL font (Hebrew/Arabic, optional)", "Rubik"),
    },
    voice: { tone: await ask("Voice tone", "direct, confident"), rules: ["no emojis"] },
    visual_style: { description: await ask("Visual style (one sentence)", "minimal, geometric, Swiss editorial"), do: [], dont: [] },
    assets: {
      logo: await ask("Logo file path (.png, optional)", ""),
      logo_alt: "",
      person: await ask("Your photo path (.jpg, for the presenter — optional)", ""),
      person_identity: await ask("Describe yourself in one line (for a clean presenter cutout, optional)", ""),
    },
  };

  rl.close();
  return brand;
}

// Map a resolved brand into the tokens the video pipeline uses (CSS vars + fonts + text direction).
export function brandTokens(resolvedBrand, { language = "he" } = {}) {
  const b = resolvedBrand?.brand || {};
  const c = b.colors || {};
  const t = b.typography || {};
  const isRTL = ["he", "ar", "fa", "ur"].includes((language || "").slice(0, 2));
  const bg = c.primary || "#111111";
  const ink = c.text || "#F5F3EE";
  const red = c.accent || "#E63B2E";
  const paper = c.secondary || "#E8E4DD";
  return {
    language,
    dir: isRTL ? "rtl" : "ltr",
    isRTL,
    colors: {
      bg,
      ink,
      red,
      paper,
      dim: withAlpha(ink, 0.78),
      dim2: withAlpha(ink, 0.56),
      line: withAlpha(ink, 0.06),
      panel: withAlpha(ink, 0.04),
      bd: withAlpha(ink, 0.16),
    },
    fonts: {
      // For headlines/body: RTL text uses the RTL font, LTR uses the Latin headline/body font.
      display: isRTL ? t.rtl || "Rubik" : t.headline || "Space Grotesk",
      body: isRTL ? t.rtl || "Rubik" : t.body || "Space Grotesk",
      mono: t.mono || "Space Mono",
      rtl: t.rtl || "Rubik",
      latin: t.body || "Space Grotesk",
    },
    logo: resolvedBrand?.resolved?.logo || null,
    person: resolvedBrand?.resolved?.person || null,
    personIdentity: b.assets?.person_identity || "",
  };
}

// #RRGGBB -> rgba(r,g,b,a) so dim tones derive from the brand text color.
function withAlpha(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return `rgba(245,243,238,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
