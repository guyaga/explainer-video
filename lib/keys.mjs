// Key lookup without ever printing a key.
// ElevenLabs: ELEVENLABS_API_KEY, then the old ELEVEN_API_KEY. HeyGen: HEYGEN_API_KEY. fal: FAL_KEY. Gemini: GEMINI_API_KEY.
// A .env file in the working folder or the skill folder also works.
import * as fs from "node:fs";
import * as path from "node:path";
import { SKILL_DIR } from "./config.mjs";

function dotEnv(dir) {
  try {
    const out = {};
    for (const l of fs.readFileSync(path.join(dir, ".env"), "utf8").split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\r\n]*)"?\s*$/);
      if (m && m[2].trim()) out[m[1]] = m[2].trim();
    }
    return out;
  } catch {
    return {};
  }
}

function find(names) {
  for (const n of names) if (process.env[n]) return { key: process.env[n], source: n };
  for (const dir of [process.cwd(), SKILL_DIR]) {
    const env = dotEnv(dir);
    for (const n of names) if (env[n]) return { key: env[n], source: `${n} in ${path.join(dir, ".env")}` };
  }
  return { key: "", source: "" };
}

export const elevenKey = () => find(["ELEVENLABS_API_KEY", "ELEVEN_API_KEY"]);
export const heygenKey = () => find(["HEYGEN_API_KEY"]);
export const falKey = () => find(["FAL_KEY"]);
export const geminiKey = () => find(["GEMINI_API_KEY", "GOOGLE_API_KEY"]);
