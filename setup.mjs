#!/usr/bin/env node
// explainer-video doctor: checks what is installed and connected, prints the next step in plain words,
// and caches tool paths in config.json. Free to run. Re-run until the "Next step" list is empty.
import { run, cli, resolveTools, IS_WIN, nodeMajor, hyperframes } from "./lib/env.mjs";
import { readConfig, writeConfig, CONFIG_PATH } from "./lib/config.mjs";
import { brandKitInstalled } from "./lib/brand-source.mjs";
import { elevenKey, heygenKey, falKey, geminiKey } from "./lib/keys.mjs";

const OS = process.platform === "darwin" ? "mac" : IS_WIN ? "win" : "linux";
const ok = (s) => console.log(`  ✓ ${s}`);
const no = (s) => console.log(`  ✗ ${s}`);
const opt = (s) => console.log(`  • ${s}`);
const setKey = (k) => (OS === "win" ? `setx ${k} "your-key"   (then open a new terminal)` : `export ${k}="your-key"   (add it to ~/.zshrc or ~/.bashrc)`);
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
  no("ffmpeg not found (mixes the sound, keys the presenter and makes the final film)");
  next.push(OS === "mac" ? "brew install ffmpeg" : OS === "win" ? "winget install Gyan.FFmpeg   (then open a new terminal)" : "sudo apt install ffmpeg");
}

// HyperFrames (renders the film page; runs through npx, no install needed)
if (tools.node22.found) {
  const hf = hyperframes(["--version"]);
  if (hf.ok) ok(`HyperFrames ${hf.stdout.trim().split(/\s+/).pop()} (renders the film)`);
  else { no("HyperFrames could not start"); next.push("Check your internet connection, then run: npx --yes hyperframes doctor"); }
}

// Narration + music: ElevenLabs CLI (recommended) or key
const ek = elevenKey();
const elLogged = tools.elevenlabs.found && /"logged_in"\s*:\s*true/.test(cli(tools.elevenlabs.path, ["auth", "status", "--format", "json"]).stdout);
if (elLogged) ok("ElevenLabs CLI signed in (narration with Eleven v4, music)");
else if (tools.elevenlabs.found && ek.key) ok(`ElevenLabs CLI + key (${ek.source}) for narration and music`);
else if (ek.key) {
  ok(`ElevenLabs key found (${ek.source}) for narration and music`);
  opt("Optional: the official CLI is easier to keep signed in: npm i -g @elevenlabs/cli  then  elevenlabs auth login");
} else {
  no("No narration route yet (ElevenLabs)");
  next.push("Install the official ElevenLabs CLI and sign in with your browser:");
  next.push("  npm i -g @elevenlabs/cli");
  next.push("  elevenlabs auth login");
  next.push(`  Or set a key instead: ${setKey("ELEVENLABS_API_KEY")}  (elevenlabs.io → Developers → API keys)`);
}

// Presenter route B: an invented presenter (Gemini picture + Happy Wan on fal)
const gk = geminiKey();
const fk = falKey();
const gmOk = tools.genmedia.found;
console.log("\n  Presenter (every explainer has one by default; pick the route that fits you):");
if (gk.key) ok(`Gemini key (${gk.source}): invented presenter picture (Nano Banana 3) and the AI check`);
else { opt("No GEMINI_API_KEY: needed for the invented presenter's picture and the Gemini check (free key)."); console.log(`      Get one at https://aistudio.google.com/apikey, then: ${setKey("GEMINI_API_KEY")}`); }
if (gmOk && fk.key) ok("fal: genmedia CLI + FAL_KEY (Happy Wan lip-sync for the invented presenter)");
else if (fk.key) { ok("fal: FAL_KEY found (Happy Wan lip-sync)"); opt(`Optional fal CLI: ${OS === "win" ? "irm https://genmedia.sh/install.ps1 | iex" : "curl https://genmedia.sh/install -fsS | bash"}  then  genmedia setup`); }
else {
  opt("No fal connection: needed for the invented presenter (Happy Wan, about $0.10 a second at 720p list price).");
  console.log(`      Install the fal CLI: ${OS === "win" ? "irm https://genmedia.sh/install.ps1 | iex   (PowerShell)" : "curl https://genmedia.sh/install -fsS | bash"}`);
  console.log("      then: genmedia setup   (paste your key from https://fal.ai/dashboard/keys)");
  console.log(`      and also: ${setKey("FAL_KEY")}   (the scripts talk to fal's queue with it)`);
}
// Presenter route A: the member's own HeyGen avatar
const hg = tools.heygen.found ? run(tools.heygen.path, ["auth", "status"]).ok : false;
if (hg) ok("HeyGen CLI signed in: your own avatar can present (Avatar 6)");
else if (heygenKey().key) ok("HEYGEN_API_KEY found: your own avatar can present (Avatar 6)");
else {
  opt("No HeyGen: fine. With a HeyGen account your own avatar (or your photo) can present instead.");
  console.log(`      ${tools.heygen.found ? "heygen auth login" : OS === "win" ? "Get the HeyGen CLI from github.com/heygen-com/heygen-cli, then: heygen auth login" : "curl -fsSL https://static.heygen.ai/cli/install.sh | bash && heygen auth login"}   or set HEYGEN_API_KEY`);
}
if (!(gk.key && fk.key) && !hg && !heygenKey().key) opt("Until one presenter route is set up, make videos with \"presenter\": {\"mode\": \"none\"}.");

// Brand
console.log("");
if (brandKitInstalled()) ok("brand-kit found: your active brand is used automatically");
else opt("No brand-kit. Claude will ask for your colours and logo once (or install https://github.com/guyaga/brand-kit).");

for (const k of ["ffmpeg", "ffprobe", "heygen", "node22", "elevenlabs", "genmedia"]) cfg.tools[k] = tools[k]?.path || cfg.tools[k] || "";
writeConfig(cfg);

console.log("");
if (next.length) {
  console.log("Next step:");
  for (const l of next) console.log("  " + l);
  console.log(`\nThen run this doctor again.  (config: ${CONFIG_PATH})\n`);
  process.exit(1);
}
console.log('All set. Ask Claude: "make a 30-second Hebrew explainer about ... with a presenter" (or English).\n');
