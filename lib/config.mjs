// Per-machine config for explainer-video.
// Stored at <skillDir>/config.json — gitignored, never committed.
// Holds resolved tool paths, cached HeyGen asset ids, and defaults.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";

export const SKILL_DIR = path.dirname(path.dirname(url.fileURLToPath(import.meta.url)));
export const CONFIG_PATH = path.join(SKILL_DIR, "config.json");

const DEFAULTS = {
  schema_version: 1,
  tools: { ffmpeg: "", ffprobe: "", heygen: "", node22: "" }, // resolved absolute paths (optional overrides)
  heygen: {
    photoAvatarAssetId: "", // cached: your uploaded photo -> HeyGen asset id (own-photo presenter)
    lastAvatarId: "", //        cached: last HeyGen stock avatar id you used
  },
  defaults: {
    voiceId: "EXAVITQu4vr4xnSDxMaL", // ElevenLabs "Sarah" — multilingual, renders Hebrew on eleven_v3
    elevenModel: "eleven_v3",
    lengthSec: 90,
    language: "he",
  },
};

export function readConfig() {
  if (!fs.existsSync(CONFIG_PATH)) return structuredClone(DEFAULTS);
  try {
    const loaded = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    return deepMerge(structuredClone(DEFAULTS), loaded);
  } catch {
    return structuredClone(DEFAULTS);
  }
}

export function writeConfig(cfg) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + "\n");
  return CONFIG_PATH;
}

// Shallow-ish recursive merge (objects only; arrays/scalars replaced).
function deepMerge(base, over) {
  for (const k of Object.keys(over || {})) {
    if (
      over[k] && typeof over[k] === "object" && !Array.isArray(over[k]) &&
      base[k] && typeof base[k] === "object" && !Array.isArray(base[k])
    ) {
      deepMerge(base[k], over[k]);
    } else if (over[k] !== undefined && over[k] !== "") {
      base[k] = over[k];
    }
  }
  return base;
}
