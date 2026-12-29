# References: exact commands and snippets

`SK` = `~/.claude/skills/explainer-video`. Tool paths the doctor found are cached in `config.json`.
Every path in a `spec.json` is relative to that spec's folder.

## Narration timeline (`lib/narrate.mjs`)
Per scene: Eleven v4 with timestamps (through the ai-voice-audio skill when installed, otherwise the REST
API), then joined with lead 0.5 s, gaps 0.6 s, tail 1.6 s (override with `lead`, `gap`, `tail` in spec).
`audio/narration.json`:
```json
{ "schema": "explainer-narration/2", "totalDuration": 21.48, "language": "he",
  "beats": [ { "id": "s1", "start": 0.5, "duration": 6.19, "end": 6.69, "sceneStart": 0,
               "words": [ { "text": "סוכן", "start": 1.62, "end": 1.98 } ] } ] }
```
Word times are on the film clock. Unchanged lines are re-used (`audio/lines/<id>.sig.json`).

## HeyGen presenter (`lib/heygen.mjs`)
```
node $SK/lib/heygen.mjs avatars                 # your own looks: id, name, engines
node $SK/lib/heygen.mjs check <spec>            # payload + price, sends nothing
node $SK/lib/heygen.mjs run <spec> --pay        # upload narration → create → wait → presenter.webm
node $SK/lib/heygen.mjs resume <spec> <video_id>
```
Payload (POST /v3/videos, the CLI sends the same body with `heygen video create -d`):
```jsonc
{ "type": "avatar", "avatar_id": "<member's look id>", "engine": { "type": "heygen-avatar-6" },
  "audio_asset_id": "<uploaded narration>", "output_format": "webm", "aspect_ratio": "16:9", "resolution": "1080p" }
// photo mode: { "type": "image", "image": { "type": "asset_id", "asset_id": "…" }, "output_format": "mp4", … }
```
WebM = transparent cut-out (needs an avatar trained with matting). If refused, set `"heygen": {"outputFormat": "mp4"}`;
the presenter is then shown in a framed box. Engines are tried newest first: heygen-avatar-6, avatar_v, avatar_iv
(pin one with `"heygen": {"engine": "..."}`).

## HyperFrames background
```
node $SK/lib/build.mjs <spec> [--look clean|night|classroom|bold] [--draft]   # writes bg/index.html, local fonts + gsap
npx --yes hyperframes lint <project>/bg          # 0 errors expected (structure warnings are fine)
npx --yes hyperframes snapshot <project>/bg --at 2,6,10 --no-end -o <project>/snap
npx --yes hyperframes render <project>/bg --quality looks --fps 30 --output <project>/bg/out.mp4
node $SK/lib/previews.mjs he|en [outDir] [--brand]   # one still per look + a 2×2 sheet
```
Google Fonts links fail inside the renderer, so `build.mjs` downloads the woff2 files (Hebrew subsets included).
Brand order: `<project>/brand.json` → brand-kit active brand → `<skill>/brand.json` → the look's own colours.

## Composite (`lib/composite.mjs`)
- No presenter: background + narration (+ music looped and faded at `musicVolume`, default 0.2).
- WebM presenter: transcoded to ProRes 4444 first (ffmpeg's overlay drops VP9 alpha), placed on the left.
- MP4 / photo presenter: a framed box on the left.

## QA montage (6 frames)
```
for t in 6 20 34 50 67 84; do <ffmpeg> -y -ss $t -i <project>/final.mp4 -frames:v 1 -vf scale=760:428 f_$t.png; done
# then hstack/vstack the frames (avoid tile/xstack — they flake on odd inputs).
```

## Fallback: mp4 + color key (only if a stock avatar can't do webm/matting)
Set `heygen.outputFormat:"mp4"` and add a solid `background`. HeyGen may render a requested `#FF00FF` as
`#E900F5` — sample the real pixel before keying: `colorkey=0xE900F5:0.30:0.10` + erode/feather to kill
fringe. webm/ProRes is cleaner — prefer it.

## Format B — capture, cursor, highlight, scrolling clip

### Playwright MCP capture
`browser_resize` 1920×1080 → `browser_navigate <url>` → `browser_take_screenshot {filename, fullPage?}`.
Element shot: `browser_take_screenshot {target:<ref>}` (re-snapshot to refresh stale refs). For inner-
scroll docs, scroll to each rendered section and `vstack` the crops. **Only return the user's own
captures to the user — never upload them to an external service.**

### Pixel→canvas mapping (contain image in the 1208×680 frame at left:656 top:138)
```
node lib/capture.mjs <imgW> <imgH> <pixelX> <pixelY>   →   { cx, cy, scale, letterboxTop }
```
Forgetting the letterbox misplaces the cursor/highlight — always use this.

### Simulated cursor + ripple (in the bg, wired in template/bg-format-b)
```js
gsap.set("#rip",{xPercent:-50,yPercent:-50,opacity:0,scale:.2});
const moveTo=(x,y,t,d)=>tl.to("#cur",{x,y,duration:d||1,ease:"power2.inOut"},t);
const clickAt=(x,y,t)=>{tl.set("#rip",{x:x+6,y:y+4,opacity:1,scale:.2},t);tl.to("#rip",{scale:1.7,opacity:0,duration:.55,ease:"power2.out"},t);};
// fire clickAt ~0.5s BEFORE the screen cross-fade so the click appears to cause the change.
```

### Highlight box
```js
tl.to("#hibox",{opacity:1,duration:.4},T0);
tl.to("#hibox",{scale:1.1,duration:.6,yoyo:true,repeat:6,ease:"sine.inOut",transformOrigin:"50% 50%"},T0+.5);
tl.to("#hibox",{opacity:0,duration:.3},Tclick);
```

### Scrolling clip (tall capture scrolls inside the frame)
```js
// add class "sc" to the <img>; displayedH = imgH * (1208 / imgW); frame has overflow:hidden
gsap.set("#f4",{y:0}); tl.to("#f4",{y:-(displayedH-680),duration:<beat>,ease:"none"},<beatStart+0.3>);
```

## Analyzing a finished video
Use the **`ai-video-analyzer`** skill (local Gemini — frames, transcription, scene breakdown). A local
ffmpeg frame montage is fine for quick self-QA. Don't upload the user's brand video to an external service.
