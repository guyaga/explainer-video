// Optional presenter: the member's OWN HeyGen avatar speaking the finished narration (HeyGen Avatar 6).
// Route, best first: the HeyGen CLI (`heygen auth login`), else the REST API with HEYGEN_API_KEY.
//
//   node lib/heygen.mjs check   <spec.json>          -> what would be sent + estimated price (free)
//   node lib/heygen.mjs run     <spec.json> --pay    -> upload narration, create, wait, download (PAID)
//   node lib/heygen.mjs resume  <spec.json> <video_id>  -> keep waiting for a job that was already paid
//   node lib/heygen.mjs avatars                      -> list your own avatar looks (ids to put in spec.json)
//
// spec.presenter:
//   { "mode": "none" }                                   no presenter (default)
//   { "mode": "avatar", "avatarId": "<your look id>" }   your HeyGen avatar / digital twin look
//   { "mode": "photo",  "photo": "me.jpg" }              a photo of you, animated (no transparency)
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { heygenKey } from "./keys.mjs";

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
    aspect_ratio: h.aspectRatio || "16:9",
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
  return { status: pick(j, "data.status", "status"), url: pick(j, "data.video_url", "video_url"), error: pick(j, "data.failure_message", "data.error.message") };
}

async function waitAndDownload(route, id, out) {
  const t0 = Date.now();
  for (;;) {
    const s = await status(route, id);
    if (s.status === "completed") {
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
  const out = path.resolve(specDir, spec.presenterPath || `presenter.${ext}`);
  console.log(`• uploading narration (${route.via})…`);
  const audioId = await upload(route, est.narrationPath);
  const photoId = spec.presenter?.mode === "photo" ? await upload(route, path.resolve(specDir, spec.presenter.photo)) : null;
  const engines = spec.heygen?.engine ? [spec.heygen.engine] : ENGINES;
  let id = null, used = null, lastErr = null;
  for (const engine of engines) {
    try {
      id = await create(route, { ...buildPayload(spec, audioId, engine, photoId), __out: out });
      used = engine;
      break;
    } catch (e) {
      lastErr = e;
      if (!/engine|avatar_v|avatar-6|not (enabled|supported|available)|404|400/i.test(e.message)) throw e;
      console.log(`  HeyGen refused engine ${engine} (${e.message.slice(0, 120)}). Nothing charged; trying the next engine.`);
    }
  }
  if (!id) throw lastErr;
  console.log(`• video_id ${id} on ${used}. If this stops, resume with: node lib/heygen.mjs resume <spec.json> ${id}`);
  await waitAndDownload(route, id, out);
  console.log(`✓ presenter saved: ${out}`);
  return { videoId: id, engine: used, out };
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
      const { spec, dir } = load();
      await film(spec, dir);
    } else if (cmd === "resume") {
      const { spec, dir } = load();
      const ext = spec.presenter?.mode === "avatar" && (spec.heygen?.outputFormat || "webm") === "webm" ? "webm" : "mp4";
      await waitAndDownload(need(heygenRoute()), extra, path.resolve(dir, spec.presenterPath || `presenter.${ext}`));
    } else console.log("commands: check <spec> | run <spec> --pay | resume <spec> <video_id> | avatars");
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
