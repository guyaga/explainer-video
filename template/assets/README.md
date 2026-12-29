# template/assets

- `logo-placeholder.png` — a stand-in logo. Your real logo comes from brand-kit or `brand.json`.
- `presenter-placeholder.png` — a faint figure that holds the presenter's place before the presenter is filmed,
  so the layouts can be judged for free.
- `presenter-sample.png` + `presenter-sample.json` — an AI-invented presenter (not a real person), keyed, with
  its face position. Used only by `lib/previews.mjs` for the look previews.

The real presenter is `<project>/presenter.webm` + `<project>/presenter/meta.json` (see `references/presenter.md`).
It plays inside the HyperFrames page, so no compositing step is needed.

For **Format B**, drop your real screen captures here as `shot1.png`, `shot2.png`, … and **copy every
referenced image into the project's `bg/assets/` before rendering** — a missing image renders a blank frame.
