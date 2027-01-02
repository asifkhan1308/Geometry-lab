# eternldraft Studio

Static site, no build step. Twenty browser tools in four groups (see `/tools`) for designers, UI/UX, graphic designers, video editors and motion designers.

| Path | Tool |
|---|---|
| `/` (`index.html`) | Studio home: tools, workflows by discipline, FAQ |
| `/lab` (`lab.html` + `app.js`) | Geometry Lab (your v3 build; restyled through `assets/lab-theme.css`, plus a link back to the studio) |
| `/holo` (`holo.html` + `assets/holo-studio.js`) | Holo Foil Studio, built on the holospot engine |
| `/mockup` (`mockup.html` + `assets/mockup-studio.js`) | Mockup Studio: your design on 13 original 3D mockups (phone, tablet, laptop, desktop, watch, laptop + phone, framed poster, business cards, mug, book, product box, tote, billboard) → transparent PNG up to 4K, turntable / sway / float / reveal / scroll videos as WebM (alpha), MP4, GIF, and a ZIP of every mockup |
| `/remove-bg` (`remove-bg.html` + `assets/bg-remover.js`) | Background Remover: on-device AI (U²-Net-p for anything, MODNet for people) via ONNX Runtime Web; edge sharpness/shift/feather, edge-colour clean-up, keep/erase brush with undo, backgrounds (colour, brand palette, gradient, blurred photo, image), soft or ground shadow, sticker outline, fit / 1:1 / 4:5 / 9:16 / 16:9 crops; PNG, WebP, JPG, mask, batch ZIP, copy to clipboard |
| `/upscale` (`upscale.html` + `assets/upscaler.js`) | Image Upscaler: Real-ESRGAN compact models (Photo = general-x4v3 blended 50/50 with the detail-keeping wdn weights, Smooth = general-x4v3, Art = animevideov3; BSD-3-Clause) converted to fixed 160 px-tile ONNX graphs, run with ONNX Runtime Web on WebGL (GPU) or WebAssembly (CPU, multi-threaded when cross-origin isolated). Overlapping tiles, progressive preview, 2×/3×/4× output, AI strength blend, slider/before/after compare with zoom to 100 %, batch ZIP. |
| `/social` (`social.html` + `assets/social-resizer.js`) | Social Resizer: one image (or a set) to 21 platform sizes plus custom ones. Saliency-based smart crop per aspect ratio (gradient + saturation + skin on a 96 px map, best window from a summed-area table) or a manual focus point; fill & crop, fit on a blurred copy, or fit on a colour (edge-matched, brand palette). Drag / arrow keys / zoom per card, platform safe-zone overlays, enlargement warnings linking to the upscaler, JPG/PNG/WebP and a ZIP named by platform and size. |
| `/captions` (`captions.html` + `assets/captions.js` + `assets/whisper-worker.js`) | Video Captions: speech to timed captions on the device with OpenAI Whisper tiny (English model or 99-language model with auto-detect and translate-to-English) in ONNX Runtime Web, in a module worker: log-mel features, greedy decoding with Whisper's timestamp rules, 30-second windows that seek to the last finished segment, silence skipping. Editor for times and text (split, merge, add at playhead, shift all, find and replace, undo), waveform timeline. Seven animated styles (pop, boxed word, one word, karaoke, clean, typewriter, minimal) with word timings from the speech envelope. Exports SRT, VTT, text, word-timed JSON, the video with captions burned in (MP4/WebM via Mediabunny, audio kept) or a transparent WebM overlay. Models in `vendor/models/whisper/` (see NOTICE). |
| `/lut` (`lut.html` + `assets/lut-studio.js` + `assets/lut-engine.js`) | LUT Studio: colour-grade a photo or video and export the look as a 3D LUT (.cube 17/33/65, or a level-8 Hald CLUT PNG). One pipeline in `lut-engine.js` (input LUT, OKLab reference match, linear exposure and white balance, contrast, luma-masked highlights/shadows/whites/blacks, lift/gamma/gain wheels, monotone curves per channel, an 8-band OKLCh colour mixer, vibrance, saturation, black & white, fade) is baked into a 3D LUT that the WebGL 2 preview samples, so the preview is the export. 18 built-in looks, saved looks, before/after split, histogram, match a reference photo, import .cube/Hald, vignette and grain for media exports, graded photos (single or ZIP) and graded video via Mediabunny. |
| `/svg` (`svg.html` + `assets/svg-optimizer.js`) | SVG Optimizer: SVGO 4 in the browser, batch, precision and plugin toggles (responsive, currentColor, unique IDs, strip scripts…), pixel-diff safety check, gzip sizes; outputs SVG, React JSX/TSX, Vue, data URI, base64, CSS background/mask, img tag, sprite, ZIP Simplify (`assets/svg-simplify.js`): rebuilds over-noded paths (traces, tablet strokes, plotted data) by flattening, finding corners at the tolerance's scale and refitting lines and cubic Béziers (Schneider), RDP for polylines; paths are only replaced when they get smaller. |
| `/lower-thirds` (`lower-thirds.html` + `assets/lower-thirds.js`) | Lower Thirds & Captions: 10 animated lower-third templates × 5 in/out animations; captions from SRT / VTT / plain text (box, outline, pill, karaoke, word-by-word pop); preview on transparent, sample, green or your own footage; exports transparent WebM (VP9 alpha), PNG sequence, GIF, MP4, PNG still, SRT/VTT; burn-in over video |
| `/patterns` (`patterns.html` + `assets/pattern-studio.js`) | Pattern Generator: 14 seamless SVG tile types (dots, polka, grid, plus, stripes, waves, zigzag, checks, diamonds, honeycomb, isometric cubes, Truchet, topographic contours, confetti), seeded variations, rotation, colours, drifting seamless loops; exports SVG tile/artboard, PNG up to 8K, CSS background, MP4/WebM/GIF |
| `/type` (`type.html` + `assets/type-scale.js`) | Type Scale: fluid clamp() modular scale with separate phone/desktop base and ratio, viewport preview, font pairing incl. uploaded fonts, auto line-height and tracking, line-length check; exports CSS, Tailwind v4/v3, SCSS, design tokens, CSV |
| `/palette` (`palette.html` + `assets/palette-lab.js`) | Palette Lab: OKLCH harmonies, palette from image (k-means), locks, 50–950 scales, WCAG 2 + APCA contrast matrix, colour-vision simulation, live UI preview; exports CSS, Tailwind v3/v4, SCSS, design tokens, SwiftUI, ASE, GPL, PNG sheet |
| `/shots` (`shots.html` + `assets/shot-studio.js`) | Screenshot Beautifier: gradient / ambient-blur / solid / transparent backgrounds, macOS and browser frames, corners, shadows, padding, peek layout, social sizes; PNG/WebP/JPG 1× and 2×, clipboard copy, batch ZIP |
| `/gradients` (`gradients.html` + `assets/gradient-studio.js`) | Gradient & Grain Studio: WebGL 2 mesh, aurora, linear, radial and conic gradients blended in OKLab, noise warp, film grain, vignette, seamless loops; PNG/JPG/WebP up to 8K, looping MP4/WebM/GIF, CSS and share links |
| `/icons` (`icons.html` + `assets/icon-studio.js`) | Icon Generator: logo, letters or emoji → favicon.ico (16/32/48), favicon.svg, PNG favicons, Apple touch icon, Android / maskable PWA icons, site.webmanifest and head tags; optional Xcode AppIcon.appiconset, Android mipmap + adaptive icon sets and every PNG size Favicon pack extras: a dark-mode favicon.svg (prefers-color-scheme), a simpler mark for 16 and 32 px with optional sharpening, a light/dark tab visibility check, favicon-badge.js (dot or count), iOS 18 dark and tinted app icons, and an Android 13 themed (monochrome) layer. |
| `/share-image` (`share-image.html` + `assets/og-maker.js`, `assets/og-core.js`) | Share Image Maker: Open Graph and social share images from 8 templates, live X / LinkedIn / Facebook / Slack / iMessage link-card previews, crop guides, length and contrast checks, meta tags, and a batch ZIP from a list of titles. |
| `/media` (`media.html` + `assets/media-toolkit.js`) | Media Toolkit: batch image compress / convert / resize (WebP, AVIF, JPG, PNG), target file size, crop to 14 social sizes in one ZIP, before/after slider; video trim, crop to 9:16 · 1:1 · 4:5 · 16:9, compress to MP4 / WebM by quality or target MB, GIF, frame and audio (WAV, M4A, Opus) extraction |
| `/motion` (`motion.html` + `assets/motion-studio.js`) | Motion Studio: 111 animation templates and After Effects imports (Lottie, PNG sequence, video) → transparent WebM, MP4, GIF, PNG sequence, web pack with embed code |
| `/brand` (`brand.html` + `assets/brand.js`) | Brand Kit: logo, fonts and palette → brand book PDF, palette files (ASE, ACO, GPL, Procreate, CSS, SCSS, Tailwind, DTCG and Figma tokens, SVG/PNG), and logo / 3D logo / text animations |
| `/curves` (`curves.html` + `assets/motion.js`) | Easing Curves: bezier and spring easing for After Effects, Lottie, CSS and native code |
| `/privacy` (`privacy.html`) | What stays on the device |

Shared kit (`assets/kit/`): `export.js` (WebCodecs video via Mediabunny, GIF, PNG sequence, ZIP, PDF, video decode), `templates.js` (animation templates as pure functions of time, so loops are seamless), `logo3d.js` (SVG/PNG logo → extruded 3D), `store.js` (IndexedDB for logos, fonts and the brand), `kit.css`.
`/palette` redirects to `/brand`.

Shared: `assets/site.css` (Apple-style design system, light + dark), `assets/common.js` (nav, theme, ⌘K command palette, shortcuts, PWA install), `assets/sigil.svg`.
PWA: `manifest.webmanifest`, `sw.js` (offline cache), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`.

## How the site is organised

Tools are in four groups: **Brand & Graphics**, **UI & Web**, **Photo & Image** and **Video & Motion**. `/tools` lists every tool by group, plus the tools that are planned.

`scripts/tools.json` is the single list of tools, groups and planned tools. After you add, rename or move a tool, run:

    python3 scripts/build.py

It rewrites:
- the grouped nav menus, the footer and the "More in …" links on every page
- the group name above each tool's title
- `/tools`, and the homepage's grouped tiles, counts and structured data
- ⌘K search and the G-key shortcuts
- the sitemap and the service-worker page list

Running it again changes nothing.

## Design system
- System font stack (SF Pro on Apple devices), frosted 48 px global nav, pill buttons, segmented controls, iOS-style sliders.
- Light and dark appearance. It follows the OS setting until the user picks one (theme button, ⇧D, or ⌘K). The choice is stored in `localStorage["ed-theme"]`.
- Tokens are in `site.css`: `--bg --bg2 --card --fill --ink --ink2 --ink3 --accent --orange --line`. Older names (`--coral`, `--sand`, `--s1`…) are kept as aliases.

## Features added in the Apple-style pass
- ⌘K / Ctrl K command palette on every page. It covers pages, theme, install, copy link, and each tool's own actions. `?` shows the shortcuts for the current page.
- Holo Foil: nine curated **Looks** (foil business card, gold on cream, silver on navy, trading card, cracked ice, galaxy orb, sparkle knot, hologram, vortex badge).
- Holo Foil: drag to rotate with inertia, shift/right-drag to pan, wheel or pinch to zoom; upload your logo as a 3D foil object; coins, tags, stars, hearts, gems, rings, capsules, cans, phones and discs; export PNG, JPG, WebM, MP4, GIF, PNG sequence, GLB and HTML.
- Motion Studio: templates for text, social/video, loaders and UI, backgrounds, logo reveals (including 3D) and brand pieces; your own fonts and logo; chroma/luma keying, trim and ping-pong for imported video; saved Easing Curves appear in the easing menu.
- Mockup Studio: drag to orbit, wheel / pinch to zoom, camera presets and lenses, device finishes, four lighting rigs, soft contact shadows; long screenshots scroll inside the screen; paste a design with ⌘V; Brand Kit logo and colours in one click.
- Brand Kit: dropping a logo or font re-renders the book and every animation; palettes import from ASE, ACO, GPL, Procreate, JSON, CSS, images and Coolors links; Motion Studio can pull the brand in with one click.
- Easing Curves: **My curves** library (saved locally, JSON export), a copy-share-link button, Space to play, S to save.
- Installable as an app, with offline use.
Vendored (self-hosted, no CDN at runtime): `vendor/three` (three.js r187, MIT), `vendor/mediabunny` (MPL-2.0), `vendor/gifenc` (MIT), `vendor/svgo` (SVGO 4.1 browser build, MIT), `vendor/onnxruntime` (ONNX Runtime Web 1.31, MIT), `vendor/models` (U²-Net-p and MODNet, Apache-2.0), `vendor/lottie` (lottie-web canvas build, MIT), `holospot/` (holospot dist + assets, MIT, © Dmitry Kurash), `draco/` (Draco decoder for compressed GLB files).

## Deploy
Vercel: import the folder (framework preset "Other"); `vercel.json` gives clean URLs (`/holo` → `holo.html`) and cache headers.
Any static host works if it serves `holo.html` at `/holo` etc., or link to the `.html` files.
Local preview: `npx serve .` (ES modules need http, not `file://`).

If you deploy to a new domain, replace `eternldraft-geometry-lab.vercel.app` in the HTML `<head>` tags, `sitemap.xml` and `robots.txt`.

## Quality checks
The `tests/` folder has browser checks. They serve the site straight from disk, so no server is needed.

```bash
cd tests
npm install
npx playwright install chromium
npm run test:unit   # no browser: Share Image helpers, LUT engine, SVG simplify, payment API (Dodo mocked), vercel.json and tools.json checks
npm test            # unit tests, then end-to-end: shell, Easing Curves, Motion Studio, Mockup Studio, Media Toolkit, Icon Generator, Gradient Studio, Screenshot Beautifier, Palette Lab, Type Scale, Pattern Generator, Lower Thirds & Captions, SVG Optimizer, Background Remover, Brand Kit, Geometry Lab
npm run test:holo   # Holo Foil end-to-end (needs a GPU to be quick)
npm run audit       # axe accessibility, console errors, broken links, layout overflow on every page in light, dark, desktop and mobile
```

The browser tests serve every page with the same headers `vercel.json` sets (CSP included), so a policy that would break a tool fails the tests first. `node functional.js .. <suite>` runs one suite (e.g. `og`, `upscale`, `type`).

Video export needs WebCodecs (Chrome, Edge, Safari 16.4+, Firefox 130+); without it the tools fall back to real-time recording.

## Payments (optional Pro unlock, Dodo Payments)

Serverless functions in `api/` (checkout, verify, webhook) sell a one-time **Pro** unlock. No database: after payment, `/api/verify` asks Dodo for the checkout session's status and returns an HMAC-signed key that the browser stores. See `.env.example` for the five environment variables. Feature gating is off by default (`GATING` in `assets/pro.js`); every tool stays free until you flip it.

## Security

- **Headers** (`vercel.json`): Content-Security-Policy (scripts only from this site and cdn.jsdelivr.net; no plugins, no framing, no `eval` except WebAssembly), `X-Frame-Options: DENY`, `nosniff`, a strict Referrer-Policy, and a Permissions-Policy that turns off camera, microphone, location, payment, USB and sensors — no tool uses them. API responses are `no-store`.
- **Saved settings and share links** are untrusted input: every tool reads them through `ED.loadState` / `ED.hashState` (`assets/common.js`), which keep only known keys of the expected type and reject markup. Text from files (names, fonts, errors) goes through `ED.esc` before it touches HTML.
- **Payments**: keys only in environment variables (see `.env.example`; `.env*` is git-ignored). The return URL comes from `SITE_URL` or Vercel's production domain, never from request headers. `/api/checkout` and `/api/verify` are rate-limited per instance and reject bad input with 400; `/api/verify` returns only a signed token, no personal data. Webhooks are signature-checked.
- **Not covered here**: Pro keys last ten years and are not revoked on refund (there is no database); add a Vercel Firewall rule for a global rate limit if abuse appears.
