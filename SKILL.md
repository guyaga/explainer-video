---
name: explainer-video
description: Make a branded ~60–120s explainer video with the user's OWN AI presenter — powered by the HeyGen API (presenter), the Audio skill / ElevenLabs (narration + music), and HyperFrames (animated background), composited with ffmpeg. Brand-neutral and cross-platform. Interviews the user about design (their brand), content (the script), language, and length, then runs the pipeline. Two formats — (A) animated explainer for "what is X"; (B) screencast / tool walkthrough using real Playwright screen captures. Use when the user wants an explainer, a narrated branded reel, an episode, or a how-to walkthrough of a tool.
allowed-tools: Read, Write, Edit, Bash, Glob
---

# explainer-video

Turn an idea into a branded **~60–120s, 16:9 explainer**: the user's own AI presenter, on-brand
animated graphics (or a real product screencast), AI narration, a music bed, and their logo.

**Powered by:** the **HeyGen API** (presenter — [heygen-cli](https://github.com/heygen-com/heygen-cli)) ·
the **Audio skill / ElevenLabs** (narration + optional music) ·
**HyperFrames** (animated background — [hyperframes](https://github.com/heygen-com/hyperframes)) · **ffmpeg** (composite).

This is the brand-neutral, self-setup version of Guy's internal pipeline — it adapts to **the user's**
brand, language, and presenter.

> **Paid step warning:** HeyGen costs ~$0.05/sec (a 90s video ≈ $4.50). NEVER run a HeyGen render
> without showing the user the script + estimated cost and getting an explicit "go".

## 0. Preflight (once)

Run the doctor and fix anything red before starting:

```bash
node "<skillDir>/setup.mjs"
```

`<skillDir>` = `~/.claude/skills/explainer-video` (mac/Linux) or
`%USERPROFILE%\.claude\skills\explainer-video` (Windows). It checks Node ≥22, the HeyGen CLI + auth,
ffmpeg/ffprobe, `ELEVEN_API_KEY`, and reports brand-kit / Playwright status. It caches resolved tool
paths into `config.json` so the pipeline scripts find them.

## 1. Interview — the four decisions (do this conversationally, then confirm)

1. **Design (brand).** Run `node lib/brand.mjs <project>/brand.tokens.json <language>`. It resolves the
   brand via **brand-kit → local cache → a one-time inline interview** and writes the color/font/logo
   tokens + a `fontCssUrl`. If it asks for a brand, relay the questions. The brand re-skins the
   template; **layout and proportions stay**.
2. **Content.** What's the topic/message? Draft a **6-beat script** (hook → 4 ideas → payoff+end card),
   ~90–120s, accessible, leads with the result. Show it for approval. (4 beats for ~60s, 6 for ~120s.)
3. **Language.** Sets the ElevenLabs `language_code`, voice, and text direction (RTL for Hebrew/Arabic,
   LTR otherwise — `brand.tokens.json` already encodes `dir`/`text_align`).
4. **Length.** Target seconds → number of beats + pacing.

Then pick the **format** (A animated / B screencast) and the **presenter**:
- **Own photo** → upload once: `node lib/heygen.mjs upload-image <photo>` → save the `asset_id` to
  `config.json` (`heygen.photoAvatarAssetId`) and the project `spec.json` (`presenter.assetId`). Reuse
  it forever. Optionally make a clean cutout first with the `gpt2-image` / `nano-banano-pro` skill.
- **HeyGen stock avatar** → `heygen avatar list` (or `looks list`), let the user choose, set
  `presenter.mode:"avatar"` + `presenter.avatarId`.

Write everything into `projects/<name>/spec.json` (see `examples/spec.example.json`).

## 2. Pipeline

All commands run from the skill dir; paths in `spec.json` are relative to where you run them (use a
`projects/<name>/` folder).

**Narration** (per-beat — eleven_v3 rushes long text if given the whole script at once):
```bash
node lib/narrate.mjs projects/<name>/spec.json
```
Writes `audio/narration.mp3` + `audio/narration.json` (measured beat **sceneStarts** — these drive the
background timeline). Copy `totalDuration` into `spec.json`.

**Background (Format A):** copy `template/composition.html` → `projects/<name>/bg/index.html`,
substitute the `{{TOKENS}}` from `brand.tokens.json`, write the 6 scenes' content, and set each scene's
`data-start` + the `Sn` consts to the `sceneStart`s from `narration.json`. Then:
```bash
node lib/localize-fonts.mjs projects/<name>/bg "<fontCssUrl from brand.tokens.json>"
npx --yes hyperframes lint                       # expect 0 errors / 0 warnings  (needs Node ≥22)
npx --yes hyperframes render --quality high --fps 30 --output projects/<name>/bg/out.mp4
```
(`template/bg-format-a/index.html` is a concrete, render-ready reference.)

**Presenter (HeyGen — PAID, get approval first):**
```bash
node lib/heygen.mjs run projects/<name>/spec.json      # upload audio → create → poll → download webm
```
Run it with `run_in_background` (renders take ~5–8 min). Or step manually: `create` → `status` →
`download`. `output_format:"webm"` gives a native alpha matte (best key).

**Composite:**
```bash
node lib/composite.mjs projects/<name>/spec.json       # transcodes webm→ProRes4444, overlays, mixes audio
```
Produces `projects/<name>/final.mp4`. Music: generate a bed with the **Audio skill** (ElevenLabs music)
or let the user supply one; set `spec.musicPath` (omit for none). Logo from `brand.tokens.json` →
`spec.logoPath` (omit for a text-only end card).

**Deliver** the final mp4 and a quick QA montage (6 frames):
```bash
for t in 6 20 34 50 67 84; do "<ffmpeg>" -y -ss $t -i projects/<name>/final.mp4 -frames:v 1 -vf scale=760:428 projects/<name>/qa_$t.png; done
```

## 3. Format B — screencast / tool walkthrough

Same narration → HeyGen → composite pipeline, but the background is **real, uncropped screen captures**
instead of HyperFrames graphics. Set `spec.format:"B"`.

- Capture with the **Playwright MCP**: `browser_resize` 1920×1080 → `browser_navigate` →
  `browser_take_screenshot {filename, fullPage?}`. Public pages only unless the user logs into the
  Playwright browser. **Never upload the user's own captures to an external service** — they are theirs.
- Build the bg from `template/bg-format-b/index.html`: drop captures into `bg/assets/`, cross-fade them
  at each `sceneStart`, one red-accent caption per beat. **Copy every referenced image into `bg/assets/`
  before rendering** (a missing image renders a blank frame; lint still passes).
- Simulated cursor / highlight box / scrolling clip snippets are wired in the template. Map screenshot
  pixels to canvas coords (accounting for the letterbox) with:
  `node lib/capture.mjs <imgW> <imgH> <pixelX> <pixelY>`.
- The presenter is composited as a left figure (`crop=600:1080:60:0`) automatically by `composite.mjs`.

## Gotchas (each cost a real debugging cycle)

- **Get approval before any HeyGen render.** It's the only metered cost and any wording change forces a
  full re-render (lip-sync) → re-stitch → re-time bg → re-composite. Lock the script first.
- **Non-Latin text MUST use the brand's display/body font** (e.g. Rubik for Hebrew). Mono fonts are
  Latin-only → ugly fallback. Keep mono for Latin labels/numbers.
- **RTL flexbox:** in an RTL column, `align-items:flex-start` = the RIGHT edge (don't "fix" it). Rows
  use `flex-direction:row` so the first child sits on the right; flow arrows point left `‹`.
- **VP9 alpha** is dropped by ffmpeg's `overlay` inside a filtergraph → presenter vanishes.
  `composite.mjs` transcodes webm→ProRes4444 first to avoid this — don't bypass it.
- **webm needs a matting-capable avatar.** Most photo-avatars and many stock avatars support it; if a
  stock avatar rejects `webm`, fall back to `mp4` + a solid `background` color and key it out (sample
  the real rendered pixel first — HeyGen may shift a requested `#FF00FF` to `#E900F5`).
- **Payload must be BOM-free** (Go's JSON parser rejects a BOM) — `heygen.mjs` writes it correctly.
- **Pronunciation:** eleven_v3 garbles some words — prefer plain wording; regenerate just that beat.
- **Node 22 for HyperFrames.** If the system Node is older, `setup.mjs` flags it; set `tools.node22` in
  `config.json` or prepend a Node 22 to PATH for the `npx hyperframes` calls.

## Files
- `setup.mjs` — cross-platform doctor.
- `lib/brand.mjs` — resolve brand → tokens + fontCssUrl. `lib/narrate.mjs` — per-beat TTS + stitch.
  `lib/heygen.mjs` — presenter (image or avatar). `lib/composite.mjs` — final mp4 (A or B).
  `lib/localize-fonts.mjs` — inline fonts. `lib/capture.mjs` — Format B pixel→canvas mapping.
- `template/composition.html` — token-driven component library. `template/bg-format-a|b/` — starters.
- `examples/spec.example.json` — the master project spec. `references.md` — exact ffmpeg/HeyGen commands.
