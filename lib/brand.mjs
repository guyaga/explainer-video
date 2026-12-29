// Resolve the participant's brand (brand-kit → local cache → inline interview) and emit the tokens
// the video template needs: colors, fonts, text direction, logo + presenter photo paths, and a
// ready-to-use Google Fonts URL for localize-fonts.mjs.
//
//   node lib/brand.mjs [outFile=brand.tokens.json] [language=he]
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { resolveBrand, brandTokens } from "./brand-source.mjs";
import { readConfig, SKILL_DIR } from "./config.mjs";

// Build a Google Fonts css2 URL covering the brand's fonts (with sensible weight sets).
export function fontCssUrl(tokens) {
  const families = uniq([tokens.fonts.display, tokens.fonts.body, tokens.fonts.mono, tokens.fonts.rtl, tokens.fonts.latin]);
  const weightSet = (name) =>
    /mono/i.test(name) ? "400;700" : "400;500;700;900";
  const parts = families
    .filter(Boolean)
    .map((f) => `family=${encodeURIComponent(f).replace(/%20/g, "+")}:wght@${weightSet(f)}`);
  return `https://fonts.googleapis.com/css2?${parts.join("&")}&display=swap`;
}

export async function resolveTokens({ language, interactive = false, projectDir } = {}) {
  const resolved = await resolveBrand({ skillDir: SKILL_DIR, interactive, projectDir });
  if (!resolved.brand) return null;
  const tokens = brandTokens(resolved, { language });
  return { tokens, fontCssUrl: fontCssUrl(tokens), source: resolved.source, sourcePath: resolved.sourcePath };
}

const uniq = (a) => [...new Set(a)];

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const outFile = process.argv[2] || "brand.tokens.json";
  const cfg = readConfig();
  const language = process.argv[3] || cfg.defaults.language || "he";
  const result = await resolveTokens({ language, projectDir: path.dirname(path.resolve(outFile)) });
  if (!result) {
    console.log("No brand found (no brand-kit, no brand.json). The look's own colours will be used.\nTo use a brand: ask the user for colours, fonts and logo, and save them as brand.json in the project folder (see examples/brand.example.json).");
    process.exit(0);
  }
  fs.writeFileSync(path.resolve(outFile), JSON.stringify(result, null, 2) + "\n");
  const { tokens, source } = result;
  console.log(`✓ brand resolved from: ${source}`);
  console.log(`  dir=${tokens.dir}  lang=${tokens.language}`);
  console.log(`  colors: bg=${tokens.colors.bg} ink=${tokens.colors.ink} accent=${tokens.colors.red} paper=${tokens.colors.paper}`);
  console.log(`  fonts:  display=${tokens.fonts.display}  body=${tokens.fonts.body}  mono=${tokens.fonts.mono}  rtl=${tokens.fonts.rtl}`);
  console.log(`  logo:   ${tokens.logo || "(none — end card will be text-only)"}`);
  console.log(`  photo:  ${tokens.person || "(none — use a stock avatar or supply a photo)"}`);
  console.log(`  → wrote ${outFile} (feed fontCssUrl to localize-fonts.mjs)`);
}
