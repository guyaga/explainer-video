---
name: explainer-video
description: Turn any topic into a short branded video - an explainer ("what is X"), an e-learning lesson (chapters, summary, quiz card, progress bar) or an onboarding video (step by step). Hebrew (full right-to-left, Hebrew fonts) or English. Narration with ElevenLabs Eleven v4 and word timestamps, so every title and step lands on the spoken word; four design looks to choose from (Clean Studio, Night Lab, Classroom, Bold Poster) in the member's brand colours; optional presenter with the member's own HeyGen avatar (Avatar 6); rendered with HyperFrames. Use when the user wants an explainer, a lesson or course video, an onboarding or how-to video, a training clip, or "a video that explains X", with or without a presenter. Format B makes a screen walkthrough of a real tool.
allowed-tools: Read, Write, Edit, Bash, Glob
---

# explainer-video

Idea → script → narration with word timings → animated scenes in a chosen look → final 16:9 MP4.
A presenter (the member's own HeyGen avatar) is optional; without one the video is fully animated.

`SK` = `~/.claude/skills/explainer-video` (Windows: `$HOME/.claude/skills/explainer-video`).
All scripts are Node, no npm installs. Paths in a `spec.json` are relative to the spec's own folder.

## 0. Doctor (first time on a machine)

```bash
node $SK/setup.mjs
```
Checks Node 22, ffmpeg, HyperFrames (runs through npx), narration (the `ai-voice-audio` skill, or an
ElevenLabs key), the optional HeyGen presenter and brand-kit. Relay its "Next step" lines word for word.
Narration needs ElevenLabs (the ai-voice-audio skill with its CLI sign-in, or `ELEVENLABS_API_KEY`;
the old `ELEVEN_API_KEY` works). HeyGen is only needed for a presenter.

## 1. Ask (short, in one message), then confirm

1. **Kind**: explainer (what is X / why), **lesson** (chapters + summary + quiz) or **onboarding** (steps).
2. **Topic and audience**, and the one thing the viewer should walk away with.
3. **Language**: Hebrew or English (or another). Hebrew = RTL layout and Hebrew fonts automatically.
4. **Length**: 15-30 s (3-4 scenes), 45-60 s (5-7), 90-120 s (8-12). About 2.3 spoken words a second.
5. **Look**: show `$SK/looks/looks-he.jpg` or `looks-en.jpg` (the four looks side by side) and describe them:

| id | Look | Feel | Best for | Hebrew / English fonts |
|---|---|---|---|---|
| `clean` | Clean Studio | light, editorial, big bold type, thin rules | explainers, product, company | Heebo / Inter |
| `night` | Night Lab | dark tech, fine grid, mono labels | AI and tech, developer onboarding | Rubik / Space Grotesk |
| `classroom` | Classroom | warm paper, rounded cards, marker highlight | lessons, courses, quizzes | Assistant / Nunito |
| `bold` | Bold Poster | colour blocks, huge type, hard cuts | social explainers, launches | Rubik / Archivo |

   To show the looks in the member's own colours: `node $SK/lib/previews.mjs he <project>/looks --brand`.
6. **Brand**: if brand-kit is installed it is used automatically (colours, fonts, logo). If not, ask for
   2-3 colours (hex), a logo file and fonts if they care, and save `<project>/brand.json` in the shape of
   `$SK/examples/brand.example.json`. No brand at all: the look's own colours are used.
7. **Presenter**: none (default) or their own HeyGen avatar. See section 5.
8. **Voice**: a premade ElevenLabs voice (Sarah, George, Roger, Laura, Charlie) or their own clone id.

## 2. Write the script and spec.json

Make `<project>/spec.json` (start from `$SK/examples/sample-he/spec.json` or `sample-lesson-en/spec.json`).
One scene = one narration line (`say`) + what is on screen. Show the user the lines and get a yes before
any audio is made. Rules for the words:
- Lead with what the viewer gets. One idea per scene. Say what each thing *is* in plain words.
- Screen text is shorter than the voice: a headline and up to 4 short items. Never paste the narration on screen.
- `**word**` in screen text = accent colour (marker highlight in Classroom).
- Optional audio tags at the start of a line: `[warm]`, `[excited]`, `[curious]`.
- Each item can have a `cue`: a word from that scene's `say`. The item appears when the narrator says it.
  Pick a distinctive word; Hebrew matching ignores nikud and punctuation, and matches inside words.

Scene types (`type`):

| type | Fields | Use |
|---|---|---|
| `title` | `kicker`, `title`, `sub` | opening, hook |
| `points` | `kicker`, `title`, `items[{text,cue}]` | 2-4 ideas, numbered |
| `steps` | `title`, `items[{text,cue}]` | a process; flows in reading direction (right to left in Hebrew) |
| `big` | `kicker`, `title` (a number or word), `sub` | one striking fact |
| `chapter` | `title`, `number?` | lesson chapter card ("Chapter 1 of 3") |
| `summary` | `title`, `items[]` | lesson recap with check marks |
| `quiz` | `title` (question), `options[{text,correct}]`, `revealCue` | quiz card; the right answer lights up on `revealCue` |
| `end` | `title`, `sub` | closing line + logo |

`mode`: `explainer`, `lesson` (adds a progress bar along the bottom) or `onboarding`.
Typical shapes: explainer = title, points/steps/big…, end. Lesson = title, chapter, points, chapter, points,
summary, quiz, end. Onboarding = title, steps (one scene per stage), summary, end.

## 3. Make it

```bash
node $SK/lib/make.mjs <project>/spec.json            # narration → background → render → composite → check.jpg
```
Or step by step: `lib/narrate.mjs` (per-line Eleven v4 with timestamps → `audio/narration.mp3` +
`audio/narration.json` with every word's time), `lib/build.mjs [--look id] [--draft]` (writes
`bg/index.html`), `npx --yes hyperframes render <project>/bg --output <project>/bg/out.mp4`,
`lib/composite.mjs`. A music bed: make one with the ai-voice-audio skill
(`el.mjs music --instrumental --seconds N`), set `"musicPath"`; it loops and fades under the voice.

Free preview before spending on narration: `node $SK/lib/build.mjs <spec> --draft` then
`npx --yes hyperframes snapshot <project>/bg --at 2,6,10`. Timing is estimated in draft mode.

## 4. Check before showing the user

Open `<project>/check.jpg` (6 frames) and look:
- Hebrew: text right-aligned, steps run right to left, arrows point left, the question mark ends on the left.
- No word cut off, nothing overlapping, no empty frame, items appear when their word is said.
Fix a scene: edit `spec.json` and run `make.mjs` again. Only lines whose words, voice or model changed are
narrated again (and paid for); unchanged lines are re-used.
For finer changes, edit `bg/index.html` by hand (GSAP timeline at the bottom) and re-render.

## 5. Presenter: the member's own HeyGen avatar (optional, paid)

The avatar speaks the same narration track, so voice and lips match the film.
1. Connect: `heygen auth login` (HeyGen CLI, recommended) or `HEYGEN_API_KEY`.
2. Find their avatar: `node $SK/lib/heygen.mjs avatars` lists the looks they own. Use only the member's own
   avatar. Put it in spec: `"presenter": { "mode": "avatar", "avatarId": "<their look id>" }`.
   No avatar yet: they create one in HeyGen first, or use `{ "mode": "photo", "photo": "me.jpg" }`.
3. Make the narration and background first (scenes leave the left side free for the presenter).
4. `node $SK/lib/heygen.mjs check <spec>` prints the payload and the price (Avatar 6 at 1080p is about
   $0.10 a second, so a 60 s video is about $6). Show it. Only after a clear yes:
   `node $SK/lib/heygen.mjs run <spec> --pay` (5-10 minutes; run it in the background).
   If it stops, `resume <spec> <video_id>` continues the same paid job; never submit twice.
5. Then `make.mjs` again composites the presenter (transparent WebM cut-out on the left).
If HeyGen refuses Avatar 6 for the account, the script tries the next engine (`avatar_v`, then `avatar_iv`)
and says which one it used. Any narration change after this means a new paid presenter render.

## 6. Format B: screen walkthrough of a real tool

Background = real, uncropped screen captures instead of drawn scenes. Capture with the Playwright MCP
(1920×1080), build from `$SK/template/bg-format-b/index.html` (cross-fade a capture per line, one caption
per line, simulated cursor and highlight box), render with HyperFrames, then `lib/composite.mjs` with
`"presenterPath"` if there is a presenter. Copy every image into `bg/assets/` before rendering (a missing
image renders blank). Never upload the member's private captures anywhere. Details: `references.md`.

## Costs

Narration (Eleven v4) about $0.08 per 1,000 characters: a 60 s script is about $0.07. Music bed about
$0.15 a minute (paid ElevenLabs plan). HyperFrames renders locally, free. HeyGen presenter about
$0.10 a second, optional.

## Files

`setup.mjs` doctor · `lib/make.mjs` whole pipeline · `lib/narrate.mjs` Eleven v4 per line + word timings ·
`lib/build.mjs` scenes → HyperFrames page · `lib/looks.mjs` the four looks · `lib/previews.mjs` look previews ·
`lib/heygen.mjs` presenter · `lib/composite.mjs` final mix · `lib/brand*.mjs` brand-kit / brand.json ·
`examples/` sample specs · `looks/` preview frames · `template/` hand-built and Format B templates ·
`references.md` exact commands.
