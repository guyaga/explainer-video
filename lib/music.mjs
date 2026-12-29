// A music bed for the film: ElevenLabs Music (music_v2_5), instrumental, cut to the film's length.
//   node lib/music.mjs <spec.json> ["prompt"]        → <project>/music.mp3 and spec.musicPath
// Route: the official ElevenLabs CLI (`elevenlabs auth login`, or ELEVENLABS_API_KEY), else the REST API.
// The look sets the default prompt (lib/looks.mjs → music). About $0.10-0.20 for a 30-60 s bed on a paid plan.
// The final mix ducks it under the voice (lib/composite.mjs), so it can be a little busy.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { cli } from "./env.mjs";
import { elevenCli } from "./narrate.mjs";
import { elevenKey } from "./keys.mjs";
import { LOOKS, resolveLookId } from "./looks.mjs";

export async function makeMusic(specPath, prompt) {
  const dir = path.dirname(path.resolve(specPath));
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const narFile = path.resolve(dir, spec.outDir || "audio", "narration.json");
  const total = fs.existsSync(narFile) ? JSON.parse(fs.readFileSync(narFile, "utf8")).totalDuration : 30;
  const look = LOOKS[resolveLookId(spec.look)];
  const text = prompt || spec.musicPrompt || look.music;
  const body = { prompt: `${text} Instrumental only, no vocals. Steady energy from start to end, a clean ending on the last bar.`,
    model_id: "music_v2_5", music_length_ms: Math.round((total + 1.5) * 1000), force_instrumental: true };
  const out = path.join(dir, "music.mp3");
  let buf = null;
  const cl = elevenCli();
  if (cl && !cl.unusable) {
    const env = { ...process.env, ...(cl.key && !cl.loggedIn ? { ELEVENLABS_API_KEY: cl.key } : {}) };
    const r = cli(cl.bin, ["music", "compose", "--json", "-", "--format", "raw"], { env, input: JSON.stringify(body), encoding: "buffer", timeout: 600000 });
    if (r.ok && r.stdout.length > 10000) buf = r.stdout;
  }
  if (!buf) {
    const { key } = elevenKey();
    if (!key) throw new Error("No ElevenLabs connection for music. `elevenlabs auth login` or set ELEVENLABS_API_KEY. Or set spec.musicPath to your own file.");
    const r = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", { method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(`ElevenLabs music ${r.status}: ${(await r.text()).slice(0, 300)}`);
    buf = Buffer.from(await r.arrayBuffer());
  }
  fs.writeFileSync(out, buf);
  if (spec.musicPath !== "music.mp3") { spec.musicPath = "music.mp3"; fs.writeFileSync(specPath, JSON.stringify(spec, null, 2)); }
  console.log(`✓ ${out}  (${(body.music_length_ms / 1000).toFixed(1)} s, music_v2_5, look "${look.name}")`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const [specPath, prompt] = process.argv.slice(2);
  if (!specPath) { console.error('usage: node lib/music.mjs <spec.json> ["prompt"]'); process.exit(2); }
  try { await makeMusic(specPath, prompt); } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
