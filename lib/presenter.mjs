// Route B presenter: an invented person (no HeyGen account needed) who speaks your narration.
//   1. face   – Nano Banana 3 makes a picture of an invented presenter on a flat chroma-green backdrop (GEMINI_API_KEY)
//   2. track  – the narration as ONE track that starts at second zero, as long as the take
//   3. check  – prints the Happy Wan prompt and the price. Sends nothing.
//   4. run    – Happy Wan on fal lip-syncs the picture to the track (PAID; genmedia CLI or FAL_KEY)
//   5. finish – lines the take up with the narration clock, keys out the green, writes presenter.webm (transparent)
//               and presenter/meta.json (where the face is, for the layouts). Your original narration goes back over
//               the picture in the final mix; the model's own audio is thrown away.
//
//   node lib/presenter.mjs face   <spec.json> ["description of the person"]  [--photo me.jpg]   (~$0.05)
//   node lib/presenter.mjs track  <spec.json>
//   node lib/presenter.mjs check  <spec.json>
//   node lib/presenter.mjs run    <spec.json> --pay          (resumes a submitted job, never pays twice)
//   node lib/presenter.mjs finish <spec.json>
//   node lib/presenter.mjs all    <spec.json> --pay          (face if missing → track → run → finish)
//
// spec.presenter: { "mode": "invented", "describe": "...", "resolution": "720p", "keyColor": "#00B140" }
// Files go to <project>/presenter/: face.png, track.wav, prompt.txt, take.mp4, take.request.json, meta.json,
// and <project>/presenter.webm.
import * as fs from "node:fs";
import * as path from "node:path";
import * as url from "node:url";
import { run, cli, resolveTools, requireTool } from "./env.mjs";
import { readConfig } from "./config.mjs";
import { gate } from "./voicecheck.mjs";
import { falKey, geminiKey } from "./keys.mjs";

export const HAPPY_WAN = "alibaba/happy-wan/reference-to-video";
// fal list prices per second of output (Dec 2026). Your account may have a discount; `check` asks fal for the real price.
export const HW_USD_PER_SEC = { "480p": 0.05, "720p": 0.1, "1080p": 0.2 };
const NB3 = "gemini-nano-banana-3";
const VISION = "gemini-helium";
const KEY_HEX = "#00B140";

const DEFAULT_PERSON =
  "a friendly woman in her early 30s, shoulder-length dark brown hair tied back neatly, light makeup, wearing a plain " +
  "warm-grey crew-neck sweater";

const FACE_PROMPT = (who, key) =>
  `Photoreal studio photograph of ${who}, an online course presenter. Medium shot from the waist up, centred, standing ` +
  `square to the camera, the head in the upper third of the frame with clear space above it, looking straight into the lens, ` +
  `mouth relaxed and slightly open as if about to speak, a natural friendly expression, no grin. Lips fully visible, hands ` +
  `relaxed at waist height, below the chest. The background is a perfectly flat, evenly lit chroma-key green studio wall, ` +
  `exactly the colour ${key}, with no shadows, no gradient, no floor line and no objects. Soft front key light and a gentle rim ` +
  `light that separates the hair from the green. Tidy hair with no loose strands. Clothing has no green in it. No text, no logos, ` +
  `no watermark, no jewellery that reflects green.`;

const KEEP_PHOTO =
  " Exactly the person in the reference photo: same face shape, nose, eyes, skin and hair. Do not beautify, slim or make younger.";

// ---------- helpers ----------
const r2 = (n) => Math.round(n * 100) / 100;
function paths(specPath) {
  const dir = path.dirname(path.resolve(specPath));
  const p = path.join(dir, "presenter");
  fs.mkdirSync(p, { recursive: true });
  return {
    dir, p,
    face: path.join(p, "face.png"),
    track: path.join(p, "track.wav"),
    prompt: path.join(p, "prompt.txt"),
    take: path.join(p, "take.mp4"),
    req: path.join(p, "take.request.json"),
    aligned: path.join(p, "take.aligned.mp4"),
    meta: path.join(p, "meta.json"),
    webm: path.join(dir, "presenter.webm"),
    nar: null,
  };
}
function loadSpec(specPath) { return JSON.parse(fs.readFileSync(specPath, "utf8")); }
function narration(spec, dir) {
  const f = path.resolve(dir, spec.outDir || "audio", "narration.json");
  if (!fs.existsSync(f)) throw new Error("No narration yet. Run: node lib/narrate.mjs <spec.json> (the presenter speaks the narration).");
  return JSON.parse(fs.readFileSync(f, "utf8"));
}
function probe(ffprobe, f, entries = "format=duration") {
  return run(ffprobe, ["-v", "error", "-show_entries", entries, "-of", "default=nw=1:nokey=1", f]).stdout.trim();
}
const takeSeconds = (nar) => Math.min(45, Math.max(2, Math.ceil(nar.totalDuration)));

// ---------- 1. face ----------
export async function makeFace(specPath, describe, { photo } = {}) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const { key } = geminiKey();
  if (!key) throw new Error("Set GEMINI_API_KEY (free key at https://aistudio.google.com/apikey), or give your own picture with --photo.");
  const who = describe || spec.presenter?.describe || DEFAULT_PERSON;
  const keyHex = spec.presenter?.keyColor || KEY_HEX;
  const parts = [];
  if (photo) {
    const b = fs.readFileSync(path.resolve(photo));
    parts.push({ inline_data: { mime_type: /\.png$/i.test(photo) ? "image/png" : "image/jpeg", data: b.toString("base64") } });
  }
  parts.push({ text: FACE_PROMPT(photo ? "the person in the reference photo" : who, keyHex) + (photo ? KEEP_PHOTO : "") });
  const body = { contents: [{ role: "user", parts }], generationConfig: { responseModalities: ["TEXT", "IMAGE"], imageConfig: { aspectRatio: "9:16", imageSize: "2K" } } };
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${NB3}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body),
    });
    const t = await r.text();
    if (!r.ok) { if (i === 2) throw new Error(`Gemini refused: ${r.status} ${t.slice(0, 300)}`); continue; }
    const j = JSON.parse(t);
    const img = (j.candidates?.[0]?.content?.parts || []).filter((p) => p.inlineData && !p.thought).pop();
    if (img) {
      fs.writeFileSync(P.face, Buffer.from(img.inlineData.data, "base64"));
      console.log(`✓ ${P.face}  (Nano Banana 3, 2K, about $0.05). Look at it full size: face large, mouth relaxed, flat green behind.`);
      return P.face;
    }
  }
  throw new Error("No image after 3 tries. Change the description and run it again.");
}

// ---------- 2. track ----------
// The narration already sits on the film clock (it starts after a short lead-in). We keep that clock: the track is the
// narration itself, padded to the take length. One track from zero is what keeps Hebrew lips in sync.
export function makeTrack(specPath) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const nar = narration(spec, P.dir);
  const ffmpeg = requireTool(resolveTools(readConfig()), "ffmpeg");
  const secs = takeSeconds(nar);
  if (nar.totalDuration > 45) throw new Error(`The narration is ${nar.totalDuration}s; one Happy Wan take holds at most 45 s. Shorten the script.`);
  const r = run(ffmpeg, ["-v", "error", "-y", "-i", nar.narrationPath, "-af", `apad=whole_dur=${secs},atrim=0:${secs}`, "-ar", "48000", "-ac", "1", P.track]);
  if (!r.ok) throw new Error(`track failed: ${r.stderr.slice(-400)}`);
  console.log(`✓ ${P.track}  ${secs}s, narration from second zero (speech starts at ${nar.beats[0].start}s)`);
  return { track: P.track, seconds: secs };
}

// ---------- 3. prompt + price ----------
export function buildPrompt(spec, nar) {
  const lang = { he: "Hebrew", en: "English", ar: "Arabic", fr: "French", es: "Spanish", de: "German", ru: "Russian" }[(spec.language || "en").slice(0, 2)] || "the language of the recording";
  const secs = takeSeconds(nar);
  const keyHex = spec.presenter?.keyColor || KEY_HEX;
  const beats = [];
  let t = 0;
  const clean = (s) => String(s).replace(/\[[^\]]*\]\s*/g, "").replace(/\*\*/g, "").trim();
  nar.beats.forEach((b, i) => {
    if (b.start - t > 0.05) beats.push(`${t.toFixed(1)}-${b.start.toFixed(1)}s: She looks into the lens, mouth closed, a small breath.`);
    const line = clean(spec.scenes?.[i]?.say ?? b.words.map((w) => w.text).join(" "));
    beats.push(`${b.start.toFixed(1)}-${b.end.toFixed(1)}s: She says in ${lang}: "${line}" She faces the camera and articulates every word${i === nar.beats.length - 1 ? " right through the last word" : ""}.`);
    t = b.end;
  });
  if (secs - t > 0.05) beats.push(`${t.toFixed(1)}-${secs}s: She holds a warm closed-mouth smile. Silence.`);
  return [
    `OVERVIEW: One uninterrupted locked-off shot of an online course presenter talking to the camera in front of a flat chroma-green wall. Only she moves her lips. Calm, natural, warm delivery with small head movements and occasional relaxed hand gestures below the chest.`,
    ``,
    `REFERENCES: @Image1 is the presenter: keep her face, hair, clothes and the framing exactly as in @Image1. @Audio1 is the recorded narration. @Audio1 is placed at zero and drives the lips at its original speed: keep its voice, its words and its timing.`,
    ``,
    `SETUP: Medium shot from the waist up, centred, the head in the upper third. Camera completely static: no zoom, no pan, no push in. The background stays a perfectly flat, evenly lit chroma-key green (${keyHex}) the whole time, with no shadows, no objects and no change in colour. Hands never come up to the face.`,
    ``,
    ...beats,
    ``,
    `EXCLUDE: No cuts. No camera movement. No other people. No other speech, no narration, no singing. No on-screen text. No music. Nothing in front of her face.`,
  ].join("\n");
}

// fal's public estimate API returns the list price only; some accounts get a discount on top (seen: 50%),
// which shows on fal.ai/dashboard/usage after the run. So we quote the list price: the bill is never higher.
function falPrice(spec, secs) {
  const res = spec.presenter?.resolution || "720p";
  return { res, list: r2(secs * HW_USD_PER_SEC[res]) };
}

export async function check(specPath) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const nar = narration(spec, P.dir);
  const secs = takeSeconds(nar);
  const prompt = buildPrompt(spec, nar);
  fs.writeFileSync(P.prompt, prompt, "utf8");
  const price = falPrice(spec, secs);
  const route = falRoute();
  console.log(prompt);
  console.log(`\n• prompt saved: ${P.prompt}`);
  console.log(`• face: ${fs.existsSync(P.face) ? P.face : "missing (run: face)"}   track: ${fs.existsSync(P.track) ? P.track : "missing (run: track)"}`);
  console.log(`• route: ${route.via || "not connected (install genmedia and run `genmedia setup`, or set FAL_KEY)"}`);
  console.log(`\nHappy Wan ${price.res}, ${secs}s: list price $${price.list} (an account discount, if you have one, is taken off by fal). Nothing was sent.`);
  console.log(`Show the user this price. After a clear yes: node lib/presenter.mjs run <spec.json> --pay  (takes 10-20 minutes)`);
  return { secs, price, prompt };
}

// ---------- 4. run (paid) ----------
export function falRoute() {
  const tools = resolveTools(readConfig());
  const { key } = falKey();
  if (tools.genmedia.found) {
    const r = cli(tools.genmedia.path, ["whoami"]);
    if (r.ok || key) return { via: "genmedia CLI", bin: tools.genmedia.path, key };
  }
  if (key) return { via: "fal REST (FAL_KEY)", key };
  return { via: null };
}

async function falFetch(route, u, body) {
  const r = await fetch(u, { method: body ? "POST" : "GET", headers: { Authorization: `Key ${route.key}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  try { return JSON.parse(t); } catch { throw new Error(`fal ${r.status}: ${t.slice(0, 300)}`); }
}
async function upload(route, f) {
  if (route.bin) {
    const r = cli(route.bin, ["upload", f], { timeout: 300000 });
    const u = (r.stdout.match(/"(?:cdn_url|url|file_url)"\s*:\s*"([^"]+)"/) || [])[1] || (r.stdout.match(/https:\/\/\S+/) || [])[0];
    if (u) return u;
    if (!route.key) throw new Error(`genmedia upload failed: ${(r.stderr || r.stdout).slice(0, 300)}`);
  }
  const ct = /\.png$/i.test(f) ? "image/png" : /\.jpe?g$/i.test(f) ? "image/jpeg" : /\.wav$/i.test(f) ? "audio/wav" : "audio/mpeg";
  const j = await falFetch(route, "https://rest.alpha.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3", { content_type: ct, file_name: path.basename(f) });
  const r = await fetch(j.upload_url, { method: "PUT", headers: { "Content-Type": ct }, body: fs.readFileSync(f) });
  if (!r.ok) throw new Error(`fal upload failed ${r.status}`);
  return j.file_url;
}

export async function runTake(specPath) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const nar = narration(spec, P.dir);
  const route = falRoute();
  if (!route.via) throw new Error("No fal connection. Install the genmedia CLI and run `genmedia setup` (or set FAL_KEY). Run `node setup.mjs`.");
  if (!route.key) throw new Error("This script talks to fal's queue with your key: genmedia keeps it in its own config, so also set FAL_KEY for this run.");
  if (fs.existsSync(P.take)) { console.log(`✓ take already here: ${P.take}`); return P.take; }
  let saved = fs.existsSync(P.req) ? JSON.parse(fs.readFileSync(P.req, "utf8")) : null;
  if (!saved) {
    if (!fs.existsSync(P.face)) throw new Error("No face yet: node lib/presenter.mjs face <spec.json>");
    if (!fs.existsSync(P.track)) makeTrack(specPath);
    const secs = takeSeconds(nar);
    const prompt = fs.existsSync(P.prompt) ? fs.readFileSync(P.prompt, "utf8") : buildPrompt(spec, nar);
    console.log("• uploading the face and the track…");
    const body = {
      prompt,
      reference_image_urls: [await upload(route, P.face)],
      reference_audio_urls: [await upload(route, P.track)],
      resolution: spec.presenter?.resolution || "720p",
      aspect_ratio: "9:16",
      duration: secs,
      audio: true,
    };
    const sub = await falFetch(route, `https://queue.fal.run/${HAPPY_WAN}`, body);
    if (!sub.request_id) throw new Error(`fal submit failed: ${JSON.stringify(sub).slice(0, 400)}`);
    saved = { endpoint: HAPPY_WAN, request_id: sub.request_id, status_url: sub.status_url, response_url: sub.response_url, seconds: secs, resolution: body.resolution, submitted: new Date().toISOString() };
    fs.writeFileSync(P.req, JSON.stringify(saved, null, 2));
    console.log(`• queued on fal (${saved.request_id}). If this stops, run the same command again: it resumes this job.`);
  } else console.log(`• resuming fal job ${saved.request_id}`);
  const base = `https://queue.fal.run/alibaba/happy-wan/requests/${saved.request_id}`;
  const t0 = Date.now();
  for (let i = 0; ; i++) {
    const st = await falFetch(route, saved.status_url || `${base}/status`);
    if (st.status === "COMPLETED") break;
    if (st.status && !["IN_QUEUE", "IN_PROGRESS"].includes(st.status)) throw new Error(`fal job failed: ${JSON.stringify(st).slice(0, 400)}`);
    if (Date.now() - t0 > 60 * 60 * 1000) throw new Error("Still running after an hour. Run the same command later to resume.");
    if (i % 6 === 0) console.log(`  ${st.status || "waiting"} (${Math.round((Date.now() - t0) / 1000)}s)`);
    await new Promise((s) => setTimeout(s, 10000));
  }
  const r = await falFetch(route, saved.response_url || base);
  const v = r.video || r.data?.video;
  if (!v?.url) throw new Error(`fal result has no video: ${JSON.stringify(r).slice(0, 300)}`);
  fs.writeFileSync(P.take, Buffer.from(await (await fetch(v.url)).arrayBuffer()));
  fs.appendFileSync(path.join(P.p, "cost.log"), `${new Date().toISOString()} happy-wan ${saved.resolution} ${saved.seconds}s request ${saved.request_id}\n`);
  console.log(`✓ take saved: ${P.take}`);
  return P.take;
}

// ---------- 5. finish: align → key → meta ----------
// Speech segments of a file (silencedetect), as [start, end] pairs.
export function speech(ffmpeg, f, dur) {
  const r = run(ffmpeg, ["-v", "info", "-i", f, "-vn", "-af", "highpass=f=120,silencedetect=noise=-34dB:d=0.22", "-f", "null", "-"]);
  const txt = r.stderr;
  const starts = [...txt.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...txt.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  const segs = [];
  let cur = starts.length && starts[0] < 0.05 ? null : 0;
  const ev = [...starts.map((t) => ["s", t]), ...ends.map((t) => ["e", t])].sort((a, b) => a[1] - b[1]);
  for (const [k, t] of ev) {
    if (k === "s" && cur != null) { if (t - cur > 0.15) segs.push([cur, t]); cur = null; }
    if (k === "e") cur = t;
  }
  if (cur != null && dur - cur > 0.15) segs.push([cur, dur]);
  return segs;
}

// Happy Wan re-speaks the reference audio at its own pace (in the test the middle line ran 1.2 s late), so one
// global stretch is not enough. We warp the take piece by piece onto the narration clock:
//   1. In both the take and the narration, the (lines-1) longest pauses are the gaps between lines.
//   2. Every line's speech span in the take is stretched onto the same line's span in the narration.
//   3. Inside a line, pauses are matched too when both sides have the same number of them.
// Talking stays natural between 0.8x and 1.25x; a piece outside that is clamped and reported.
export function warpPoints(takeSegs, narSegs, lines) {
  // a click or breath at the very start or end is not a line
  const trim = (segs) => { const o = segs.slice(); while (o.length > lines && o[o.length - 1][1] - o[o.length - 1][0] < 0.25) o.pop(); while (o.length > lines && o[0][1] - o[0][0] < 0.12) o.shift(); return o; };
  takeSegs = trim(takeSegs); narSegs = trim(narSegs);
  const gaps = (segs) => segs.slice(1).map((sg, i) => ({ s: segs[i][1], e: sg[0], i }))
    .sort((x, y) => (y.e - y.s) - (x.e - x.s)).slice(0, lines - 1).sort((x, y) => x.s - y.s);
  const spans = (segs) => {
    const g = gaps(segs);
    const out = [];
    let from = 0;
    for (const gp of [...g, { i: segs.length - 1 }]) { out.push(segs.slice(from, gp.i + 1)); from = gp.i + 1; }
    return out;
  };
  const A = spans(takeSegs), B = spans(narSegs);
  if (A.length !== B.length) return null;
  const pts = [];
  A.forEach((la, k) => {
    const lb = B[k];
    if (la.length === lb.length) la.forEach((sg, j) => { pts.push([sg[0], lb[j][0]], [sg[1], lb[j][1]]); });
    else pts.push([la[0][0], lb[0][0]], [la[la.length - 1][1], lb[lb.length - 1][1]]);
  });
  return pts;
}

export function align(specPath) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const nar = narration(spec, P.dir);
  const tools = resolveTools(readConfig());
  const ffmpeg = requireTool(tools, "ffmpeg"), ffprobe = requireTool(tools, "ffprobe");
  const dur = parseFloat(probe(ffprobe, P.take));
  const takeSegs = speech(ffmpeg, P.take, dur);
  const narSegs = speech(ffmpeg, nar.narrationPath, nar.totalDuration);
  const lines = nar.beats.length;
  const pts = takeSegs.length >= lines && narSegs.length >= lines ? warpPoints(takeSegs, narSegs, lines) : null;
  if (!pts) { console.log("  (could not find the line gaps in the take: kept as is; check lip-sync by eye)"); fs.copyFileSync(P.take, P.aligned); return { pieces: 0 }; }
  // pieces: [0 → first speech], each speech/pause piece, then the tail at normal speed
  const knots = [[0, 0], ...pts];
  const pieces = [];
  let clamped = 0, worstLine = 0;
  for (let i = 1; i < knots.length; i++) {
    const [ta, na] = knots[i - 1], [tb, nb] = knots[i];
    if (tb - ta < 0.02) continue;
    let k = Math.max(0.01, nb - na) / (tb - ta);
    const isSpeech = i % 2 === 0; // after [0,0] the knots alternate: speech start, speech end, ...
    if (isSpeech && (k < 0.8 || k > 1.25)) { clamped++; k = Math.min(1.25, Math.max(0.8, k)); }
    if (!isSpeech) k = Math.min(3, Math.max(0.3, k));
    pieces.push({ ta, tb, k, isSpeech });
  }
  const lastT = knots[knots.length - 1][0];
  if (dur - lastT > 0.05) pieces.push({ ta: lastT, tb: dur, k: 1 });
  for (const [t, n] of pts) worstLine = Math.max(worstLine, Math.abs(n - t));
  const fc = pieces.map((p, i) => `[0:v]trim=start=${p.ta.toFixed(3)}:end=${p.tb.toFixed(3)},setpts=(PTS-STARTPTS)*${p.k.toFixed(4)}[p${i}]`).join(";") +
    `;${pieces.map((_, i) => `[p${i}]`).join("")}concat=n=${pieces.length}:v=1:a=0,fps=30[v]`;
  const ks = pieces.filter((p) => p.isSpeech).map((p) => p.k);
  console.log(`  warped ${pieces.length} pieces onto the narration clock (speech pieces ${Math.min(...ks).toFixed(2)}x-${Math.max(...ks).toFixed(2)}x; before warping the take drifted up to ${worstLine.toFixed(2)} s)`);
  if (clamped) console.log(`  ! ${clamped} piece(s) needed more than 0.8-1.25x and were clamped: watch those lines for lip-sync.`);
  const r = run(ffmpeg, ["-v", "error", "-y", "-i", P.take, "-an", "-filter_complex", fc, "-map", "[v]", "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", P.aligned]);
  if (!r.ok) throw new Error(`align failed: ${r.stderr.slice(-600)}`);
  return { pieces: pieces.length, drift: worstLine, clamped };
}

export function key(specPath) {
  const P = paths(specPath);
  const spec = loadSpec(specPath);
  const tools = resolveTools(readConfig());
  const ffmpeg = requireTool(tools, "ffmpeg");
  const src = fs.existsSync(P.aligned) ? P.aligned : P.take;
  const raw = sampleKey(ffmpeg, src);
  const col = raw || (spec.presenter?.keyColor || KEY_HEX).replace("#", "0x");
  const sim = spec.presenter?.keySimilarity ?? 0.1;
  const blend = spec.presenter?.keyBlend ?? 0.04;
  // chromakey → despill (kills the green rim on hair) → a 1 px choke of the matte → VP9 with alpha
  const vf = `format=yuva444p,chromakey=${col}:${sim}:${blend},despill=type=green:mix=0.6:expand=0.1,` +
    `split[c][a];[a]alphaextract,erosion,gblur=sigma=0.6[m];[c][m]alphamerge,format=yuva420p`;
  const r = run(ffmpeg, ["-v", "error", "-y", "-i", src, "-an", "-filter_complex", vf, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-auto-alt-ref", "0", "-b:v", "6M", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1", P.webm]);
  if (!r.ok) throw new Error(`key failed: ${r.stderr.slice(-600)}`);
  console.log(`✓ ${P.webm}  (keyed on ${col}, similarity ${sim})`);
  return { webm: P.webm, color: col };
}
// Sample the backdrop colour from a corner of a frame, so the key fits what the model really rendered.
function sampleKey(ffmpeg, f) {
  const r = run(ffmpeg, ["-v", "error", "-ss", "1", "-i", f, "-frames:v", "1", "-vf", "crop=iw*0.08:ih*0.08:iw*0.02:ih*0.02,scale=1:1:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { encoding: "latin1" });
  if (!r.stdout || r.stdout.length < 3) return null;
  const b = Buffer.from(r.stdout, "latin1");
  return "0x" + [b[0], b[1], b[2]].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Where the face is (fractions of the frame), so layouts can keep graphics off it and frame the bubble on it.
export async function faceBox(specPath, src) {
  const P = paths(specPath);
  const tools = resolveTools(readConfig());
  const ffmpeg = requireTool(tools, "ffmpeg"), ffprobe = requireTool(tools, "ffprobe");
  const [w, h] = probe(ffprobe, src, "stream=width,height").split(/\s+/).map(Number);
  const still = path.join(P.p, "face_probe.jpg");
  run(ffmpeg, ["-v", "error", "-y", "-ss", "2", "-i", src, "-frames:v", "1", "-q:v", "3", still]);
  let face = { cx: 0.5, cy: 0.27, h: 0.17 }; // a waist-up 9:16 framing
  const { key } = geminiKey();
  if (key && fs.existsSync(still)) {
    try {
      const body = {
        contents: [{ role: "user", parts: [
          { inline_data: { mime_type: "image/jpeg", data: fs.readFileSync(still).toString("base64") } },
          { text: "Return the bounding box of the person's face (forehead to chin, ear to ear) as JSON {\"box_2d\":[ymin,xmin,ymax,xmax]} normalised to 0-1000." },
        ] }],
        generationConfig: { responseMimeType: "application/json" },
      };
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${VISION}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) });
      const j = await r.json();
      const t = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
      const m = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      const [y0, x0, y1, x1] = (m.box_2d || m.box || []).map(Number);
      if ([y0, x0, y1, x1].every(isFinite) && y1 > y0 && x1 > x0) face = { cx: r2(((x0 + x1) / 2) / 1000 * 1000) / 1000, cy: r2(((y0 + y1) / 2) / 1000 * 1000) / 1000, h: r2(((y1 - y0) / 1000) * 1000) / 1000 };
    } catch (e) { console.log(`  (face box: Gemini did not answer, using the default framing: ${e.message.slice(0, 80)})`); }
  }
  return { w, h, face };
}

export async function finish(specPath) {
  const P = paths(specPath);
  if (!fs.existsSync(P.take)) throw new Error("No take yet: node lib/presenter.mjs run <spec.json> --pay");
  console.log("• lining the take up with the narration clock…");
  const a = align(specPath);
  console.log("• keying out the green…");
  const k = key(specPath);
  const box = await faceBox(specPath, P.aligned);
  const meta = { schema: "explainer-presenter/1", route: "invented", src: "presenter.webm", matte: "alpha", ...box, align: a, keyColor: k.color };
  fs.writeFileSync(P.meta, JSON.stringify(meta, null, 2));
  console.log(`✓ ${P.meta}  face at ${Math.round(box.face.cx * 100)}% / ${Math.round(box.face.cy * 100)}%, ${Math.round(box.face.h * 100)}% of the height`);
  return meta;
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(url.fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const [cmd, specArg] = args;
  const rest = args.slice(2).filter((a) => !a.startsWith("--"));
  const pi = args.indexOf("--photo");
  try {
    if (!specArg) throw new Error("usage: node lib/presenter.mjs face|track|check|run|finish|all <spec.json> [--pay]");
    if (cmd === "face") await makeFace(specArg, rest.filter((a) => a !== args[pi + 1])[0], { photo: pi >= 0 ? args[pi + 1] : null });
    else if (cmd === "track") makeTrack(specArg);
    else if (cmd === "check") await check(specArg);
    else if (cmd === "run" || cmd === "all") {
      if (!args.includes("--pay")) throw new Error("This is the paid step. Run `check` first, show the user the price, then add --pay.");
      // the narration must have passed the voice check (or been accepted by ear) before the paid presenter
      if (!process.argv.includes("--skip-voice-check") && !gate(JSON.parse(fs.readFileSync(specArg, "utf8")), path.dirname(path.resolve(specArg))))
        throw new Error("Stopped before paying: check the narration first (node lib/narrate.mjs <spec>, or node scripts/voicecheck/vc.mjs check). --skip-voice-check only if the user listened and wants it as it is.");
      const P = paths(specArg);
      if (cmd === "all" && !fs.existsSync(P.face)) await makeFace(specArg);
      makeTrack(specArg);
      if (!fs.existsSync(P.prompt)) await check(specArg);
      await runTake(specArg);
      if (cmd === "all") await finish(specArg);
    } else if (cmd === "finish") await finish(specArg);
    else throw new Error(`unknown command "${cmd}"`);
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
}
