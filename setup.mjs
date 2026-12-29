#!/usr/bin/env node
// explainer-video doctor: checks what is installed and connected, prints the next step in plain words,
// and caches tool paths in config.json. Free to run. Re-run until the "Next step" list is empty.
import { run, resolveTools, IS_WIN, nodeMajor, hyperframes } from "./lib/env.mjs";
import { readConfig, writeConfig, CONFIG_PATH } from "./lib/config.mjs";
import { brandKitInstalled } from "./lib/brand-source.mjs";
import { voiceSkillInstalled } from "./lib/narrate.mjs";
import { elevenKey, heygenKey } from "./lib/keys.mjs";

const OS = process.platform === "darwin" ? "mac" : IS_WIN ? "win" : "linux";
const ok = (s) => console.log(`  ✓ ${s}`);
const no = (s) => console.log(`  ✗ ${s}`);
const opt = (s) => console.log(`  • ${s}`);
const next = [];

console.log(`\nexplainer-video doctor (${OS})\n`);
const cfg = readConfig();
const tools = resolveTools(cfg);

// Node 22 (HyperFrames)
if (tools.node22.found) ok(`Node ${tools.node22.major}`);
else {
  no(`Node 22 or newer is needed for HyperFrames (you have ${nodeMajor()})`);
  next.push(OS === "mac" ? "brew install node@22" : OS === "win" ? "winget install OpenJS.NodeJS.LTS   (then open a new terminal)" : "nvm install 22 && nvm use 22");
}

// ffmpeg
if (tools.ffmpeg.found && tools.ffprobe.found) ok("ffmpeg + ffprobe");
else {
  no("ffmpeg not found (joins the narration and makes the final film)");
  next.push(OS === "mac" ? "brew install ffmpeg" : OS === "win" ? "winget install Gyan.FFmpeg   (then open a new terminal)" : "sudo apt install ffmpeg");
}

// HyperFrames (renders the animated background; runs through npx, no install needed)
if (tools.node22.found) {
  const hf = hyperframes(["--version"]);
  if (hf.ok) ok(`HyperFrames ${hf.stdout.trim().split(/\s+/).pop()} (renders the background)`);
  else { no("HyperFrames could not start"); next.push("Check your internet connection, then run: npx --yes hyperframes doctor"); }
}

// Narration: the ai-voice-audio skill (CLI or key) or a key here
const ek = elevenKey();
if (voiceSkillInstalled()) ok("ai-voice-audio skill found: narration goes through it (ElevenLabs CLI or key)");
else if (ek.key) ok(`ElevenLabs key found (${ek.source}) for narration`);
else {
  no("No narration route yet (ElevenLabs)");
  next.push("Install the voice skill (recommended), paste into Claude Code:");
  next.push("  Install the ai-voice-audio skill: clone https://github.com/guyaga/10d10s-day05-voice-audio into ~/.claude/skills/ai-voice-audio and run its doctor.");
  next.push(`  Or set a key: ${OS === "win" ? 'setx ELEVENLABS_API_KEY "your-key"' : 'export ELEVENLABS_API_KEY="your-key"'}  (elevenlabs.io → Developers → API keys)`);
}

// Presenter (optional, paid): HeyGen CLI or key
const hg = tools.heygen.found ? run(tools.heygen.path, ["auth", "status"]).ok : false;
if (hg) ok("HeyGen CLI signed in (optional presenter)");
else if (heygenKey().key) ok("HEYGEN_API_KEY found (optional presenter)");
else {
  opt("No HeyGen presenter set up. That's fine: videos work without one.");
  console.log(`      For your own avatar on screen: ${tools.heygen.found ? "heygen auth login" : OS === "win" ? "get the HeyGen CLI from github.com/heygen-com/heygen-cli, then: heygen auth login" : "curl -fsSL https://static.heygen.ai/cli/install.sh | bash && heygen auth login"}`);
  console.log("      or set HEYGEN_API_KEY (app.heygen.com → Settings → API).");
}

// Brand
if (brandKitInstalled()) ok("brand-kit found: your active brand is used automatically");
else opt("No brand-kit. Claude will ask for your colours and logo once (or install https://github.com/guyaga/brand-kit).");

cfg.tools.ffmpeg = tools.ffmpeg.path || cfg.tools.ffmpeg;
cfg.tools.ffprobe = tools.ffprobe.path || cfg.tools.ffprobe;
cfg.tools.heygen = tools.heygen.path || cfg.tools.heygen;
cfg.tools.node22 = tools.node22.path || cfg.tools.node22;
writeConfig(cfg);

console.log("");
if (next.length) {
  console.log("Next step:");
  for (const l of next) console.log("  " + l);
  console.log(`\nThen run this doctor again.  (config: ${CONFIG_PATH})\n`);
  process.exit(1);
}
console.log('All set. Ask Claude: "make a 30-second explainer about ... in Hebrew" (or English).\n');
