# template/assets

These are **generic placeholders** so the templates resolve and render for a demo. Replace them with
your own brand assets (or let **brand-kit** supply them automatically):

- `logo-placeholder.png` — your logo. The end card / watermark expects `assets/logo.png` in your
  project's `bg/` folder. Copy your real logo there (brand-kit exposes it as `resolved.logo`).
- `presenter-placeholder.png` — a faint silhouette. Your actual presenter is filmed by HeyGen
  (your photo or a stock avatar) and composited by ffmpeg — it is **not** part of the background.

For **Format B**, drop your real screen captures here as `shot1.png`, `shot2.png`, … and **copy every
referenced image into the project's `bg/assets/` before rendering** — a missing image renders a blank
frame (lint still passes).
