// Inline local @font-face into a HyperFrames bg/index.html.
// Google Fonts <link>s fail inside the sandboxed renderer, so we download the woff2 files
// (incl. non-Latin subsets like Hebrew) into assets/fonts/ and replace the <link> with an inline <style>.
//
//   node lib/localize-fonts.mjs <bgDir> [fontCssUrl]
//
// If fontCssUrl is omitted, the Google Fonts <link href="…css2…"> already in index.html is used.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

export async function localizeFonts(bgDir, fontCssUrl) {
  const idxPath = path.join(bgDir, "index.html");
  if (!fs.existsSync(idxPath)) throw new Error(`index.html not found in ${bgDir}`);
  let html = fs.readFileSync(idxPath, "utf8");

  // Find the Google Fonts css2 URL if not provided.
  let cssUrl = fontCssUrl;
  if (!cssUrl) {
    const m = html.match(/<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"[^>]*>/i);
    if (!m) {
      console.log("No Google Fonts <link> found and no URL given — nothing to localize.");
      return { count: 0 };
    }
    cssUrl = m[1].replace(/&amp;/g, "&");
  }

  const fontsDir = path.join(bgDir, "assets", "fonts");
  fs.mkdirSync(fontsDir, { recursive: true });

  const css = await (await fetch(cssUrl, { headers: { "User-Agent": UA } })).text();
  const urlRe = /url\((https:\/\/[^)]+\.woff2)\)/g;
  const seen = new Map();
  const downloads = [];
  let i = 0;
  const localCss = css.replace(urlRe, (full, u) => {
    let name = seen.get(u);
    if (!name) {
      name = `f${i++}.woff2`;
      seen.set(u, name);
      downloads.push([u, name]);
    }
    return `url('assets/fonts/${name}')`;
  });
  for (const [u, name] of downloads) {
    const buf = Buffer.from(await (await fetch(u, { headers: { "User-Agent": UA } })).arrayBuffer());
    fs.writeFileSync(path.join(fontsDir, name), buf);
  }

  // Strip preconnect + the Google <link>, inject the inlined <style>.
  html = html.replace(/\s*<link rel="preconnect"[^>]*>/g, "");
  html = html.replace(
    /\s*<link[^>]+href="https:\/\/fonts\.googleapis\.com\/css2[^"]*"[^>]*>/g,
    `\n    <style>\n${localCss}\n    </style>`
  );
  fs.writeFileSync(idxPath, html);
  console.log(`✓ localized ${downloads.length} woff2 file(s) into ${fontsDir}`);
  return { count: downloads.length };
}

// ---- CLI ----
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const bgDir = process.argv[2];
  const cssUrl = process.argv[3];
  if (!bgDir) {
    console.error("usage: node lib/localize-fonts.mjs <bgDir> [fontCssUrl]");
    process.exit(2);
  }
  await localizeFonts(path.resolve(bgDir), cssUrl);
}
