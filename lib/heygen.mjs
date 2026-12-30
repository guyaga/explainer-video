// Optional presenter: the member's OWN HeyGen avatar speaking the finished narration (HeyGen Avatar 6).
// Route, best first: the HeyGen CLI (`heygen auth login`), else the REST API with HEYGEN_API_KEY.
//
// The avatar speaks the SAME narration track (audio/narration.mp3), so voice and lips match the film. The result goes
// into the page like the route-B presenter: presenter.webm + presenter/meta.json (where the face is), so it gets the
// same layouts (full, side, bubble, off). Photo mode: `node lib/presenter.mjs face <spec> --photo me.jpg` first puts
// the member on a flat green backdrop; HeyGen animates that picture and `finish` keys the green out.
//
//   node lib/heygen.mjs check   <spec.json>          -> what would be sent + estimated price (free)
//   node lib/heygen.mjs run     <spec.json> --pay    -> upload narration, create, wait, download (PAID)
//   node lib/heygen.mjs resume  <spec.json> <video_id>  -> keep waiting for a job that was already paid
//   node lib/heygen.mjs meta    <spec.json>          -> face position for a presenter.webm you already have
//   node lib/heygen.mjs avatars                      -> list your own avatar looks (ids to put in spec.json)
//
// spec.presenter:
//   { "mode": "invented" }                               route B instead (lib/presenter.mjs), no HeyGen
//   { "mode": "none" }                                   no presenter
//   { "mode": "avatar", "avatarId": "<your look id>" }   your HeyGen avatar / digital twin look
//   { "mode": "photo",  "photo": "me.jpg" }              a photo of you, animated (keyed when it is on green)
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { gate } from "./voicecheck.mjs";
import { heygenKey } from "./keys.mjs";
import { faceBox, finish as finishTake } from "./presenter.mjs";

const API = "https://api.heygen.com";
export const ENGINES = ["heygen-avatar-6", "avatar_v", "avatar_iv"]; // newest first
export const USD_PER_SEC = { "heygen-avatar-6": 0.1, avatar_v: 0.1, avatar_iv: 0.081 }; // 1080p, Dec 2026

// ---------- route ----------
export function heygenRoute() {
  const tools = resolveTools(readConfig());
  const cliOk = tools.heygen.found && run(tools.heygen.path, ["auth", "status"]).ok;
  const { key, source } = heygenKey();
  if (cliOk) return { via: "cli", bin: tools.heygen.path };
  if (key) return { via: "api", key, source };
  return { via: null, cliFound: tools.heygen.found };
}

function need(route) {
  if (route.via) return route;
  throw new Error(
    "No HeyGen connection. Easiest: install the HeyGen CLI and run `heygen auth login`, " +
      "or set HEYGEN_API_KEY (app.heygen.com → Settings → API). Or make the video with no presenter."
  );
}

async function apiCall(route, method, p, body, raw) {
  const headers = { "x-api-key": route.key };
  let data;
  if (raw) data = raw;
  else if (body) { headers["Content-Type"] = "application/json"; data = JSON.stringify(body); }
  const r = await fetch(API + p, { method, headers, body: data });
  const t = await r.text();
  if (!r.ok) { const e = new Error(`HeyGen ${r.status}: ${t.slice(0, 500)}`); e.status = r.status; throw e; }
  return JSON.parse(t);
}

function cliJson(route, args) {
  const r = run(route.bin, args);
  if (!r.ok) { const e = new Error(`heygen ${args.slice(0, 2).join(" ")} failed: ${(r.stderr || r.stdout).slice(0, 500)}`); throw e; }
  const t = r.stdout.trim();
  try { return JSON.parse(t); } catch { return JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)); }
}

const pick = (o, ...keys) => {
  for (const k of keys) { const v = k.split(".").reduce((x, kk) => (x == null ? x : x[kk]), o); if (v != null && v !== "") return v; }
  return null;
};

async function upload(route, file) {
  if (route.via === "cli") return pick(cliJson(route, ["asset", "create", "--file", file]), "data.asset_id", "asset_id", "data.id");
  const form = new FormData();
  form.append("file", new Blob([fs.readFileSync(file)]), path.basename(file));
  return pick(await apiCall(route, "POST", "/v3/assets", null, form), "data.asset_id", "data.id");
}

// ---------- payload ----------
export function buildPayload(spec, audioAssetId, engine, photoAssetId) {
  const p = spec.presenter || {};
  const h = spec.heygen || {};
  const base = {
    audio_asset_id: audioAssetId,
    // a photo keeps its own shape ("auto"): the green-backdrop picture is 9:16, and a forced 16:9 frame would pad or crop it
    aspect_ratio: h.aspectRatio || (p.mode === "photo" ? "auto" : "16:9"),
    resolution: h.resolution || "1080p",
    title: h.title || spec.title || "explainer presenter",
    engine: { type: engine },
  };
  if (h.motionPrompt && engine !== "avatar_v") base.motion_prompt = h.motionPrompt;
  if (p.mode === "avatar") {
    if (!p.avatarId) throw new Error('presenter.mode "avatar" needs presenter.avatarId (run: node lib/heygen.mjs avatars)');
    return { type: "avatar", avatar_id: p.avatarId, output_format: h.outputFormat || "webm", ...base };
  }
  if (p.mode === "photo") return { type: "image", image: { type: "asset_id", asset_id: photoAssetId || "<photo upload>" }, output_format: "mp4", ...base };
  throw new Error('presenter.mode is "none": nothing to film');
}

export function estimate(spec, specDir) {
  const nar = JSON.parse(fs.readFileSync(path.resolve(specDir, spec.outDir || "audio", "narration.json"), "utf8"));
  const engine = spec.heygen?.engine || ENGINES[0];
  return { seconds: nar.totalDuration, engine, usd: Math.ceil(nar.totalDuration * (USD_PER_SEC[engine] ?? 0.1) * 100) / 100, narrationPath: nar.narrationPath };
}

// ---------- create / wait / download ----------
async function create(route, payload) {
  if (route.via === "cli") {
    const tmp = path.join(path.dirname(payload.__out), "heygen.payload.json");
    const { __out, ...body } = payload;
    fs.writeFileSync(tmp, JSON.stringify(body, null, 2), "utf8"); // no BOM
    return pick(cliJson(route, ["video", "create", "-d", tmp]), "data.video_id", "video_id");
  }
  const { __out, ...body } = payload;
  return pick(await apiCall(route, "POST", "/v3/videos", body), "data.video_id");
}

async function status(route, id) {
  const j = route.via === "cli" ? cliJson(route, ["video", "get", id]) : await apiCall(route, "GET", `/v3/videos/${id}`);
  return { status: pick(j, "data.status", "status"), url: pick(j, "data.video_url", "video_url"), error: pick(j, "data.failure_message", "data.error.message"), model: pick(j, "data.model", "data.engine.type", "model") };
}

async function waitAndDownload(route, id, out) {
  const t0 = Date.now();
  for (;;) {
    const s = await status(route, id);
    if (s.status === "completed") {
      if (s.model) console.log(`• HeyGen rendered it on ${s.model}`);
      const buf = Buffer.from(await (await fetch(s.url)).arrayBuffer());
      fs.writeFileSync(out, buf);
      return out;
    }
    if (s.status === "failed") throw new Error(`HeyGen could not render: ${s.error || "unknown"} (failed renders are usually not charged)`);
    if (Date.now() - t0 > 40 * 60 * 1000) throw new Error(`Still rendering after 40 min. Resume later: node lib/heygen.mjs resume <spec.json> ${id}`);
    console.log(`  ${s.status} (${Math.round((Date.now() - t0) / 1000)}s)`);
    await new Promise((r) => setTimeout(r, 15000));
  }
}

export async function film(spec, specDir) {
  const route = need(heygenRoute());
  const est = estimate(spec, specDir);
  const ext = spec.presenter?.mode === "avatar" && (spec.heygen?.outputFormat || "webm") === "webm" ? "webm" : "mp4";
  fs.mkdirSync(path.join(specDir, "presenter"), { recursive: true });
  const out = ext === "webm" ? path.resolve(specDir, "presenter.webm") : path.join(specDir, "presenter", "take.mp4");
  console.log(`• uploading narration (${route.via})…`);
  const audioId = await upload(route, est.narrationPath);
  const greenFace = path.join(specDir, "presenter", "face.png");
  const photoFile = spec.presenter?.mode === "photo" ? (fs.existsSync(greenFace) ? greenFace : path.resolve(specDir, spec.presenter.photo)) : null;
  const photoId = photoFile ? await upload(route, photoFile) : null;
  const engines = spec.heygen?.engine ? [spec.heygen.engine] : ENGINES;
  let id = null, used = null, lastErr = null;
  for (const engine of engines) {
    try {
      id = await create(route, { ...buildPayload(spec, audioId, engine, photoId), __out: out });
      used = engine;
      break;
    } catch (e) {
      lastErr = e;
      if (/asset_not_found/i.test(e.message) || !/engine|avatar_v|avatar-6|not (enabled|supported|available)|404|400/i.test(e.message)) throw e;
      console.log(`  HeyGen refused engine ${engine} (${e.message.slice(0, 120)}). Nothing charged; trying the next engine.`);
    }
  }
  if (!id) throw lastErr;
  console.log(`• video_id ${id} on ${used}. If this stops, resume with: node lib/heygen.mjs resume <spec.json> ${id}`);
  await waitAndDownload(route, id, out);
  console.log(`✓ presenter saved: ${out}`);
  await afterDownload(spec, specDir, out, ext);
  return { videoId: id, engine: used, out };
}

// Make the take usable by the page: a webm avatar only needs the face position; an mp4 (photo mode on green) is keyed.
export async function afterDownload(spec, specDir, out, ext) {
  const specPath = path.join(specDir, "spec.json");
  if (ext === "webm") {
    const box = await faceBox(specPath, out);
    const meta = { schema: "explainer-presenter/1", route: "heygen", src: "presenter.webm", matte: "alpha", ...box };
    fs.writeFileSync(path.join(specDir, "presenter", "meta.json"), JSON.stringify(meta, null, 2));
    console.log("✓ presenter/meta.json written (face position for the layouts)");
  } else if (fs.existsSync(path.join(specDir, "presenter", "face.png"))) {
    await finishTake(specPath); // keyed → presenter.webm + meta.json
  } else {
    const box = await faceBox(specPath, out);
    const meta = { schema: "explainer-presenter/1", route: "heygen", src: "presenter/take.mp4", matte: "none", ...box };
    fs.writeFileSync(path.join(specDir, "presenter", "meta.json"), JSON.stringify(meta, null, 2));
    console.log("✓ presenter/meta.json written. No transparent background: the presenter appears in the round bubble only.");
  }
}

async function listAvatars() {
  const route = need(heygenRoute());
  const j = route.via === "cli" ? cliJson(route, ["avatar", "looks", "list", "--ownership", "private"]) : await apiCall(route, "GET", "/v3/avatars/looks?ownership=private&limit=50");
  const items = pick(j, "data.looks", "data.items", "data") || [];
  for (const l of Array.isArray(items) ? items : []) console.log(`${l.id || l.look_id}\t${l.name || ""}\t${(l.supported_api_engines || []).join(",")}`);
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const [cmd, specArg, extra] = process.argv.slice(2);
  const load = () => { const p = path.resolve(specArg); return { spec: JSON.parse(fs.readFileSync(p, "utf8")), dir: path.dirname(p) }; };
  try {
    if (cmd === "avatars") await listAvatars();
    else if (cmd === "check") {
      const { spec, dir } = load();
      const est = estimate(spec, dir);
      const r = heygenRoute();
      console.log(JSON.stringify({ route: r.via || "not connected", engine: est.engine, seconds: est.seconds, estimated_usd: est.usd, payload: buildPayload(spec, "<narration upload>", est.engine) }, null, 2));
      console.log(`\nAbout $${est.usd} for ${est.seconds}s on HeyGen ${est.engine} (1080p). Nothing was sent. Run with --pay after the user says yes.`);
    } else if (cmd === "run") {
      if (!process.argv.includes("--pay")) throw new Error("This is the paid step. Run `check` first, show the user the price, then add --pay.");
      // the narration must have passed the voice check (or been accepted by ear) before the paid presenter
      if (!process.argv.includes("--skip-voice-check") && !gate(JSON.parse(fs.readFileSync(specArg, "utf8")), path.dirname(path.resolve(specArg))))
        throw new Error("Stopped before paying: check the narration first (node lib/narrate.mjs <spec>, or node scripts/voicecheck/vc.mjs check). --skip-voice-check only if the user listened and wants it as it is.");
      const { spec, dir } = load();
      await film(spec, dir);
    } else if (cmd === "resume") {
      const { spec, dir } = load();
      const ext = spec.presenter?.mode === "avatar" && (spec.heygen?.outputFormat || "webm") === "webm" ? "webm" : "mp4";
      const out = ext === "webm" ? path.resolve(dir, "presenter.webm") : path.join(dir, "presenter", "take.mp4");
      fs.mkdirSync(path.join(dir, "presenter"), { recursive: true });
      await waitAndDownload(need(heygenRoute()), extra, out);
      await afterDownload(spec, dir, out, ext);
    } else if (cmd === "meta") {
      // a presenter.webm made before presenter/meta.json existed: find the face so the layouts fit
      const { spec, dir } = load();
      fs.mkdirSync(path.join(dir, "presenter"), { recursive: true });
      await afterDownload(spec, dir, path.resolve(dir, spec.presenterPath || "presenter.webm"), "webm");
    } else console.log("commands: check <spec> | run <spec> --pay | resume <spec> <video_id> | meta <spec> | avatars");
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
