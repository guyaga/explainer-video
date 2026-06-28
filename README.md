# explainer-video

Make a branded **~60–120s explainer video** with your own AI presenter — without touching a
timeline editor. You describe the **design** (your brand), the **content** (the script), the
**language** and the **length**; the skill drafts the script, narrates it, animates an on-brand
background, films a presenter that looks like *you* (or a stock avatar), and composites the final
16:9 MP4.

It is powered by:
- **The HeyGen API** ([heygen-cli](https://github.com/heygen-com/heygen-cli)) — the talking presenter.
- **The Audio skill / ElevenLabs** — the narration (and optional music bed).
- **HyperFrames** ([hyperframes](https://github.com/heygen-com/hyperframes)) — the animated, code-rendered background.
- **ffmpeg** — stitching it all together.

> Course bonus for **10 Days, 10 Skills**. This is the brand-neutral, set-it-up-yourself version of
> Guy's internal explainer pipeline.

---

## Two formats

- **Format A — animated explainer.** Presenter + on-brand animated graphics. Best for *"what is X"*
  concept videos (what is an LLM / an agent / your product).
- **Format B — screencast / tool walkthrough.** Presenter beside a **real, uncropped** product
  screen capture, with per-beat captions, a simulated cursor and highlight boxes. Best for *"how to
  use X"*. (Format B also uses the **Playwright MCP** to capture screens.)

---

## Install

```bash
# macOS / Linux
git clone https://github.com/guyaga/explainer-video ~/.claude/skills/explainer-video
cd ~/.claude/skills/explainer-video
npm install        # no third-party deps — just registers the skill
node setup.mjs     # cross-platform doctor: checks every tool and tells you what's missing
```

```powershell
# Windows PowerShell
git clone https://github.com/guyaga/explainer-video "$env:USERPROFILE\.claude\skills\explainer-video"
cd "$env:USERPROFILE\.claude\skills\explainer-video"
npm install
node setup.mjs
```

`setup.mjs` checks for the four dependencies below and prints the exact install command for your OS
for anything that's missing. Re-run it until everything is green.

### Dependencies (the doctor checks all of these)

| Tool | Why | Get it |
|---|---|---|
| **HeyGen CLI** + auth | the talking presenter (paid, ~$0.05/sec) | `curl -fsSL https://static.heygen.ai/cli/install.sh \| bash` (mac/Linux) or the Windows binary, then `heygen auth login`. API key: app.heygen.com/settings/api |
| **Node ≥ 22** | HyperFrames renders the background | nvm / `winget install OpenJS.NodeJS` / `brew install node@22` |
| **ffmpeg + ffprobe** | narration stitch + final composite | `brew install ffmpeg` · `sudo apt install ffmpeg` · `winget install Gyan.FFmpeg` |
| **ELEVEN_API_KEY** | narration (ElevenLabs / the Audio skill) | elevenlabs.io → Profile → API key, then set the env var |
| Playwright MCP *(Format B only)* | capture real product screens | optional; only needed for tool-walkthrough videos |

Set your ElevenLabs key:

```bash
export ELEVEN_API_KEY=...            # macOS / Linux
$env:ELEVEN_API_KEY="..."            # Windows PowerShell  (persist: setx ELEVEN_API_KEY "...")
```

---

## Use it (inside Claude Code)

Just ask:

> Use the explainer-video skill to make a 90-second Hebrew explainer about *what an AI agent is*,
> in my brand, with me as the presenter (my photo is at ./me.jpg).

Claude will read `SKILL.md`, interview you about the four decisions, draft the script for your
approval, and then run the pipeline. **Nothing paid runs without your OK.**

### Your brand
If you have the **brand-kit** bonus installed, this skill auto-uses your active brand (colors, fonts,
logo, your photo). If not, it asks you once and caches the answers to `brand.json`. Install brand-kit
for a shared profile across skills: https://github.com/guyaga/brand-kit

### Your presenter
- **Your own photo** → uploaded once to HeyGen and cached, so every video looks like you.
- **A HeyGen stock avatar** → no photo needed; pick one by id.

---

## What it costs
HeyGen is the only metered cost: **~$0.05/sec** (a 90s video ≈ $4.50). ElevenLabs narration and the
HyperFrames render are within your existing plans / free locally. A one-time photo cleanup (if you
generate a presenter cutout) is a few cents.

## License
MIT — see [LICENSE](./LICENSE).
