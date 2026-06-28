# References — exact commands & snippets

`<skillDir>` = `~/.claude/skills/explainer-video`. `<ffmpeg>`/`<heygen>` = the paths the doctor cached in
`config.json` (`tools.ffmpeg`, `tools.heygen`). The helper scripts read those automatically — you only
need raw ffmpeg/heygen for the QA montage and fallbacks below.

## Narration timeline
`node lib/narrate.mjs <spec.json>` does TTS-per-beat → ffprobe measure → stitch (lead 0.6s, gaps 0.8s,
tail 2.4s) and writes `audio/narration.json`:
```json
{ "totalDuration": 92.4, "beats": [ { "id":"b1", "start":0.6, "duration":11.2, "sceneStart":0.4 }, … ] }
```
Use each beat's `sceneStart` for the matching scene's `data-start` and the `Sn` const in the bg timeline.

## HeyGen presenter (webm = native alpha; best key)
```
node lib/heygen.mjs run <spec.json>        # upload narration → create → poll → download presenter.webm
# or step-by-step:
node lib/heygen.mjs upload-image <photo>   # own-photo presenter → asset_id (cache in config.json + spec)
node lib/heygen.mjs create  <spec.json>    # → { video_id }
node lib/heygen.mjs status  <video_id>     # waiting → processing → completed (~5–8 min for webm/alpha)
node lib/heygen.mjs download <video_id> <out.webm>
```
Stock avatars: `heygen avatar list` / `heygen avatar looks list` → set `presenter.mode:"avatar"`,
`presenter.avatarId`. Payload shapes (built by `heygen.mjs`):
```jsonc
// own photo:  { "type":"image",  "image":{"type":"asset_id","asset_id":"…"}, "audio_asset_id":"…",
//              "output_format":"webm", "aspect_ratio":"16:9", "resolution":"1080p", "fit":"contain",
//              "expressiveness":"medium", "motion_prompt":"subtle natural gestures…" }
// stock:      { "type":"avatar", "avatar_id":"…", "audio_asset_id":"…", "output_format":"webm", … }
```

## HyperFrames background
```
node lib/localize-fonts.mjs <project>/bg "<fontCssUrl>"   # inline fonts (Google links fail in the renderer)
npx --yes hyperframes lint                                # expect 0/0  (Node ≥ 22)
npx --yes hyperframes render --quality high --fps 30 --output <project>/bg/out.mp4
```

## Composite (handled by lib/composite.mjs)
It transcodes webm→ProRes4444 (VP9 alpha is dropped by `overlay` in a filtergraph) then one pass:
- **A:** `[bg][presenter]overlay=0:0` + logo bottom-right + narration(1.0) mixed with music(0.22, faded).
- **B:** `[presenter]crop=600:1080:60:0` over the screen-capture bg + narration(1.0) + music(0.18).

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
