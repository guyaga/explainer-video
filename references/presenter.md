# Presenter: two routes, one result

Every explainer has a presenter unless the member asks for none. Both routes end in the same two files,
so the page treats them the same:

- `<project>/presenter.webm` — the presenter with a transparent background (VP9 alpha), on the film clock.
- `<project>/presenter/meta.json` — `{ w, h, face: { cx, cy, h }, matte: "alpha" }`, where the face is (0-1).

`lib/build.mjs` places the video inside the HyperFrames page and moves it with GSAP between layouts.
Graphics are laid out in a text zone that is always clear of the face.

## Layouts (`scenes[].frame`, chosen automatically)

| frame | What it looks like | Auto for |
|---|---|---|
| `full` | waist-up, large, text beside the head | the first and the last scene |
| `side` | smaller at the side (left in Hebrew, right in English), graphics build beside | points, title, end |
| `bubble` | a round cut-out bubble in the lower corner, the graphics take the frame | steps, quiz, summary |
| `off` | the presenter steps out; full graphics for a beat | big, chapter |

The move between layouts takes 0.9 s (inOutQuart) and starts just before the scene, so the presenter moves first and the words follow.

## Route B: invented presenter (no HeyGen) — `lib/presenter.mjs`

```
node $SK/lib/presenter.mjs face  <spec> ["a man in his 40s, navy shirt"]   # Nano Banana 3, green backdrop (~$0.05)
node $SK/lib/presenter.mjs face  <spec> --photo me.jpg                     # or the member's own photo, put on green
node $SK/lib/presenter.mjs track <spec>                                    # narration padded to whole seconds (free)
node $SK/lib/presenter.mjs check <spec>                                    # prompt + price, sends nothing
node $SK/lib/presenter.mjs run   <spec> --pay                              # Happy Wan on fal, 10-20 min
node $SK/lib/presenter.mjs finish <spec>                                   # align → key → face box → meta
```
- Picture: waist-up, flat chroma green, no green in clothes, mouth relaxed. Only an invented person or the member's own photo.
- Lip-sync: `alibaba/happy-wan/reference-to-video` with the narration as `@Audio1`, placed at second zero, 720p 9:16. Duration = narration rounded up (2-45 s; longer films: split by scenes).
- Happy Wan re-speaks the audio at its own pace (drift up to 1.2 s in our test). `finish` warps the video piece by piece onto the narration clock (line gaps and in-line pauses, 0.8-1.25x), then the **original narration** is used in the film; the take's own audio is thrown away.
- Key: the backdrop colour is sampled from a corner, then `chromakey` 0.10/0.04 + despill + a 1 px eroded, blurred matte.
- Price: list $0.10 a second at 720p ($0.05 at 480p, $0.20 at 1080p). Some fal accounts get a discount on top.
- Never resubmit a queued job to check it: `run` resumes from `presenter/take.request.json`.

## Route A: the member's HeyGen avatar — `lib/heygen.mjs`

```
node $SK/lib/heygen.mjs avatars                  # the member's own looks
node $SK/lib/heygen.mjs check <spec>             # payload + price, sends nothing
node $SK/lib/heygen.mjs run   <spec> --pay       # same narration track → Avatar 6 → presenter.webm + meta.json
node $SK/lib/heygen.mjs meta  <spec>             # face position for a presenter.webm from an older version
```
- `"presenter": {"mode": "avatar", "avatarId": "<their look id>"}` → WebM with alpha (Avatar 6, about $0.10 a second).
- `"presenter": {"mode": "photo", "photo": "me.jpg"}` → run `presenter.mjs face <spec> --photo me.jpg` first: HeyGen animates the green-backdrop picture and the take is keyed like route B.
- Photo mode sends the picture with `aspect_ratio: "auto"`, so the 9:16 green picture keeps its shape (set `heygen.aspectRatio` to force one). Pictures go to Avatar 6 first (`heygen-avatar-6`, then the older engines only if HeyGen refuses it); the run log names the engine it was sent on.
- An MP4 without transparency is shown in the round bubble only.

## Checks (`lib/qa.mjs`, run by make.mjs)
Frame sheet per scene, loudness (-14 to -16 LUFS), lip sync per line (mouth movement against loudness, relative
to the take's own baseline; a rough measure, so watch one line with sound), and `--gemini` for one Gemini Helium pass.
