// The shared voice check for the narration (scripts/voicecheck/vc.mjs, the same check every Sparta skill that speaks uses;
// it runs the installed ai-voice-audio copy when that one is newer). Node 18+ and ffmpeg.
//   apply  - the narration text with the saved spellings (~/.voice-check/pronunciation.json), sent to the voice
//   check  - listens back to every line: written / heard / fix; exit 0 = pass, 2 = fix needed
//   gate   - before the paid presenter: the exact lines that passed (or were accepted), else stop
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { spawnSync } from "node:child_process";

export const VC = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "..", "scripts", "voicecheck", "vc.mjs");
const vc = (args, opts = {}) => spawnSync(process.execPath, [VC, ...args], { encoding: "utf8", ...opts });
export const linesDir = (spec, specDir) => path.join(path.resolve(specDir, spec.outDir || "audio"), "lines");

export function applyList(text) {
  const r = vc(["apply", "--text", text]);
  return r.status === 0 && r.stdout.trim() ? r.stdout.replace(/\r?\n$/, "") : text;
}
export function checkLines(spec, specDir) {
  const dir = linesDir(spec, specDir);
  return vc(["check", "--script", dir, "--audio", dir, "--lang", String(spec.language || "en").slice(0, 2)], { stdio: "inherit" }).status;
}
export function gate(spec, specDir) {
  const r = vc(["gate", "--audio", linesDir(spec, specDir)]);
  console.log((r.stdout || r.stderr || "").trim());
  return r.status === 0;
}
export function polish(file, out) { return vc(["polish", "--file", file, "-o", out]).status === 0; }
