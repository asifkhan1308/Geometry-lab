# eternldraft Studio

Static site, no build step. Four browser tools for designers, UI/UX, graphic designers, video editors and motion designers.

| Path | Tool |
|---|---|
| `/` (`index.html`) | Studio home: tools, workflows by discipline, FAQ |
| `/lab` (`lab.html` + `app.js`) | Geometry Lab (your v3 build; restyled through `assets/lab-theme.css`, plus a link back to the studio) |
| `/holo` (`holo.html` + `assets/holo-studio.js`) | Holo Foil Studio, built on the holospot engine |
| `/motion` (`motion.html` + `assets/motion.js`) | Motion Curves: bezier and spring easing |
| `/palette` (`palette.html` + `assets/palette.js`) | Palette: image to palette, scales, contrast, swatch files |
| `/privacy` (`privacy.html`) | What stays on the device |

Shared: `assets/site.css` (Apple-style design system, light + dark), `assets/common.js` (nav, theme, ⌘K command palette, shortcuts, PWA install), `assets/sigil.svg`.
PWA: `manifest.webmanifest`, `sw.js` (offline cache), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`.

## Design system
- System font stack (SF Pro on Apple devices), frosted 48 px global nav, pill buttons, segmented controls, iOS-style sliders.
- Light and dark appearance. It follows the OS setting until the user picks one (theme button, ⇧D, or ⌘K). The choice is stored in `localStorage["ed-theme"]`.
- Tokens are in `site.css`: `--bg --bg2 --card --fill --ink --ink2 --ink3 --accent --orange --line`. Older names (`--coral`, `--sand`, `--s1`…) are kept as aliases.

## Features added in the Apple-style pass
- ⌘K / Ctrl K command palette on every page. It covers pages, theme, install, copy link, and each tool's own actions. `?` shows the shortcuts for the current page.
- Holo Foil: nine curated **Looks** (foil business card, gold on cream, silver on navy, trading card, cracked ice, galaxy orb, sparkle knot, hologram, vortex badge).
- Motion Curves: **My curves** library (saved locally, JSON export), a copy-share-link button, Space to play, S to save.
- Palette: **undo / redo** (⌘Z / ⇧⌘Z), **saved palettes**, and **colour-vision simulation** (protanopia, deuteranopia, tritanopia, achromatopsia).
- Installable as an app, with offline use.
Vendored (self-hosted, no CDN at runtime): `vendor/three` (three.js r187, MIT), `holospot/` (holospot dist + assets, MIT, © Dmitry Kurash), `draco/` (Draco decoder for compressed GLB files).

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
npm test            # end-to-end: shell, Motion Curves, Palette, Geometry Lab
npm run test:holo   # Holo Foil end-to-end (needs a GPU to be quick)
npm run audit       # axe accessibility, console errors, broken links, layout overflow on every page in light, dark, desktop and mobile
```

The last full run passed 84 of 84 end-to-end checks and found zero JavaScript errors, broken links or layout overflow. axe reports no accessibility violations except in the Palette contrast matrix. That matrix shows failing colour pairs on purpose, so you can see which combinations to avoid.
