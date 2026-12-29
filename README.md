# explainer-video

A Claude Code skill that turns any topic into a short, branded **explainer**, **e-learning lesson** or **onboarding video**, in **Hebrew** (full right-to-left) or **English**.

- You describe the topic. Claude writes the script, you approve it.
- A natural AI voice narrates it (ElevenLabs Eleven v4), with the time of every word.
- Animated scenes in your brand land each title, step and answer on the exact word the narrator says.
- Lessons get chapter cards, a summary, a quiz card and a progress bar. Onboarding gets step-by-step scenes.
- Optional: **your own HeyGen avatar** presents it, speaking the same voice track.
- Out comes a 16:9 MP4, rendered on your computer with HyperFrames.

![The four looks](looks/looks-en.jpg)

Pick one of four looks, each tuned for Hebrew and English: **Clean Studio**, **Night Lab**, **Classroom**, **Bold Poster**. They take your brand colours and logo. [Hebrew previews](looks/looks-he.jpg).

## What you need

| | |
|---|---|
| **ElevenLabs** (narration) | Free plan works for short videos. Best set up through the [ai-voice-audio skill](https://github.com/guyaga/10d10s-day05-voice-audio) (official CLI, browser sign-in), or an `ELEVENLABS_API_KEY`. |
| **Node.js 22** and **ffmpeg** | The doctor tells you how to install anything missing. HyperFrames runs through `npx`, nothing to install. |
| **HeyGen** (optional) | Only for a presenter: your own avatar, the HeyGen CLI (`heygen auth login`) or `HEYGEN_API_KEY`. |
| **brand-kit** (optional) | If you have the [brand-kit skill](https://github.com/guyaga/brand-kit), your brand is used automatically. If not, Claude asks for your colours and logo once. |
| **Cost** | Narration about $0.07 for a 60-second video. Rendering is free (local). Presenter about $0.10 a second (a 60 s video ≈ $6), only if you want one, and only after you approve the price. |

## Install

Paste this into Claude Code:

```
Install the explainer-video skill globally: clone https://github.com/guyaga/explainer-video into ~/.claude/skills/explainer-video (my home folder, not this project). Then run `node ~/.claude/skills/explainer-video/setup.mjs` and walk me through every "Next step" it prints until it says "All set". If narration is missing, also install the ai-voice-audio skill from https://github.com/guyaga/10d10s-day05-voice-audio and run its doctor.
```

Already installed? `git -C ~/.claude/skills/explainer-video pull`, then run `setup.mjs` again.

## First things to ask

```
Make a 20-second Hebrew explainer: what is an AI agent. No presenter. Show me the looks first.
```
```
Turn this into a 60-second e-learning lesson in English with two chapters, a summary and a quiz at the end: <paste your notes>
```
```
Make an onboarding video for new customers: 4 steps to set up their account, in Hebrew, Classroom look.
```
```
Same explainer, but presented by my HeyGen avatar. Tell me the price first.
```

Claude shows you the script before any audio is made, and the HeyGen price before anything is paid.

## How it works (for the curious)

`spec.json` (your scenes and narration) → `narrate.mjs` (Eleven v4, word timestamps) → `build.mjs` (an animated HTML page in your look and brand) → HyperFrames render → `composite.mjs` (voice, optional music bed and presenter) → `final.mp4` + a frame sheet to check. `lib/make.mjs` runs it all.

Format B, a narrated screen walkthrough of a real tool, is also included (see SKILL.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| Doctor says no narration route | Install the ai-voice-audio skill, or set `ELEVENLABS_API_KEY`. |
| Render fails | Node 22 is needed. Run `npx --yes hyperframes doctor`. |
| Hebrew letters look wrong or left-aligned | Make sure `"language": "he"` is in spec.json; the look then switches to RTL and Hebrew fonts. |
| HeyGen says Avatar 6 is not enabled | The script tries the next engine and tells you which it used. |

MIT. By Guy Aga · [bestguy.ai](https://bestguy.ai)
