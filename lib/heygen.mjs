// Thin wrapper around the HeyGen CLI for the explainer pipeline.
// Subcommands (so Claude can drive long renders across multiple calls):
//   node lib/heygen.mjs upload-audio <file>          -> prints { asset_id }
//   node lib/heygen.mjs upload-image <file>          -> prints { asset_id }   (own-photo presenter)
//   node lib/heygen.mjs create <spec.json>           -> builds payload, creates video, prints { video_id }
//   node lib/heygen.mjs status <video_id>            -> prints { status }
//   node lib/heygen.mjs download <video_id> <out>    -> downloads the rendered file
//   node lib/heygen.mjs run <spec.json>              -> upload-audio + create + poll + download (one shot;
//                                                       good for run_in_background — polls internally)
//
// Presenter modes in the spec:
//   "presenter": { "mode": "image",  "assetId": "<heygen asset id of your photo>" }
//   "presenter": { "mode": "avatar", "avatarId": "<heygen stock avatar / look id>" }
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";

// ---- low-level ----
function heygenJson(heygen, args) {
  const r = run(heygen, args);
  if (!r.ok) throw new Error(`heygen ${args[0]} ${args[1] || ""} failed (exit ${r.code}):\n${r.stderr || r.stdout}`);
  return parseJsonLoose(r.stdout);
}

function parseJsonLoose(s) {
  const t = (s || "").trim();
  if (!t) return {};
  try {
    return JSON.parse(t);
  } catch {
    const i = t.indexOf("{");
    const j = t.lastIndexOf("}");
    if (i >= 0 && j > i) return JSON.parse(t.slice(i, j + 1));
    throw new Error(`could not parse HeyGen JSON output: ${t.slice(0, 200)}`);
  }
}

const pick = (obj, ...keys) => {
  for (const k of keys) {
    const v = k.split(".").reduce((o, kk) => (o == null ? o : o[kk]), obj);
    if (v != null && v !== "") return v;
  }
  return null;
};

export function uploadAsset(heygen, file) {
  if (!fs.existsSync(file)) throw new Error(`file not found: ${file}`);
  const out = heygenJson(heygen, ["asset", "create", "--file", file]);
  const id = pick(out, "data.asset_id", "asset_id", "data.id", "id");
  if (!id) throw new Error(`no asset_id in HeyGen response: ${JSON.stringify(out).slice(0, 200)}`);
  return id;
}

export function buildPayload(spec, audioAssetId) {
  const h = spec.heygen || {};
  const p = spec.presenter || {};
  const base = {
    audio_asset_id: audioAssetId,
    aspect_ratio: h.aspectRatio || "16:9",
    resolution: h.resolution || "1080p",
    fit: h.fit || "contain",
    output_format: h.outputFormat || "webm", // native alpha matte — best key
    title: h.title || spec.title || "explainer presenter",
  };
  if (p.mode === "avatar") {
    if (!p.avatarId) throw new Error('presenter.mode "avatar" requires presenter.avatarId');
    return { type: "avatar", avatar_id: p.avatarId, ...base };
  }
  // default: own-photo (image) avatar
  if (!p.assetId) throw new Error('presenter.mode "image" requires presenter.assetId (upload your photo first)');
  return {
    type: "image",
    image: { type: "asset_id", asset_id: p.assetId },
    expressiveness: h.expressiveness || "medium",
    motion_prompt: h.motionPrompt || "subtle natural presenter gestures, calm and confident, minimal movement",
    ...base,
  };
}

export function createVideo(heygen, spec, audioAssetId, { writePayloadTo } = {}) {
  const payload = buildPayload(spec, audioAssetId);
  // Derive a unique payload filename from the spec so concurrent renders don't clobber each other's payload.
  const specBase = spec.__specPath ? path.basename(spec.__specPath).replace(/\.json$/i, "") : "video";
  const payloadPath =
    writePayloadTo || path.join(path.dirname(path.resolve(spec.__specPath || "payload.json")), `${specBase}.payload.json`);
  // BOM-free — Go's JSON parser rejects a BOM.
  fs.writeFileSync(payloadPath, JSON.stringify(payload, null, 2), { encoding: "utf8" });
  const out = heygenJson(heygen, ["video", "create", "-d", payloadPath]);
  const id = pick(out, "data.video_id", "video_id", "data.id", "id");
  if (!id) throw new Error(`no video_id in HeyGen response: ${JSON.stringify(out).slice(0, 200)}`);
  return { videoId: id, payloadPath };
}

export function getStatus(heygen, videoId) {
  const out = heygenJson(heygen, ["video", "get", videoId]);
  return {
    status: pick(out, "data.status", "status") || "unknown",
    url: pick(out, "data.video_url", "video_url", "data.url"),
    raw: out,
  };
}

export function downloadVideo(heygen, videoId, out) {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const r = run(heygen, ["video", "download", videoId, "--output-path", out]);
  if (!r.ok) throw new Error(`heygen video download failed:\n${r.stderr || r.stdout}`);
  if (!fs.existsSync(out)) throw new Error(`download reported success but ${out} is missing`);
  return out;
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export async function runAll(heygen, spec, { outPath, pollMs = 15000, maxMs = 25 * 60 * 1000 } = {}) {
  if (!spec.narrationPath || !fs.existsSync(spec.narrationPath))
    throw new Error(`spec.narrationPath missing or not found: ${spec.narrationPath}`);
  console.log("• uploading narration…");
  const audioAssetId = uploadAsset(heygen, spec.narrationPath);
  console.log("  audio asset:", audioAssetId);
  console.log("• creating video…");
  const { videoId, payloadPath } = createVideo(heygen, spec, audioAssetId);
  console.log("  video id:", videoId, " (payload:", payloadPath + ")");
  const dest = outPath || spec?.heygen?.outPath || "presenter.webm";
  const started = Date.now();
  let waited = 0;
  while (waited < maxMs) {
    const { status } = getStatus(heygen, videoId);
    console.log(`  status: ${status} (${Math.round((Date.now() - started) / 1000)}s)`);
    if (status === "completed") {
      console.log("• downloading…");
      downloadVideo(heygen, videoId, dest);
      console.log("  saved:", dest);
      return { videoId, outPath: dest };
    }
    if (status === "failed" || status === "error") throw new Error(`HeyGen render ${status} for ${videoId}`);
    sleep(pollMs);
    waited = Date.now() - started;
  }
  throw new Error(`HeyGen render timed out after ${Math.round(maxMs / 60000)} min (video ${videoId})`);
}

// ---- CLI ----
function main() {
  const [cmd, a1, a2] = process.argv.slice(2);
  const cfg = readConfig();
  const heygen = requireTool(resolveTools(cfg), "heygen");
  const loadSpec = (p) => {
    const spec = JSON.parse(fs.readFileSync(p, "utf8"));
    spec.__specPath = path.resolve(p);
    return spec;
  };

  switch (cmd) {
    case "upload-audio":
    case "upload-image": {
      if (!a1) die("usage: heygen.mjs upload-audio|upload-image <file>");
      console.log(JSON.stringify({ asset_id: uploadAsset(heygen, a1) }));
      break;
    }
    case "create": {
      if (!a1) die("usage: heygen.mjs create <spec.json>");
      const spec = loadSpec(a1);
      const audioAssetId = uploadAsset(heygen, spec.narrationPath);
      const { videoId } = createVideo(heygen, spec, audioAssetId);
      console.log(JSON.stringify({ video_id: videoId, audio_asset_id: audioAssetId }));
      break;
    }
    case "payload": {
      // dry-run: print the payload HeyGen would receive (no API call, no cost)
      if (!a1) die("usage: heygen.mjs payload <spec.json>");
      const spec = loadSpec(a1);
      console.log(JSON.stringify(buildPayload(spec, "<audio_asset_id>"), null, 2));
      break;
    }
    case "status": {
      if (!a1) die("usage: heygen.mjs status <video_id>");
      console.log(JSON.stringify(getStatus(heygen, a1)));
      break;
    }
    case "download": {
      if (!a1 || !a2) die("usage: heygen.mjs download <video_id> <out>");
      console.log(JSON.stringify({ out: downloadVideo(heygen, a1, a2) }));
      break;
    }
    case "run": {
      if (!a1) die("usage: heygen.mjs run <spec.json>");
      runAll(heygen, loadSpec(a1), { outPath: a2 }).then((r) => console.log("DONE", JSON.stringify(r)));
      break;
    }
    default:
      die("commands: upload-audio | upload-image | payload | create | status | download | run");
  }
}
function die(m) {
  console.error(m);
  process.exit(2);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) main();
