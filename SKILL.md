---
name: explainer-video
description: Turn any topic into a short, studio-quality presenter video - an explainer ("what is X"), an e-learning lesson (chapters, summary, quiz, progress bar) or an onboarding video (step by step), in Hebrew (full right-to-left, Hebrew type system) or English. A presenter talks in every video by default - an invented AI presenter lip-synced with Happy Wan (no HeyGen needed) or the member's own HeyGen avatar (Avatar 6) - and moves between real layouts (full frame, side with graphics building beside, round bubble, off for a full-graphics beat) while titles, steps and highlights land on the spoken word. Four designed looks (Broadcast Set, Workbook, Swiss Poster, Blueprint) in the member's brand, Eleven v4 narration, a music bed ducked under the voice, mastered to -15 LUFS, rendered with HyperFrames, checked with a frame sheet, lip-sync and loudness check and a Gemini pass. Use when the user wants an explainer, a lesson or course video, an onboarding or how-to video, a training clip, "a video that explains X", a talking presenter or avatar explaining something, or a short excerpt of such a video in another look. Format B makes a screen walkthrough of a real tool.
allowed-tools: Read, Write, Edit, Bash, Glob
---

# explainer-video

Idea → script → narration with word timings → presenter → designed scenes in a chosen look → mixed, mastered 16:9 MP4.

`SK` = `~/.claude/skills/explainer-video` (Windows: `$HOME/.claude/skills/explainer-video`).
All scripts are Node, no npm installs. Paths in a `spec.json` are relative to the spec's own folder.

## 0. Doctor (first time on a machine)

```bash
node $SK/setup.mjs
```
Checks Node 22, ffmpeg, HyperFrames (runs through npx), ElevenLabs (official CLI or key), the presenter routes
(Gemini key + fal for the invented presenter, HeyGen for the member's avatar) and brand-kit. Relay its
"Next step" lines word for word. Keys: `ELEVENLABS_API_KEY` (old `ELEVEN_API_KEY` works), `GEMINI_API_KEY`,
`FAL_KEY`, `HEYGEN_API_KEY`. The CLIs (`elevenlabs auth login`, `genmedia setup`, `heygen auth login`) come first.

## 1. Ask (short, in one message), then confirm

1. **Kind**: explainer (what is X / why), **lesson** (chapters + summary + quiz) or **onboarding** (steps).
2. **Topic and audience**, and the one thing the viewer should walk away with.
3. **Language**: Hebrew or English (or another). Hebrew = RTL layout and the Hebrew type system automatically.
4. **Length**: 15-30 s (3-5 scenes), 45-60 s (5-7), 90-120 s (8-12). About 2.3 spoken words a second.
   The invented presenter is one take of up to 45 s; longer videos use HeyGen or several takes (ask first).
5. **Look**: show `$SK/looks/looks-he.jpg` or `looks-en.jpg` (four looks, 2×2) and describe them:

| id | Look | The idea | Best for |
|---|---|---|---|
| `studio` | Broadcast Set | a calm TV set; lower-third bars, the set trucks between scenes | explainers, product, company (default) |
| `workbook` | Workbook | an exercise book; highlighter on the spoken word, red pen ticks | lessons, courses, quizzes |
| `poster` | Swiss Poster | pasted posters; colour blocks, huge type, hard wipes | social explainers, launches, excerpts |
| `blueprint` | Blueprint | a technical drawing being drafted; lines draw themselves | AI and tech, developer onboarding |

   Specs (type, colour, motion, brand slot) in `references/looks/<id>.md`. Old names still work
   (clean, classroom, bold, night). In the member's own colours: `node $SK/lib/previews.mjs he <project>/looks --brand`.
6. **Brand**: brand-kit is used automatically if installed. If not, ask for 2-3 colours (hex), a logo and fonts,
   and save `<project>/brand.json` in the shape of `$SK/examples/brand.example.json`. None: the look's own colours.
7. **Presenter** (default: yes):
   - **invented** (route B, no HeyGen): an AI-made person who does not exist, described in a few words, or the
     member's own photo. About $0.10 a second (list price, 720p) + $0.05 for the picture.
   - **avatar** (route A): the member's own HeyGen avatar or a photo animated by HeyGen. About $0.10 a second.
   - **none**: fully animated, no presenter.
8. **Voice**: a premade ElevenLabs voice (Sarah, George, Roger, Laura, Charlie) or their own clone id.
9. **Music**: yes by default (a bed composed for the look, ducked under the voice), or their own file, or none.

## 2. Write the script and spec.json

Start from `$SK/examples/sample-he/spec.json` or `sample-lesson-en/spec.json`. One scene = one narration line
(`say`) + what is on screen. Show the user the lines and get a yes before any audio is made.
- Lead with what the viewer gets. One idea per scene. Say what each thing *is* in plain words.
- Screen text is shorter than the voice: a headline and up to 4 short items. Never paste the narration on screen.
- `**word**` in a title = the highlight, which fires when the narrator says that word.
- Each item can have a `cue`: a word from that scene's `say`. The item appears when it is said.
- Hebrew: never start a title with a dot or a Latin word followed by punctuation; numbers stay as digits.

Scene types (`type`): `title` (kicker, title, sub) · `points` (kicker, title, items[{text,cue}]) · `steps`
(title, items[{text,cue}], runs in reading direction) · `big` (kicker, title = one word or number, sub) ·
`chapter` (title, number?) · `summary` (title, items[]) · `quiz` (title, options[{text,correct}], revealCue) ·
`end` (title, sub, logo).

`mode`: `explainer`, `lesson` (adds a progress bar) or `onboarding`. `presenter`: `{"mode": "invented"}`,
`{"mode": "avatar", "avatarId": "..."}`, `{"mode": "photo", "photo": "me.jpg"}` or `{"mode": "none"}`.
Layouts are automatic (first scene full frame, points beside the presenter, steps with the presenter in a bubble,
a big fact with the presenter off, full frame again for the close); override per scene with `"frame"`:
`full`, `side`, `bubble` or `off`. Details: `references/presenter.md`.

## 3. Make it

```bash
node $SK/lib/narrate.mjs <spec>                       # Eleven v4 per line + word timings (~$0.05 for 30 s)
node $SK/lib/build.mjs <spec> --draft                 # free: the design with a placeholder presenter
npx --yes hyperframes snapshot <project>/bg --at 2,8,14 --no-end -o <project>/snap   # look at it
```
**Voice check before the presenter.** `narrate.mjs` voices the text with your saved spellings applied, gives the narration the free polish, then listens back to every line. It is the same check in every Sparta skill that speaks (`scripts/voicecheck/`, details in `VOICE-CHECK.md` there; it runs the `ai-voice-audio` copy when that one is newer). It listens back (ElevenLabs Scribe v3, or Gemini with only `GEMINI_API_KEY`), shows a table `line | wrote | heard | problem | fix`, retakes only the failing lines (2 rounds at most), and saves the spelling that fixed a word to `~/.voice-check/pronunciation.json`, so it comes out right next time. Rows marked (listen) pass but need one listen (two readings, stress). Add a spelling by hand with `vc.mjs say "word=spelling"`; keep a flagged take the user listened to with `vc.mjs accept --audio <file>`. Not Hebrew: `--lang en` still catches wrong, missing and extra words. Cost: under $0.01 for a 45 s film. On a failure it stops (exit 2): fix a misread word with `node $SK/scripts/voicecheck/vc.mjs say "word=spelling"` and run `narrate.mjs` again (only changed lines are re-voiced), or `narrate.mjs <spec> --redo s3` for a one-off slip. `presenter.mjs run` and `heygen.mjs run` refuse to pay for narration that did not pass (`--skip-voice-check` only if the user listened and keeps it).
Then the presenter. **Price first, pay only after a clear yes.**

Route B (invented):
```bash
node $SK/lib/presenter.mjs face  <spec> ["a man in his 40s, navy shirt"]    # or --photo me.jpg (~$0.05)
node $SK/lib/presenter.mjs check <spec>                # prompt + price, sends nothing: SHOW THE PRICE
node $SK/lib/presenter.mjs run   <spec> --pay          # Happy Wan, 10-20 min: run in the background
node $SK/lib/presenter.mjs finish <spec>               # align to the narration, key, find the face
```
Look at `presenter/face.png` before paying: a person who looks real, waist-up, on flat green, no green clothes.
If `run` stops, run it again: it resumes the same paid job from `presenter/take.request.json`.

Route A (HeyGen): `node $SK/lib/heygen.mjs avatars`, put the member's own look id in spec, `heygen.mjs check <spec>`
(price), then `heygen.mjs run <spec> --pay`. Use only the member's own avatar or their own photo.

Then music and the film:
```bash
node $SK/lib/music.mjs <spec>                          # ~$0.10-0.20, instrumental, to length
node $SK/lib/make.mjs <spec> --skip-narration [--gemini]   # page → render → mix + master → checks
```
`make.mjs` alone also runs narration. Lines whose words, voice or model did not change are re-used for free,
but any narration change after the presenter is filmed means a new paid presenter take.

**Excerpt or another look, no new costs**: `node $SK/lib/make.mjs <spec> --skip-narration --look poster --from 13.3 --to 23 --out excerpt-poster`.
Start an excerpt on a scene start (see `audio/narration.json` → `beats[].sceneStart`).

## 4. Check before showing the user

`make.mjs` ends with `lib/qa.mjs`: `qa/<name>.sheet.jpg` (two labelled frames per scene), loudness, lip sync per line,
and with `--gemini` one Gemini Helium pass. Open the sheet and look:
- Hebrew: text right-aligned, steps run right to left, the question mark ends on the left, no flipped words.
- Nothing over the face, no word cut off, no empty frame, items appear when their word is said.
- Loudness -14 to -16 LUFS. Lip sync within about 200 ms on every line (a rough measure: watch one line with sound).
- Gemini's notes are leads, not facts: check each on the frames.
Fix a scene: edit `spec.json` and run `make.mjs --skip-narration` again. Finer changes: edit `bg/index.html`
(GSAP timeline at the bottom) and re-render. Tell the user honestly what nobody has listened to yet.

## 5. Format B: screen walkthrough of a real tool

Background = real, uncropped screen captures instead of drawn scenes. Capture with the Playwright MCP
(1920×1080), build from `$SK/template/bg-format-b/index.html` (cross-fade a capture per line, one caption
per line, simulated cursor and highlight box), render with HyperFrames. Copy every image into `bg/assets/`
before rendering. Never upload the member's private captures anywhere. Details: `references.md`.

## Costs (December 2026)

| Step | Price |
|---|---|
| Narration, Eleven v4 | about $0.08 per 1,000 characters (a 30 s script ≈ $0.03-0.05) |
| Music bed, music_v2_5 | about $0.10-0.20 per film (paid ElevenLabs plan) |
| Invented presenter picture, Nano Banana 3 2K | about $0.05 |
| Invented presenter lip-sync, Happy Wan 720p | $0.10 a second list (a 34 s take = $3.40; some fal accounts pay less) |
| HeyGen Avatar 6 presenter | about $0.10 a second |
| Gemini face box + QA pass | about $0.01 |
| HyperFrames render, mix, checks | free (local) |

## Files

`setup.mjs` doctor · `lib/make.mjs` whole film · `lib/narrate.mjs` Eleven v4 + word timings ·
`lib/presenter.mjs` route B · `lib/heygen.mjs` route A · `lib/music.mjs` music bed · `lib/build.mjs` the page ·
`lib/look-css.mjs` + `lib/looks.mjs` the four looks · `lib/composite.mjs` mix + master · `lib/qa.mjs` checks ·
`lib/previews.mjs` look previews · `lib/brand*.mjs` brand · `references/` look specs, presenter routes ·
`references.md` exact commands · `examples/` sample specs · `looks/` preview stills · `template/` assets, Format B.

Part of Sparta by Guyaga (https://guyaga.club). If you copy or adapt this skill, keep this credit.
