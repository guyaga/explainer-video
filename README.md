# explainer-video

A Claude Code skill that turns any topic into a short, studio-quality **explainer**, **e-learning lesson** or **onboarding video**, in **Hebrew** (full right-to-left) or **English**, with a **presenter** who talks you through it.

- You describe the topic. Claude writes the script, you approve it.
- A natural AI voice narrates it (ElevenLabs Eleven v4), with the time of every word.
- A presenter speaks that narration: an **invented AI presenter** (lip-synced with Happy Wan, no HeyGen needed) or **your own HeyGen avatar**. Or no presenter, if you prefer.
- The presenter moves between real layouts: full frame for the opening, at the side while graphics build beside them, a round bubble for steps, off for a full-graphics beat, back for the close. Graphics never cover the face.
- Titles, steps and highlights land on the exact word the narrator says. A music bed sits under the voice, and the film is mastered to -15 LUFS.
- Out comes a 16:9 MP4 rendered on your computer with HyperFrames, plus a check sheet.

![The four looks](looks/looks-en.jpg)

Four designed looks, each with its own type system for Hebrew and English, and your brand colours and logo: **Broadcast Set**, **Workbook**, **Swiss Poster**, **Blueprint**. [Hebrew previews](looks/looks-he.jpg). Specs in `references/looks/`.

## At a glance

- **What it makes:** a 16:9 MP4 explainer, e-learning lesson or onboarding video in Hebrew or English, with narration, a presenter, word-timed titles and a music bed, plus a check sheet.
- **Good for:** a 30 second onboarding video for a tool or product; a short e-learning lesson with a summary and a quiz; a "what is X" explainer for social; a narrated screen walkthrough of a real tool.
- **Models and tools:** ElevenLabs Eleven v4 (narration with word timing) and ElevenLabs music, HyperFrames (render, through `npx`), ffmpeg. Presenter, optional: Nano Banana 3 picture plus Happy Wan lip-sync on fal, or your own HeyGen Avatar 6. Optional: Gemini check pass, brand-kit.
- **What you need:** Node.js 22 and ffmpeg. ElevenLabs, CLI first: `npm i -g @elevenlabs/cli`, then `elevenlabs auth login`; or `ELEVENLABS_API_KEY` (music needs a paid plan). Invented presenter: a free `GEMINI_API_KEY` and fal (`irm https://genmedia.sh/install.ps1 | iex` on Windows, `curl https://genmedia.sh/install -fsS | bash` on Mac/Linux, then `genmedia setup`, or `FAL_KEY`). HeyGen avatar instead: `heygen auth login` or `HEYGEN_API_KEY`. `node setup.mjs` checks it all.
- **Cost:** for 30 s: about $3.40 with the invented presenter (lip-sync $0.10 a second list price, plus narration about $0.05, music about $0.15, picture $0.05); about $0.10 a second with a HeyGen avatar; under $0.25 with no presenter. Rendering is free. You see the price before anything is paid.
- **Time:** a 30 second video in roughly 20-40 minutes, including script approval, presenter lip-sync and the local render.
- **Works with:** ai-voice-audio (narration), brand-kit, happy-wan, nano-banano-pro.
- **Voice check:** before the paid presenter, the voice is heard back and compared with the script (the shared Sparta voice check): a table of written / heard / fix, retakes of only the failing lines, and fixes saved to your pronunciation list for next time. Uses your ElevenLabs key (Scribe) or your Gemini key, under $0.01 a film.
- **Install:** Members: copy the install prompt from the skill's page at guyaga.club. Or by hand: `git clone https://github.com/guyaga/explainer-video ~/.claude/skills/explainer-video`

## Install

Paste this into Claude Code:

```
Install the explainer-video skill globally: clone https://github.com/guyaga/explainer-video into ~/.claude/skills/explainer-video (my home folder, not this project). Then run `node ~/.claude/skills/explainer-video/setup.mjs` and walk me through every "Next step" it prints until it says "All set". If narration is missing, also install the ai-voice-audio skill from https://github.com/guyaga/10d10s-day05-voice-audio and run its doctor.
```

Already installed? `git -C ~/.claude/skills/explainer-video pull`, then run `setup.mjs` again.

## First things to ask

```
Make a 30-second Hebrew onboarding video: how to install your first Claude Code skill. Show me the looks first.
```
```
Turn this into a 45-second e-learning lesson in English, Workbook look, with a summary and a quiz: <paste your notes>
```
```
Make a 20-second explainer: what is an AI agent. No presenter, Swiss Poster look.
```
```
Same explainer, presented by my HeyGen avatar. Tell me the price first.
```
```
Cut a 10-second excerpt of that video in the Blueprint look.
```

Claude shows you the script before any audio is made, and every price before anything is paid.

## How it works (for the curious)

`spec.json` → `narrate.mjs` (Eleven v4, word timestamps) → `presenter.mjs` (Nano Banana 3 picture on green → Happy Wan lip-sync → warped onto the narration clock → keyed) or `heygen.mjs` → `music.mjs` → `build.mjs` (an animated HTML page: the look, the presenter's layouts, words on cue) → HyperFrames render → `composite.mjs` (narration + ducked music, mastered) → `qa.mjs` (frame sheet, lip sync, loudness, optional Gemini pass). `lib/make.mjs` runs the film part.

Format B, a narrated screen walkthrough of a real tool, is also included (see SKILL.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| Doctor says no narration route | `npm i -g @elevenlabs/cli` and `elevenlabs auth login`, or set `ELEVENLABS_API_KEY`. |
| Updated from an older version | Your old specs still work: old look names map to the new looks, and specs without a `presenter` stay presenter-free. A HeyGen `presenter.webm` from before: run `node lib/heygen.mjs meta <spec>` once. |
| Lips look a little off on one line | Normal for AI lip-sync now and then. `presenter.mjs finish` reports how much it corrected; re-run the take only if a line is clearly off. |
| Render fails | Node 22 is needed. Run `npx --yes hyperframes doctor`. |
| Hebrew letters look wrong or left-aligned | Make sure `"language": "he"` is in spec.json; the look then switches to RTL and Hebrew fonts. |
| HeyGen says Avatar 6 is not enabled | The script tries the next engine and tells you which it used. |
| Green edge around the presenter | The backdrop colour is sampled automatically; avoid green clothes in the presenter description. |

MIT. By Guy Aga · [bestguy.ai](https://bestguy.ai)

---

Made by Guy Aga for **Sparta by Guyaga**, the Hebrew-first AI club at https://guyaga.club. Members get the step-by-step video for this skill, the courses, hourly AI news and the community.
