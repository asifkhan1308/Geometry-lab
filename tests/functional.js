// Functional tests: clicks real controls, checks downloads, outputs, navigation, persistence, service worker.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".wasm": "application/wasm" };
const root = path.resolve(process.argv[2] || path.join(__dirname, "..")), only = process.argv[3];
const resolve = (u) => { if (u.endsWith("/")) u += "index.html"; let f = path.join(root, decodeURIComponent(u)); if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html"; return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
async function ctx(b, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ignoreHTTPSErrors: true, serviceWorkers: "allow", ...opts });
  await c.route(/^https?:\/\/site\.local\//, (r) => { const f = resolve(new URL(r.request().url()).pathname); if (!f) return r.fulfill({ status: 404, body: "nf" }); r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: types[path.extname(f)] || "application/octet-stream" }); });
  await c.route(/^https?:\/\/(?!site\.local)/, (r) => r.abort());
  return c;
}
async function page(c, url, errs) { const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); await p.goto(url, { waitUntil: "load" }); await p.waitForTimeout(1200); return p; }
async function dl(p, sel) { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click(sel)]); const f = await d.path(); return { name: d.suggestedFilename(), size: fs.statSync(f).size, buf: fs.readFileSync(f) }; }

(async () => {
  const b = await chromium.launch({ args: ["--ignore-gpu-blocklist"] });
  const B = "https://site.local";

  if (!only || only === "shell") {
    console.log("\n# Shell: theme, ⌘K, shortcuts, menu, service worker");
    const c = await ctx(b, { colorScheme: "light" }); const errs = [];
    const p = await page(c, B + "/", errs);
    ok((await p.getAttribute("html", "data-theme")) === "light", "follows OS light appearance");
    await p.click(".snav [data-theme-toggle]"); await p.reload(); await p.waitForTimeout(500);
    ok((await p.getAttribute("html", "data-theme")) === "dark", "theme choice persists after reload");
    await p.keyboard.press("Control+k"); ok(await p.isVisible(".cmdk"), "Ctrl K opens the command palette");
    await p.keyboard.type("palette"); await p.keyboard.press("Enter"); await p.waitForURL(/\/palette/); ok(true, "typing + Enter navigates to Palette");
    await p.waitForTimeout(800); await p.keyboard.press("g"); await p.keyboard.press("m"); await p.waitForURL(/\/motion/); ok(true, "G then M goes to Motion");
    await p.waitForTimeout(800); await p.keyboard.press("Shift+?"); ok(await p.isVisible(".sheet-box"), "? opens keyboard shortcuts"); await p.keyboard.press("Escape"); ok(!(await p.isVisible(".sheet-ovl")), "Escape closes the sheet");
    await p.keyboard.press("Shift+D"); ok((await p.getAttribute("html", "data-theme")) === "light", "⇧D switches appearance");
    await p.goto(B + "/"); await p.waitForTimeout(500);
    ok(await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r || !!(await navigator.serviceWorker.ready.then(() => 1)); }), "service worker registers");
    await p.waitForTimeout(2500);
    const cached = await p.evaluate(async () => { const ks = await caches.keys(); if (!ks.length) return 0; const c = await caches.open(ks[0]); return (await c.keys()).length; });
    ok(cached >= 15, `service worker precached ${cached} files`);
    const mob = await c.newPage(); await mob.setViewportSize({ width: 390, height: 844 }); await mob.goto(B + "/holo"); await mob.waitForTimeout(800);
    await mob.click(".menu-btn"); ok(await mob.isVisible(".tools.open"), "mobile menu opens"); await mob.click("body", { position: { x: 200, y: 700 } }); ok(!(await mob.isVisible(".tools.open")), "mobile menu closes on outside tap");
    ok(await p.evaluate(async () => (await fetch("/manifest.webmanifest")).ok), "manifest is served");
    const home = await page(c, B + "/?for=video", errs); ok((await home.getAttribute("#rt-video", "aria-selected")) === "true", "?for=video opens the video-editor workflows");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "motion") {
    console.log("\n# Motion Curves");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/motion", errs);
    const tabs = await p.$$eval("#outTabs button", (bs) => bs.map((x) => x.textContent));
    for (let i = 0; i < tabs.length; i++) { await p.click(`#outTabs button >> nth=${i}`); const t = await p.textContent("#out"); ok(t.trim().length > 10, `Bezier output "${tabs[i]}" generated`); }
    ok((await p.textContent("#aeOut")).includes("%"), "After Effects influence values shown");
    await p.click("[data-mode=spring]"); await p.waitForTimeout(300);
    const st = await p.$$eval("#outTabs button", (bs) => bs.map((x) => x.textContent));
    for (let i = 0; i < st.length; i++) { await p.click(`#outTabs button >> nth=${i}`); const t = await p.textContent("#out"); ok(t.trim().length > 10 && !/NaN|undefined/.test(t), `Spring output "${st[i]}" generated`); }
    await p.fill("#libName", "Test spring"); await p.click("#libSave"); ok((await p.$$("#lib .pre")).length === 1, "curve saved to My curves");
    const f = await dl(p, "#libExport"); ok(JSON.parse(f.buf).curves.length === 1, "library export is valid JSON (" + f.name + ")");
    await p.reload(); await p.waitForTimeout(800); ok((await p.$$("#lib .pre")).length === 1, "saved curve survives reload");
    await p.goto(B + "/motion#b=0.9,0,0.1,1&d=900"); await p.reload(); await p.waitForTimeout(800);
    ok((await p.inputValue("#x1")) === "0.9" && (await p.inputValue("#dur")) === "900", "share link restores curve and duration");
    await p.click(".pre >> nth=3"); ok((await p.getAttribute(".pre >> nth=3", "aria-pressed")) !== null, "preset click applies");
    await p.focus("#curve .h >> nth=0"); const before = await p.inputValue("#x1"); await p.keyboard.press("ArrowRight"); ok((await p.inputValue("#x1")) !== before, "handles move with arrow keys");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "palette") {
    console.log("\n# Palette");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/palette", errs); await p.waitForTimeout(1500);
    ok((await p.$$("#sw .swatch")).length === 6, "6 colours extracted from the sample image");
    const tabs = await p.$$eval("#exTabs button", (bs) => bs.map((x) => x.textContent));
    for (let i = 0; i < tabs.length; i++) { await p.click(`#exTabs button >> nth=${i}`); const t = await p.textContent("#exOut"); ok(t.trim().length > 20 && !/NaN|undefined/.test(t), `export "${tabs[i]}" generated`); }
    let f = await dl(p, "#aseBtn"); ok(f.buf.slice(0, 4).toString() === "ASEF", ".ase file has a valid header");
    f = await dl(p, "#gplBtn"); ok(f.buf.toString().startsWith("GIMP Palette"), ".gpl file valid");
    f = await dl(p, "#svgBtn"); ok(f.buf.toString().includes("<svg"), "SVG sheet valid");
    f = await dl(p, "#pngBtn"); ok(f.buf.slice(1, 4).toString() === "PNG" && f.size > 2000, "PNG sheet valid (" + f.size + " bytes)");
    const first = await p.textContent("#sw .swatch b");
    await p.click("[data-h=triad]"); await p.waitForTimeout(600); const tri = await p.textContent("#sw .swatch b");
    ok(tri !== first, "harmony builder replaces colours");
    await p.click("#undoBtn"); await p.waitForTimeout(400); ok((await p.textContent("#sw .swatch b")) === first, "undo restores the previous palette");
    await p.click("#redoBtn"); await p.waitForTimeout(400); ok((await p.textContent("#sw .swatch b")) === tri, "redo re-applies it");
    await p.keyboard.press("Control+z"); await p.waitForTimeout(400); ok((await p.textContent("#sw .swatch b")) === first, "Ctrl Z undoes");
    await p.fill("#palName", "Test"); await p.click("#palSave"); ok((await p.$$("#pals .pal")).length === 1, "palette saved");
    await p.reload(); await p.waitForTimeout(1500); ok((await p.$$("#pals .pal")).length === 1, "saved palette survives reload");
    await p.selectOption("#sim", "protan"); ok((await p.getAttribute(".stage", "data-sim")) === "protan", "colour-vision simulation applies");
    const input = await p.$("#drop + input[type=file]"); await input.setInputFiles(path.join(root, "og.jpg")); await p.waitForTimeout(1500);
    ok((await p.textContent("#srcName")) === "og.jpg", "uploading an image re-extracts the palette");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "holo") {
    console.log("\n# Holo Foil (software GPU — slow)");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/holo", errs);
    await p.waitForSelector("#status.off", { timeout: 240000 }); ok(true, "foil shader compiled and first frame rendered");
    const f = await dl(p, "#codeDl"); ok(f.buf.toString().includes("holospot") && f.name.endsWith(".html"), "embed page downloads");
    await p.click("[data-code=json]"); const j = JSON.parse(await p.textContent("#codeOut")); ok(j.eternldraftHolo, "settings JSON valid");
    await p.selectOption("#outSize", "1080"); const png = await dl(p, "#pngBtn"); ok(png.buf.slice(1, 4).toString() === "PNG" && png.size > 20000, `PNG still exported (${png.name}, ${Math.round(png.size / 1024)} KB)`);
    await p.click("[data-code=import]"); await p.fill("#importIn", JSON.stringify(j)); await p.click("#importBtn"); ok((await p.textContent(".toast")).includes("applied"), "settings import works");
    await p.click("[data-look=trading]"); ok((await p.getAttribute("[data-obj=card]", "aria-pressed")) === "true", "Look applies its object");
    await p.waitForSelector("#status.off", { timeout: 240000 }); ok(true, "Look rebuilt without errors");
    ok(!errs.filter((e) => !/GL Driver|parallel_shader/.test(e)).length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "lab") {
    console.log("\n# Geometry Lab");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/lab", errs); await p.waitForTimeout(2500);
    ok(await p.isVisible("canvas"), "lab canvas renders");
    const ids = await p.evaluate(() => { const m = {}; document.querySelectorAll("[id]").forEach((e) => (m[e.id] = (m[e.id] || 0) + 1)); return Object.keys(m).filter((k) => m[k] > 1); });
    ok(!ids.length, "no duplicate IDs" + (ids.length ? ": " + ids.join(",") : ""));
    ok((await p.getAttribute("a.suite", "href")) === "/", "link back to the studio");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }
  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  await b.close();
})();
