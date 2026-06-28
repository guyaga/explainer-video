#!/usr/bin/env node
// Cross-platform doctor for the explainer-video skill.
// Checks every dependency, prints the exact install command for YOUR OS for anything missing,
// and caches resolved tool paths to config.json. Re-run until everything is green.
import { run, resolveTools, IS_WIN, nodeMajor } from "./lib/env.mjs";
import { readConfig, writeConfig, CONFIG_PATH } from "./lib/config.mjs";
import { brandKitInstalled } from "./lib/brand-source.mjs";

const OS = process.platform === "darwin" ? "mac" : IS_WIN ? "win" : "linux";
const C = { g: "\x1b[32m", r: "\x1b[31m", y: "\x1b[33m", d: "\x1b[2m", b: "\x1b[1m", x: "\x1b[0m" };
const ok = (s) => `${C.g}✓${C.x} ${s}`;
const bad = (s) => `${C.r}✗${C.x} ${s}`;
const warn = (s) => `${C.y}•${C.x} ${s}`;
const hint = (lines) => lines.forEach((l) => console.log(`    ${C.d}${l}${C.x}`));

console.log(`\n${C.b}explainer-video — setup doctor${C.x}  ${C.d}(${OS})${C.x}\n`);

const cfg = readConfig();
const tools = resolveTools(cfg);
let blocking = 0;

// 1. Node >= 22 (HyperFrames renders the background)
if (tools.node22.found) {
  console.log(ok(`Node ${tools.node22.major} for HyperFrames  ${C.d}(${tools.node22.source})${C.x}`));
} else {
  blocking++;
  console.log(bad(`Node ≥ 22 not found (running ${nodeMajor()})  — HyperFrames needs it`));
  hint(
    OS === "mac"
      ? ["brew install node@22   # or:  nvm install 22 && nvm use 22"]
      : OS === "win"
      ? ["winget install OpenJS.NodeJS   # then reopen the terminal", "or use nvm-windows, then: nvm install 22 && nvm use 22"]
      : ["nvm install 22 && nvm use 22   # or your distro's nodejs 22 package"]
  );
  hint(["If you keep Node 22 in a custom location, set tools.node22 in config.json to its full path."]);
}

// 2. HeyGen CLI + auth (the presenter — paid)
if (tools.heygen.found) {
  const auth = run(tools.heygen.path, ["auth", "status"]);
  if (auth.ok) {
    console.log(ok(`HeyGen CLI + authenticated  ${C.d}(${tools.heygen.source})${C.x}`));
  } else {
    blocking++;
    console.log(bad("HeyGen CLI found but NOT authenticated"));
    hint(['heygen auth login              # interactive', "or: set HEYGEN_API_KEY=…  (key from app.heygen.com/settings/api)"]);
  }
} else {
  blocking++;
  console.log(bad("HeyGen CLI not found"));
  hint(
    OS === "win"
      ? ["Download the Windows binary from https://github.com/heygen-com/heygen-cli", "put heygen.exe on your PATH (e.g. ~/bin), then: heygen auth login"]
      : ["curl -fsSL https://static.heygen.ai/cli/install.sh | bash", "then: heygen auth login   (key from app.heygen.com/settings/api)"]
  );
}

// 3. ffmpeg + ffprobe (narration stitch + final composite)
if (tools.ffmpeg.found && tools.ffprobe.found) {
  console.log(ok(`ffmpeg + ffprobe  ${C.d}(${tools.ffmpeg.source})${C.x}`));
} else {
  blocking++;
  console.log(bad(`ffmpeg${tools.ffprobe.found ? "" : "/ffprobe"} not found`));
  hint(
    OS === "mac"
      ? ["brew install ffmpeg"]
      : OS === "win"
      ? ["winget install Gyan.FFmpeg   # then reopen the terminal", "or unzip a static build and set tools.ffmpeg / tools.ffprobe in config.json"]
      : ["sudo apt install ffmpeg   # or your distro's package"]
  );
}

// 4. ElevenLabs key (narration — the Audio skill)
if (process.env.ELEVEN_API_KEY) {
  console.log(ok("ELEVEN_API_KEY set (narration)"));
} else {
  blocking++;
  console.log(bad("ELEVEN_API_KEY not set (narration)"));
  hint(
    OS === "win"
      ? ['$env:ELEVEN_API_KEY="…"     # this session', 'setx ELEVEN_API_KEY "…"      # persist, then reopen the terminal']
      : ["export ELEVEN_API_KEY=…      # add to ~/.zshrc or ~/.bashrc to persist"]
  );
  hint(["Key: elevenlabs.io → Profile → API key. This is the same key the course Audio skill uses."]);
}

// 5. Playwright MCP (Format B only — optional, configured in Claude Code, not here)
console.log(warn("Playwright MCP — only needed for Format B (tool walkthroughs)."));
hint(["Configured inside Claude Code as an MCP server, not by this script. Skip it for Format A."]);

// 6. brand-kit (optional but recommended)
if (brandKitInstalled()) {
  console.log(ok("brand-kit detected — your active brand will be used automatically"));
} else {
  console.log(warn("brand-kit not installed — the skill will ask for your brand once and cache it"));
  hint(["For a shared brand across skills: https://github.com/guyaga/brand-kit"]);
}

// Cache resolved tool paths so the pipeline scripts find them without re-probing.
cfg.tools.ffmpeg = tools.ffmpeg.path || cfg.tools.ffmpeg;
cfg.tools.ffprobe = tools.ffprobe.path || cfg.tools.ffprobe;
cfg.tools.heygen = tools.heygen.path || cfg.tools.heygen;
cfg.tools.node22 = tools.node22.path || cfg.tools.node22;
writeConfig(cfg);

console.log("");
if (blocking === 0) {
  console.log(`${C.g}${C.b}All set.${C.x} Ask Claude: "use the explainer-video skill to make a 90s explainer about …"`);
} else {
  console.log(`${C.y}${C.b}${blocking} thing(s) to fix above.${C.x} Install them, then run ${C.b}node setup.mjs${C.x} again.`);
}
console.log(`${C.d}config: ${CONFIG_PATH}${C.x}\n`);
process.exit(blocking === 0 ? 0 : 1);
