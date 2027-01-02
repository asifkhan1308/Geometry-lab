// Functional tests: clicks real controls, checks downloads, outputs, navigation, persistence, service worker.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const types = { ".onnx": "application/octet-stream", ".txt": "text/plain", ".mp4": "video/mp4", ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".wasm": "application/wasm" };
const root = path.resolve(process.argv[2] || path.join(__dirname, "..")), only = process.argv[3];
const resolve = (u) => { if (u.endsWith("/")) u += "index.html"; let f = path.join(root, decodeURIComponent(u)); if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html"; return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log("  ✓", m); } else { fail++; console.log("  ✗", m); } };
// serve the same headers Vercel would (vercel.json), so every test runs under the real CSP and policies
const VJ = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const vercelHeaders = (pn) => { const h = {}; for (const rule of VJ.headers || []) if (new RegExp("^" + rule.source + "$").test(pn)) for (const x of rule.headers) if (x.key.toLowerCase() !== "content-type") h[x.key] = x.value; return h; };
async function ctx(b, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ignoreHTTPSErrors: true, serviceWorkers: "allow", ...opts });
  await c.route(/^https?:\/\/site\.local\//, (r) => { const pn = new URL(r.request().url()).pathname, f = resolve(pn); if (!f) return r.fulfill({ status: 404, body: "nf" }); r.fulfill({ status: 200, headers: process.env.NOHDR ? {} : vercelHeaders(pn), body: fs.readFileSync(f), contentType: types[path.extname(f)] || "application/octet-stream" }); });
  await c.route(/^https?:\/\/(?!site\.local)/, (r) => r.abort());
  return c;
}
async function page(c, url, errs) { const p = await c.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); }); await p.goto(url, { waitUntil: "load" }); await p.waitForTimeout(1200); return p; }
async function dl(p, sel, timeout = 60000) { const [d] = await Promise.all([p.waitForEvent("download", { timeout }), p.click(sel)]); const f = await d.path(); return { name: d.suggestedFilename(), size: fs.statSync(f).size, buf: fs.readFileSync(f) }; }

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
    await p.keyboard.type("brand kit"); await p.keyboard.press("Enter"); await p.waitForURL(/\/brand/); ok(true, "typing + Enter navigates to Brand Kit");
    await p.waitForTimeout(800); await p.keyboard.press("g"); await p.keyboard.press("m"); await p.waitForURL(/\/motion/); ok(true, "G then M goes to Motion");
    await p.waitForTimeout(800); await p.keyboard.press("Shift+?"); ok(await p.isVisible(".sheet-box"), "? opens keyboard shortcuts"); await p.keyboard.press("Escape"); ok(!(await p.isVisible(".sheet-ovl")), "Escape closes the sheet");
    await p.keyboard.press("Shift+D"); ok((await p.getAttribute("html", "data-theme")) === "light", "⇧D switches appearance");
    await p.goto(B + "/"); await p.waitForTimeout(500);
    ok(await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!r || !!(await navigator.serviceWorker.ready.then(() => 1)); }), "service worker registers");
    await p.waitForTimeout(2500);
    const cached = await p.evaluate(async () => { const ks = await caches.keys(); if (!ks.length) return 0; const c = await caches.open(ks[0]); return (await c.keys()).length; });
    ok(cached >= 15, `service worker precached ${cached} files`);
    const mob = await c.newPage(); await mob.setViewportSize({ width: 390, height: 844 }); await mob.goto(B + "/holo"); await mob.waitForTimeout(800);
    await mob.click(".menu-btn"); ok(await mob.isVisible(".tools.open"), "mobile menu opens"); await mob.mouse.click(250, 30); await mob.waitForTimeout(100); ok(!(await mob.isVisible(".tools.open")), "mobile menu closes on outside tap");
    ok(await p.evaluate(async () => (await fetch("/manifest.webmanifest")).ok), "manifest is served");
    const home = await page(c, B + "/?for=video", errs); ok((await home.getAttribute("#rt-video", "aria-selected")) === "true", "?for=video opens the video-editor workflows");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "curves") {
    console.log("\n# Easing Curves");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/curves", errs);
    const tabs = await p.$$eval("#outTabs button", (bs) => bs.map((x) => x.textContent));
    for (let i = 0; i < tabs.length; i++) { await p.click(`#outTabs button >> nth=${i}`); const t = await p.textContent("#out"); ok(t.trim().length > 10, `Bezier output "${tabs[i]}" generated`); }
    ok((await p.textContent("#aeOut")).includes("%"), "After Effects influence values shown");
    await p.click("[data-mode=spring]"); await p.waitForTimeout(300);
    const st = await p.$$eval("#outTabs button", (bs) => bs.map((x) => x.textContent));
    for (let i = 0; i < st.length; i++) { await p.click(`#outTabs button >> nth=${i}`); const t = await p.textContent("#out"); ok(t.trim().length > 10 && !/NaN|undefined/.test(t), `Spring output "${st[i]}" generated`); }
    await p.fill("#libName", "Test spring"); await p.click("#libSave"); ok((await p.$$("#lib .pre")).length === 1, "curve saved to My curves");
    const f = await dl(p, "#libExport"); ok(JSON.parse(f.buf).curves.length === 1, "library export is valid JSON (" + f.name + ")");
    await p.reload(); await p.waitForTimeout(800); ok((await p.$$("#lib .pre")).length === 1, "saved curve survives reload");
    await p.goto(B + "/curves#b=0.9,0,0.1,1&d=900"); await p.reload(); await p.waitForTimeout(800);
    ok((await p.inputValue("#x1")) === "0.9" && (await p.inputValue("#dur")) === "900", "share link restores curve and duration");
    await p.click(".pre >> nth=3"); ok((await p.getAttribute(".pre >> nth=3", "aria-pressed")) !== null, "preset click applies");
    await p.focus("#curve .h >> nth=0"); const before = await p.inputValue("#x1"); await p.keyboard.press("ArrowRight"); ok((await p.inputValue("#x1")) !== before, "handles move with arrow keys");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "motion") {
    console.log("\n# Motion Studio");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/motion", errs);
    ok((await p.$$(".tcard")).length >= 30, `template gallery shows ${(await p.$$(".tcard")).length} templates`);
    await p.click(".chip[data-cat=Logo]"); ok((await p.$$(".tcard")).length === 26, "category filter narrows the gallery");
    await p.click(".chip[data-cat=All]"); await p.click(".tcard[data-tpl=lowerthird]"); await p.fill("#txt", "Jane Doe"); await p.fill("#sub", "Director");
    ok((await p.textContent("#srcBadge")).includes("Lower third"), "picking a template updates the preview");
    await p.selectOption("#bgmode", "none"); await p.fill("#dur", "1"); await p.dispatchEvent("#dur", "input");
    await p.click("[data-export=webma]"); let f = await dl(p, "#exGo");
    ok(f.buf.readUInt32BE(0) === 0x1a45dfa3 && f.size > 5000, `transparent WebM exported (${f.name}, ${Math.round(f.size / 1024)} KB)`);
    const alpha = await p.evaluate(async (b64) => { const M = await import("/vendor/mediabunny/mediabunny.min.mjs"); const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); const inp = new M.Input({ source: new M.BufferSource(bytes), formats: M.ALL_FORMATS }); const t = await inp.getPrimaryVideoTrack(); const sink = new M.CanvasSink(t, { alpha: true }); const w = await sink.getCanvas(0.5); const d = w.canvas.getContext("2d").getImageData(0, 0, 2, 2).data; return d[3]; }, f.buf.toString("base64"));
    ok(alpha < 16, "WebM decodes with a transparent background (corner alpha " + alpha + ")");
    await p.click("[data-close]");
    await p.click("[data-export=mp4]"); f = await dl(p, "#exGo"); ok(f.buf.slice(4, 8).toString() === "ftyp", `MP4 exported (${Math.round(f.size / 1024)} KB)`); await p.click("[data-close]");
    await p.click("[data-export=gif]"); f = await dl(p, "#exGo"); ok(f.buf.slice(0, 3).toString() === "GIF", `GIF exported (${Math.round(f.size / 1024)} KB)`); await p.click("[data-close]");
    await p.click("[data-export=pack]"); f = await dl(p, "#exGo"); const zipNames = f.buf.toString("latin1"); ok(f.buf.readUInt32LE(0) === 0x04034b50 && zipNames.includes("embed.html") && zipNames.includes(".webm") && zipNames.includes(".mp4"), "web pack ZIP has WebM, MP4, poster and embed.html"); await p.click("[data-close]");
    ok((await p.textContent("#embed")).includes("<video"), "embed code generated");
    const lot = { v: "5.7.4", fr: 30, ip: 0, op: 30, w: 200, h: 200, nm: "t", ddd: 0, assets: [], layers: [{ ddd: 0, ind: 1, ty: 4, nm: "c", sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 1, k: [{ t: 0, s: [0], i: { x: [0.5], y: [1] }, o: { x: [0.5], y: [0] } }, { t: 30, s: [360] }] }, p: { a: 0, k: [100, 100, 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, shapes: [{ ty: "rc", d: 1, s: { a: 0, k: [80, 80] }, p: { a: 0, k: [0, 0] }, r: { a: 0, k: 10 }, nm: "r" }, { ty: "fl", c: { a: 0, k: [0.04, 0.52, 1, 1] }, o: { a: 0, k: 100 }, r: 1, nm: "f" }], ip: 0, op: 30, st: 0, bm: 0 }] };
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#tbImport")]); await fc.setFiles({ name: "spin.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lot)) });
    await p.waitForFunction(() => !document.querySelector("#srcOpts").hidden, null, { timeout: 20000 }); ok((await p.textContent("#srcBadge")).includes("Lottie"), "After Effects Lottie JSON imports");
    await p.click("[data-export=webma]"); f = await dl(p, "#exGo"); ok(f.size > 1000 && f.name.includes("200x200"), `Lottie re-exported as WebM at its own size (${f.name})`); await p.click("[data-close]");
    await p.click("#srcClose"); await p.reload(); await p.waitForTimeout(800); ok((await p.inputValue("#txt")) === "Jane Doe", "text and template survive reload");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "mockup") {
    console.log("\n# Mockup Studio");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/mockup", errs); await p.waitForTimeout(2500);
    ok((await p.$$("#dgrid .tcard")).length === 13, "13 mockups listed");
    const thumbsPainted = await p.$$eval("#dgrid canvas", (cs) => cs.filter((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 40) if (d[i] > 0) n++; return n > 50; }).length);
    ok(thumbsPainted === 13, `every mockup thumbnail rendered in 3D (${thumbsPainted}/13)`);
    const design = await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 800; c.height = 2400; const x = c.getContext("2d"); x.fillStyle = "#ff0000"; x.fillRect(0, 0, 800, 1200); x.fillStyle = "#00ff00"; x.fillRect(0, 1200, 800, 1200); const b = await new Promise((r) => c.toBlob(r)); const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (const v of a) s += String.fromCharCode(v); return btoa(s); });
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#designDrop")]); await fc.setFiles({ name: "Landing Page.png", mimeType: "image/png", buffer: Buffer.from(design, "base64") });
    await p.waitForFunction(() => !document.querySelector("#designClear").hidden, null, { timeout: 10000 });
    ok(!(await p.isHidden("#tallNote")), "a long screenshot is detected");
    await p.selectOption("#anim", "none"); await p.click("[data-cam=front]"); await p.waitForTimeout(400);
    const red = await p.evaluate(() => { const cv = document.querySelector("#cv"), c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; const x = c.getContext("2d"); x.drawImage(cv, 0, 0); const d = x.getImageData(cv.width / 2 - 5, cv.height / 2 - 5, 10, 10).data; return [d[0], d[1], d[2]]; });
    ok(red[0] > 150 && red[1] < 90, "the design appears on the phone screen (centre pixel " + red.join(",") + ")");
    let f = await dl(p, "[data-ex=png]"); ok(f.buf.readUInt32BE(0) === 0x89504e47 && f.buf.readUInt32BE(16) === 1600 && f.name.startsWith("landing-page-phone"), `PNG exported at 1600 px (${f.name}, ${Math.round(f.size / 1024)} KB)`);
    await p.selectOption("#bg", "none"); await p.waitForTimeout(200);
    f = await dl(p, "[data-ex=png2]"); ok(f.buf.readUInt32BE(16) === 3200 && f.buf[25] === 6, "2× PNG is 3200 px with an alpha channel");
    const corner = await p.evaluate(async () => { const c = document.querySelector("#cv"); const x = document.createElement("canvas"); x.width = c.width; x.height = c.height; const g = x.getContext("2d"); g.drawImage(c, 0, 0); return g.getImageData(2, 2, 1, 1).data[3]; });
    ok(corner === 0, "transparent background leaves the corners empty");
    await p.selectOption("#anim", "turntable"); await p.fill("#dur", "2"); await p.dispatchEvent("#dur", "input");
    f = await dl(p, "[data-ex=webm]"); ok(f.buf.readUInt32BE(0) === 0x1a45dfa3 && f.size > 5000, `turntable WebM exported (${f.name}, ${Math.round(f.size / 1024)} KB)`);
    await p.selectOption("#bg", "studio");
    f = await dl(p, "[data-ex=mp4]"); ok(f.buf.slice(4, 8).toString() === "ftyp", `turntable MP4 exported (${Math.round(f.size / 1024)} KB)`);
    f = await dl(p, "[data-ex=gif]"); ok(f.buf.slice(0, 3).toString() === "GIF", `GIF exported (${Math.round(f.size / 1024)} KB)`);
    f = await dl(p, "[data-ex=all]"); const names = f.buf.toString("latin1"); ok(f.buf.readUInt32LE(0) === 0x04034b50 && ["phone", "laptop", "mug", "billboard", "cards"].every((n) => names.includes(`landing-page-${n}.png`)), `ZIP of every mockup (${Math.round(f.size / 1024)} KB)`);
    await p.click('#dgrid [data-dev="mug"]'); await p.click("#finish [data-fin=gold]"); await p.selectOption("#light", "dramatic"); await p.waitForTimeout(300);
    ok((await p.textContent("#badge")) === "Mug", "picking a mockup switches the scene");
    await p.keyboard.press("ArrowRight"); ok((await p.textContent("#badge")) === "Book", "→ goes to the next mockup");
    await p.reload(); await p.waitForFunction(() => !document.querySelector("#designClear").hidden, null, { timeout: 10000 }).catch(() => {});
    const rl = [await p.textContent("#badge"), await p.inputValue("#light"), await p.isHidden("#designClear")];
    ok(rl[0] === "Book" && rl[1] === "dramatic" && !rl[2], "mockup, settings and design survive reload (" + rl.join(", ") + ")");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "media") {
    console.log("\n# Media Toolkit");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/media", errs); await p.waitForTimeout(800);
    const mk = (w, h, col, type, q) => p.evaluate(async ([w, h, col, type, q]) => { const c = new OffscreenCanvas(w, h), x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, col); g.addColorStop(1, "#ffffff"); x.fillStyle = g; x.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i * 37 % 360} 70% 50%)`; x.fillRect((i * 97) % w, (i * 53) % h, 40, 40); } const b = await c.convertToBlob({ type, quality: q }); const a = new Uint8Array(await b.arrayBuffer()); let s = ""; for (const v of a) s += String.fromCharCode(v); return btoa(s); }, [w, h, col, type, q]);
    const imgs = [{ name: "Holiday Photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from(await mk(4000, 3000, "#0a84ff", "image/jpeg", 0.95), "base64") },
      { name: "screenshot.png", mimeType: "image/png", buffer: Buffer.from(await mk(1600, 1000, "#ff375f", "image/png"), "base64") },
      { name: "banner.webp", mimeType: "image/webp", buffer: Buffer.from(await mk(3000, 1000, "#30d158", "image/webp", 0.9), "base64") }];
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#imgAdd")]); await fc.setFiles(imgs);
    await p.waitForFunction(() => !document.querySelector("#zipAll").disabled, null, { timeout: 30000 });
    ok((await p.$$("#ilist .mcard")).length === 3, "three images added in one go");
    const info = await p.textContent("#ilist");
    ok(info.includes("→ 2048×1536") && info.includes("WEBP"), "default: WebP, longest side 2048 px");
    ok((await p.textContent("#imgStatus")).includes("smaller"), "status reports the saving: " + (await p.textContent("#imgStatus")));
    let f = await dl(p, "#zipAll"); const zn = f.buf.toString("latin1"); ok(f.buf.readUInt32LE(0) === 0x04034b50 && zn.includes("holiday-photo-2048x1536.webp") && zn.includes("banner-2048x683.webp"), `ZIP of all results (${Math.round(f.size / 1024)} KB)`);
    await p.selectOption("#imgFmt", "jpg"); await p.fill("#imgTarget", "150"); await p.waitForTimeout(400);
    await p.waitForFunction(() => !document.querySelector("#imgStatus").textContent.startsWith("Processing"), null, { timeout: 60000 });
    f = await dl(p, '#ilist [data-dl]'); ok(f.buf[0] === 0xff && f.buf[1] === 0xd8 && f.size <= 150 * 1000, `target size: JPG under 150 KB (${Math.round(f.size / 1000)} KB)`);
    await p.fill("#imgTarget", ""); await p.selectOption("#imgResize", "social"); await p.selectOption("#imgPreset", "story"); await p.waitForTimeout(400);
    await p.waitForFunction(() => !document.querySelector("#imgStatus").textContent.startsWith("Processing"), null, { timeout: 60000 });
    ok((await p.textContent("#ilist")).split("1080×1920").length === 4, "social crop: every image becomes 1080×1920");
    f = await dl(p, "#socialPack"); ok((f.buf.toString("latin1").match(/\.jpg/g) || []).length >= 28, `every social size in one ZIP (${f.name})`);
    await p.selectOption("#imgResize", "exact"); await p.fill("#imgW", "500"); await p.fill("#imgH", "500"); await p.selectOption("#imgFmt", "png"); await p.waitForTimeout(400);
    await p.waitForFunction(() => !document.querySelector("#imgStatus").textContent.startsWith("Processing"), null, { timeout: 60000 });
    f = await dl(p, '#ilist [data-dl]'); ok(f.buf.readUInt32BE(16) === 500 && f.buf.readUInt32BE(20) === 500, "exact size PNG is 500×500");
    ok(!(await p.isHidden("#cmp")) && (await p.getAttribute("#cmpB", "src")).startsWith("blob:"), "before / after compare shows the result");

    // ---- video
    const tmp = path.join(require("os").tmpdir(), "ed-media-test.mp4");
    let haveVideo = false;
    try { require("child_process").execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", tmp]); haveVideo = true; } catch { console.log("  (ffmpeg not found — video checks skipped)"); }
    if (haveVideo) {
      await p.click('#modeSeg [data-mode="video"]');
      const [vc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#vidAdd")]); await vc.setFiles(tmp);
      await p.waitForFunction(() => /fps/.test(document.querySelector("#vmeta").textContent), null, { timeout: 15000 });
      ok((await p.textContent("#vmeta")).includes("1280×720") && (await p.textContent("#vmeta")).includes("AAC"), "video opened: " + (await p.textContent("#vmeta")).split("·").slice(0, 4).join("·"));
      await p.fill("#tA", "0.5"); await p.dispatchEvent("#tA", "input"); await p.fill("#tB", "2.5"); await p.dispatchEvent("#tB", "input");
      ok((await p.textContent("#tLen")).startsWith("2.00"), "trim selects 2 seconds");
      await p.click('#vAct [data-act="compress"]'); await p.selectOption("#vRes", "480"); await p.selectOption("#vAspect", "9:16");
      f = await dl(p, "#vGo"); ok(f.buf.slice(4, 8).toString() === "ftyp", `MP4 compressed + cropped to 9:16 (${f.name}, ${Math.round(f.size / 1024)} KB)`);
      ok(f.name.includes("406x720"), "9:16 crop of 720p footage is 406×720 (never upscaled past the source)");
      await p.selectOption("#vFmt", "webm"); await p.selectOption("#vAspect", "orig"); await p.fill("#vTarget", "1"); await p.dispatchEvent("#vTarget", "input");
      f = await dl(p, "#vGo"); ok(f.buf.readUInt32BE(0) === 0x1a45dfa3 && f.size < 1.3e6, `WebM to a 1 MB target (${Math.round(f.size / 1024)} KB)`);
      await p.click('#vAct [data-act="gif"]'); f = await dl(p, "#vGo"); ok(f.buf.slice(0, 3).toString() === "GIF", `GIF made (${f.name}, ${Math.round(f.size / 1024)} KB)`);
      await p.click('#vAct [data-act="frames"]'); await p.fill("#fEvery", "1"); await p.dispatchEvent("#fEvery", "input");
      f = await dl(p, "#vGo"); ok((f.buf.toString("latin1").match(/\.png/g) || []).length === 6, `frames every second → ZIP of 3 PNGs (${f.name})`);
      await p.click('#vAct [data-act="audio"]'); await p.selectOption("#aFmt", "wav");
      f = await dl(p, "#vGo"); ok(f.buf.slice(0, 4).toString() === "RIFF" && f.buf.slice(8, 12).toString() === "WAVE", `audio extracted as WAV (${Math.round(f.size / 1024)} KB)`);
      await p.click('#vAct [data-act="frames"]'); f = await dl(p, "#grabFrame"); ok(f.buf.readUInt32BE(0) === 0x89504e47 && f.buf.readUInt32BE(16) === 1280, "current frame saved as 1280 px PNG");
      fs.unlinkSync(tmp);
    }
    await p.reload(); await p.waitForTimeout(600);
    ok((await p.inputValue("#imgFmt")) === "png" && (await p.inputValue("#vFmt")) === "webm", "settings survive reload");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "cutout") {
    console.log("\n# Background Remover");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/remove-bg", errs); await p.evaluate(() => localStorage.removeItem("ed-bg-v1")); await p.reload(); await p.waitForTimeout(600);
    ok(await p.isVisible("#drop") && await p.isHidden("#work"), "empty state with a drop zone");
    const mk = (hue) => p.evaluate((hue) => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 0, 600); g.addColorStop(0, "#e8e8ea"); g.addColorStop(1, "#cfd0d4"); x.fillStyle = g; x.fillRect(0, 0, 800, 600); const r = x.createRadialGradient(360, 260, 20, 400, 300, 170); r.addColorStop(0, `hsl(${hue} 90% 68%)`); r.addColorStop(1, `hsl(${hue} 100% 32%)`); x.fillStyle = r; x.beginPath(); x.arc(400, 300, 170, 0, 7); x.fill(); return c.toDataURL("image/png").split(",")[1]; }, hue);
    const idle = () => p.waitForFunction(() => document.querySelectorAll("#flist li").length && !/Working/.test(document.querySelector("#flist").textContent), null, { timeout: 120000 });
    const px = (fx, fy) => p.evaluate(([fx, fy]) => { const v = document.querySelector("#view"); return [...v.getContext("2d").getImageData(Math.round(fx * (v.width - 1)), Math.round(fy * (v.height - 1)), 1, 1).data]; }, [fx, fy]);
    await p.setInputFiles("#fileIn", { name: "ball.png", mimeType: "image/png", buffer: Buffer.from(await mk(355), "base64") }); await idle(); await p.waitForTimeout(400);
    ok((await px(0.5, 0.5))[3] === 255 && (await px(0.03, 0.03))[3] === 0, "AI keeps the subject and clears the background");
    let f = await dl(p, "#dlBtn"); const ihdr = f.buf.subarray(16, 26);
    ok(f.name === "ball-cutout.png" && f.buf.readUInt32BE(0) === 0x89504e47 && ihdr.readUInt32BE(0) === 800 && ihdr.readUInt32BE(4) === 600 && ihdr[9] === 6, `transparent RGBA PNG at full size (${f.name})`);
    await p.click('#crops [data-v="subject"]'); await p.waitForTimeout(300); const d1 = (await p.textContent("#dims")).match(/(\d+) × (\d+)/);
    ok(+d1[1] < 450 && +d1[1] > 340 && Math.abs(d1[1] - d1[2]) < 6, `Fit trims to the subject (${d1[0]})`);
    await p.click('#crops [data-v="9:16"]'); await p.waitForTimeout(300); const d2 = (await p.textContent("#dims")).match(/(\d+) × (\d+)/); ok(Math.abs(d2[1] / d2[2] - 9 / 16) < 0.01, `9:16 story canvas (${d2[0]})`);
    await p.click('#crops [data-v="original"]'); await p.click('#bgTypes [data-v="colour"]'); await p.click('#swatches [data-c="#000000"]'); await p.waitForTimeout(300);
    const bgpx = await px(0.03, 0.03); ok(bgpx[3] === 255 && bgpx[0] < 5 && bgpx[1] < 5, "solid background colour behind the subject");
    await p.selectOption("#fmt", "jpg"); f = await dl(p, "#dlBtn"); ok(f.name.endsWith(".jpg") && f.buf[0] === 0xff && f.buf[1] === 0xd8, "JPG export");
    await p.selectOption("#fmt", "png"); await p.click('#bgTypes [data-v="none"]');
    f = await dl(p, "#maskBtn"); ok(f.name === "ball-mask.png" && f.buf.readUInt32BE(0) === 0x89504e47 && f.buf.readUInt32BE(16) === 800 && f.buf.readUInt32BE(20) === 600, "mask exports as a full-size PNG");
    // erase brush + undo
    await p.click('#brushes [data-v="erase"]'); await p.$eval("#bsize", (e) => { e.value = "120"; e.dispatchEvent(new Event("input")); });
    const bx = await p.locator("#view").boundingBox(); await p.mouse.move(bx.x + bx.width * 0.4, bx.y + bx.height * 0.5); await p.mouse.down(); await p.mouse.move(bx.x + bx.width * 0.6, bx.y + bx.height * 0.5, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400);
    ok((await px(0.5, 0.5))[3] === 0, "Erase brush removes part of the subject");
    await p.keyboard.press("Control+z"); await p.waitForTimeout(400); ok((await px(0.5, 0.5))[3] === 255 && await p.isDisabled("#undo"), "⌘Z undoes the stroke");
    await p.click('#brushes [data-v="off"]');
    await p.check("#outline"); await p.click('#shadows [data-v="soft"]'); await p.waitForTimeout(400); ok((await px(0.5, 0.5))[3] === 255, "sticker outline and shadow render");
    await p.uncheck("#outline"); await p.click('#shadows [data-v="none"]');
    // batch
    await p.setInputFiles("#fileIn", [{ name: "green.png", mimeType: "image/png", buffer: Buffer.from(await mk(130), "base64") }, { name: "blue.png", mimeType: "image/png", buffer: Buffer.from(await mk(220), "base64") }]);
    await p.waitForFunction(() => document.querySelectorAll("#flist li").length === 3, null, { timeout: 30000 }); await idle();
    ok(await p.isVisible("#zipBtn"), "batch: three photos listed with a ZIP button");
    f = await dl(p, "#zipBtn", 120000); const zs = f.buf.toString("latin1"); ok(["ball-cutout.png", "green-cutout.png", "blue-cutout.png"].every((n) => zs.includes(n)), "ZIP holds every cut-out");
    // people model on the sample portrait
    await p.click("#clearAll"); await p.click("#sample"); await p.waitForFunction(() => /People model/.test(document.querySelector("#check").textContent), null, { timeout: 120000 }); await p.waitForTimeout(400);
    ok((await px(0.5, 0.55))[3] === 255 && (await px(0.04, 0.2))[3] === 0, "People model cuts out the sample portrait");
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem("ed-bg-v1")).model === "modnet"), "model choice is remembered");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "upscale") {
    console.log("\n# Image Upscaler");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/upscale", errs); await p.evaluate(() => localStorage.removeItem("ed-up-v1")); await p.reload(); await p.waitForTimeout(600);
    ok(await p.isVisible("#drop") && await p.isHidden("#work"), "empty state with a drop zone");
    ok((await p.$$eval("#models button", (x) => x.map((b) => b.textContent))).join() === "Photo,Smooth,Art", "three AI models");
    const mk = () => p.evaluate(() => { const c = document.createElement("canvas"); c.width = 200; c.height = 150; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 200, 150);
      x.fillStyle = "#d22"; x.fillRect(20, 20, 60, 60); x.fillStyle = "#123"; x.font = "bold 28px sans-serif"; x.fillText("Hi 4x", 95, 70); x.strokeStyle = "#06c"; x.lineWidth = 3; x.beginPath(); x.arc(150, 110, 25, 0, 7); x.stroke();
      return c.toDataURL("image/png").split(",")[1]; });
    const done = (m = "Photo") => p.waitForFunction((m) => new RegExp(m + " model").test(document.querySelector("#check").textContent), m, { timeout: 180000 });
    await p.click('#models [data-v="art"]'); await p.waitForTimeout(100);
    await p.setInputFiles("#fileIn", { name: "logo.png", mimeType: "image/png", buffer: Buffer.from(await mk(), "base64") });
    ok(await p.waitForSelector("#busy", { state: "visible", timeout: 10000 }).then(() => true, () => false), "progress shows while upscaling"); await done("Art");
    ok(/200 × 150 → 800 × 600/.test(await p.textContent("#dims")), "4× by default (200 × 150 → 800 × 600)");
    let f = await dl(p, "#dlBtn"); ok(f.name === "logo-4x.png" && f.buf.readUInt32BE(0) === 0x89504e47 && f.buf.readUInt32BE(16) === 800 && f.buf.readUInt32BE(20) === 600, `downloads a 4× PNG (${f.name})`);
    // the AI result must match the source colours and be sharper than a plain resize
    const q = await p.evaluate(() => { const a = document.querySelector("#afterSlot canvas"), x = a.getContext("2d"), red = x.getImageData(200, 200, 1, 1).data, wh = x.getImageData(10, 590, 1, 1).data;
      const row = x.getImageData(60, 160, 120, 1).data; let jump = 0; for (let i = 4; i < row.length; i += 4) jump = Math.max(jump, Math.abs(row[i + 1] - row[i - 3]));
      const c = document.createElement("canvas"); c.width = 800; c.height = 600; const y = c.getContext("2d"); y.imageSmoothingQuality = "high"; y.drawImage(document.querySelector("#before"), 0, 0, 800, 600);
      const r2 = y.getImageData(60, 160, 120, 1).data; let j2 = 0; for (let i = 4; i < r2.length; i += 4) j2 = Math.max(j2, Math.abs(r2[i + 1] - r2[i - 3]));
      return { red: [...red], wh: [...wh], jump, j2 }; });
    ok(q.red[0] > 180 && q.red[1] < 70 && q.wh[0] > 235 && q.wh[2] > 235, `colours survive tiling (red ${q.red.slice(0, 3)}, white ${q.wh.slice(0, 3)})`);
    ok(q.jump > q.j2 * 1.15, `edges sharper than a plain resize (max step ${q.jump} vs ${q.j2})`);
    await p.click('#scales [data-v="2"]'); await p.waitForTimeout(200);
    ok(/→ 400 × 300/.test(await p.textContent("#dims")), "2× changes the output size without re-running");
    await p.selectOption("#fmt", "jpg"); f = await dl(p, "#dlBtn"); ok(f.name === "logo-2x.jpg" && f.buf[0] === 0xff && f.buf[1] === 0xd8, "JPG export");
    await p.selectOption("#fmt", "webp"); f = await dl(p, "#dlBtn"); ok(f.name === "logo-2x.webp" && f.buf.subarray(8, 12).toString() === "WEBP", "WebP export");
    await p.click('#views [data-v="before"]'); ok(await p.$eval("#viewBox", (v) => v.dataset.view === "before" && getComputedStyle(v.querySelector(".upafter")).display === "none"), "Before view hides the result");
    await p.click('#views [data-v="wipe"]'); await p.fill("#cut", "30"); await p.dispatchEvent("#cut", "input");
    ok(await p.$eval("#viewBox", (v) => v.style.getPropertyValue("--cut") === "30%"), "compare slider moves the cut");
    await p.click("#oneBtn"); await p.waitForTimeout(100); ok(/100%/.test(await p.textContent("#zoomV")), "100% zoom shows real pixels");
    await p.keyboard.press("0"); ok(/Fit|100%/.test(await p.textContent("#zoomV")) && await p.$eval("#viewBox", (v) => !v.classList.contains("zoomed")), "0 fits again");
    // a transparent PNG keeps its alpha
    await p.evaluate(() => document.querySelector("#addMore").click()).catch(() => {});
    const tp = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 64; c.height = 64; const x = c.getContext("2d"); x.fillStyle = "#0a0"; x.beginPath(); x.arc(32, 32, 20, 0, 7); x.fill(); return c.toDataURL("image/png").split(",")[1]; });
    await p.selectOption("#fmt", "png"); await p.setInputFiles("#fileIn", { name: "dot.png", mimeType: "image/png", buffer: Buffer.from(tp, "base64") });
    await p.click('#flist li:nth-child(2)'); await done("Art");
    const al = await p.evaluate(() => { const x = document.querySelector("#afterSlot canvas").getContext("2d"); return [x.getImageData(4, 4, 1, 1).data[3], x.getImageData(128, 128, 1, 1).data[3]]; });
    ok(al[0] === 0 && al[1] === 255, `transparent PNG keeps its transparency (${al})`);
    ok(/2 images · 2 done/.test(await p.textContent("#total")) && await p.isVisible("#zipBtn"), "batch list counts finished images");
    f = await dl(p, "#zipBtn", 60000); ok(f.name === "upscaled-2x.zip" && f.buf.readUInt32LE(0) === 0x04034b50 && f.buf.includes("logo-2x.png") && f.buf.includes("dot-2x.png"), "batch ZIP holds every result");
    // switching model re-runs, and Stop / Resume work
    await p.click('#models [data-v="photo"]'); await p.click("#flist li:nth-child(1)"); await done("Photo"); ok(true, "switching model re-runs with the Photo model");
    // a large image keeps the queue busy long enough to stop it, however fast the engine is
    const big = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 1600; c.height = 1200; const x = c.getContext("2d"); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i * 37 % 360},70%,50%)`; x.fillRect((i * 97) % 1600, (i * 53) % 1200, 24, 24); } return c.toDataURL("image/png").split(",")[1]; });
    await p.setInputFiles("#fileIn", { name: "big.png", mimeType: "image/png", buffer: Buffer.from(big, "base64") }); await p.click("#flist li:nth-child(3)");
    await p.waitForSelector("#busy", { state: "visible", timeout: 10000 });
    await p.click("#cancelBtn"); await p.waitForTimeout(300); ok(/Stopped/.test(await p.textContent("#busyT")) && (await p.textContent("#cancelBtn")) === "Resume", "Stop halts the queue");
    await p.click("#cancelBtn"); await done("Photo"); ok(true, "Resume finishes with the Photo model");
    ok(/(CPU|GPU) · /.test(await p.textContent("#engineNote")) && /s per tile/.test(await p.textContent("#engineNote")), "engine note reports the device and speed");
    await p.click("#clearAll"); ok(await p.isVisible("#drop"), "Clear returns to the empty state");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.join(" | ") : "")); await c.close();
  }

  if (!only || only === "social") {
    console.log("\n# Social Resizer");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/social", errs); await p.evaluate(() => localStorage.removeItem("ed-social-v1")); await p.reload(); await p.waitForTimeout(600);
    ok(await p.isVisible("#drop") && await p.isHidden("#work"), "empty state with a drop zone");
    ok((await p.$$eval(".srchip", (x) => x.length)) === 21 && (await p.$$eval('.srchip[aria-pressed="true"]', (x) => x.length)) === 7, "21 presets, 7 popular ones on");
    // a wide test image: plain grey with one bright red subject on the right third
    const mk = (w, h, sx) => p.evaluate(([w, h, sx]) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.fillStyle = "#9a9a9a"; x.fillRect(0, 0, w, h);
      x.fillStyle = "#e01010"; x.beginPath(); x.arc(w * sx, h * 0.5, h * 0.18, 0, 7); x.fill(); x.fillStyle = "#fff"; x.fillRect(w * sx - h * 0.05, h * 0.45, h * 0.1, h * 0.1); return c.toDataURL("image/png").split(",")[1]; }, [w, h, sx]);
    await p.setInputFiles("#fileIn", { name: "Wide Shot.png", mimeType: "image/png", buffer: Buffer.from(await mk(2400, 1000, 0.78), "base64") }); await p.waitForSelector("#cards canvas"); await p.waitForTimeout(400); await p.uncheck("#safe");
    ok((await p.$$eval("#cards .srcard", (x) => x.length)) === 7, "one card per chosen size");
    let f = await dl(p, '.srcard[data-id="ig-story"] [data-a="dl"]');
    ok(f.name === "wide-shot-instagram-story-reel-1080x1920.jpg" && f.buf[0] === 0xff && f.buf[1] === 0xd8, `card download is a named JPG (${f.name})`);
    // smart crop: the red subject must be centred-ish in the tall story crop
    const red = (id) => p.evaluate((id) => { const v = document.querySelector(`.srcard[data-id="${id}"] canvas`), x = v.getContext("2d"), d = x.getImageData(0, 0, v.width, v.height).data; let sx = 0, n = 0;
      for (let y = 0; y < v.height; y += 2) for (let i = 0; i < v.width; i += 2) { const k = (y * v.width + i) * 4; if (d[k] > 180 && d[k + 1] < 80) { sx += i; n++; } } return n ? sx / n / v.width : -1; }, id);
    const r1 = await red("ig-story"); ok(r1 > 0.3 && r1 < 0.7, `smart crop keeps the subject in the story frame (x ${r1.toFixed(2)})`);
    await p.click('#focusModes [data-v="point"]'); await p.waitForTimeout(150); const fig = await p.$("#srcImg"), bb = await fig.boundingBox();
    await p.mouse.click(bb.x + bb.width * 0.05, bb.y + bb.height / 2); await p.waitForTimeout(200);
    ok((await red("ig-story")) === -1, "a focus point on the left moves every crop there");
    await p.click('#focusModes [data-v="smart"]'); await p.waitForTimeout(150);
    // drag a card to reframe it, then reset
    const cv = await p.$('.srcard[data-id="ig-square"] canvas'), cb = await cv.boundingBox(); const before = await red("ig-square");
    await p.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await p.mouse.down(); await p.mouse.move(cb.x + cb.width / 2 + 60, cb.y + cb.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150);
    const after = await red("ig-square"); ok(after > before + 0.1 && await p.isVisible('.srcard[data-id="ig-square"] [data-a="reset"]'), `dragging reframes one card (${before.toFixed(2)} → ${after.toFixed(2)})`);
    await p.focus('.srcard[data-id="ig-square"] canvas'); await p.keyboard.press("0"); await p.waitForTimeout(150);
    ok(Math.abs((await red("ig-square")) - before) < 0.02 && await p.isHidden('.srcard[data-id="ig-square"] [data-a="reset"]'), "0 resets the card to the smart crop");
    await p.keyboard.press("+"); await p.waitForTimeout(150); ok(await p.isVisible('.srcard[data-id="ig-square"] [data-a="reset"]'), "+ zooms the focused card");
    // presets + custom
    await p.click('.srchip[data-id="yt-banner"]'); await p.waitForTimeout(150); ok(await p.isVisible('.srcard[data-id="yt-banner"]'), "turning on a preset adds its card");
    await p.fill("#cw", "1000"); await p.fill("#ch", "400"); await p.fill("#cname", "Email header"); await p.click("#cadd"); await p.waitForTimeout(150);
    ok(await p.isVisible('.srcard[data-id="c-1000x400"]') && /Email header/.test(await p.textContent('.srcard[data-id="c-1000x400"]')), "custom sizes become cards");
    ok(await p.isVisible('.srcard[data-id="yt-banner"] .srwarn a'), "warns when a size enlarges the photo, linking to the upscaler");
    // fit modes
    await p.click('#fits [data-v="colour"]'); await p.click('#swatches [data-c="#000000"]'); await p.waitForTimeout(200);
    const corner = await p.evaluate(() => { const v = document.querySelector('.srcard[data-id="ig-story"] canvas'); return [...v.getContext("2d").getImageData(v.width / 2, 2, 1, 1).data]; });
    ok(corner[0] < 10 && corner[1] < 10, `Fit · colour fills around the image (${corner.slice(0, 3)})`);
    await p.click('#fits [data-v="blur"]'); await p.waitForTimeout(200); ok(await p.isVisible("#padRow") && await p.isHidden("#colRow"), "Fit · blur shows margin, hides colours");
    await p.click('#fits [data-v="crop"]');
    // safe zones never reach the export
    const sp = () => p.evaluate(() => { const v = document.querySelector('.srcard[data-id="ig-story"] canvas'), d = v.getContext("2d").getImageData(v.width / 2, Math.round(v.height * 0.05), 1, 1).data; return d[0] - d[2]; });
    await p.locator("body").click({ position: { x: 5, y: 300 } }); const s1 = await sp(); await p.keyboard.press("s"); await p.waitForTimeout(150); const s2 = await sp(); ok(s2 > s1 + 8, `S toggles the safe-zone overlay (${s1} → ${s2})`);
    // ZIP of everything, PNG
    await p.selectOption("#fmt", "png"); ok(await p.isHidden("#qRow"), "PNG hides quality");
    f = await dl(p, "#zipBtn", 60000); ok(f.name === "wide-shot-sizes.zip" && f.buf.readUInt32LE(0) === 0x04034b50, `ZIP downloads (${f.name}, ${(f.size / 1e6).toFixed(1)} MB)`);
    const names = []; for (let i = 0; i < f.buf.length - 30; ) { if (f.buf.readUInt32LE(i) !== 0x04034b50) break; const nl = f.buf.readUInt16LE(i + 26), xl = f.buf.readUInt16LE(i + 28), sz = f.buf.readUInt32LE(i + 18), nm = f.buf.subarray(i + 30, i + 30 + nl).toString(); names.push(nm);
      if (nm.includes("youtube-channel-banner")) { const d = f.buf.subarray(i + 30 + nl + xl); ok(d.readUInt32BE(16) === 2560 && d.readUInt32BE(20) === 1440, "banner is exported at full 2560 × 1440"); } i += 30 + nl + xl + sz; }
    ok(names.length === 9 && names.every((n) => n.endsWith(".png")) && names.includes("wide-shot-email-header-1000x400.png".replace("email-header", "custom-email-header")), `ZIP has all 9 sizes (${names.length})`);
    // two images → a folder each
    await p.setInputFiles("#fileIn", { name: "tall.png", mimeType: "image/png", buffer: Buffer.from(await mk(800, 1600, 0.5), "base64") }); await p.waitForTimeout(400);
    ok(await p.isVisible("#files") && (await p.$$eval("#flist li", (x) => x.length)) === 2, "a second image joins the list");
    f = await dl(p, "#zipBtn", 60000); ok(f.name === "social-sizes.zip" && f.buf.includes("wide-shot/") && f.buf.includes("tall/"), "several images get a folder each");
    await p.click("#clearAll"); ok(await p.isVisible("#drop"), "Clear returns to the empty state");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.join(" | ") : "")); await c.close();
  }

  if (!only || only === "captions") {
    console.log("\n# Video Captions");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/captions", errs); await p.evaluate(() => localStorage.removeItem("ed-captions-v1")); await p.reload(); await p.waitForTimeout(600);
    p.on("dialog", (d) => d.accept());
    ok(await p.isVisible("#drop") && await p.isHidden("#work"), "empty state with a drop zone");
    ok((await p.$$eval("#presets .cappre", (x) => x.length)) === 7, "seven caption styles");
    // speech recognition on the sample clip (LibriSpeech narration over a still)
    const t0 = Date.now(); await p.click("#sample");
    await p.waitForFunction(() => document.querySelectorAll("#list .caprow").length >= 3 && document.querySelector("#prog").hidden, null, { timeout: 240000 });
    const caps = await p.$$eval("#list .caprow", (r) => r.map((x) => ({ s: x.querySelector(".ts").value, e: x.querySelector(".te").value, t: x.querySelector("textarea").value })));
    const all = caps.map((x) => x.t).join(" ").toLowerCase();
    ok(/after early nightfall/.test(all) && /yellow lamps/.test(all) && /blessed soul in heaven/.test(all), `Whisper transcribes the clip (${((Date.now() - t0) / 1000).toFixed(1)} s, ${caps.length} captions)`);
    ok(caps[0].s === "0:00.00" && caps.every((x, i) => i === 0 || x.s >= caps[i - 1].s), "captions are timed and in order");
    // overlay draws the active word in the highlight colour
    const hlAt = (t) => p.evaluate(async (t) => { const v = document.querySelector("#vid"); v.pause(); v.currentTime = t; await new Promise((r) => v.addEventListener("seeked", r, { once: true })); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const o = document.querySelector("#ov"), d = o.getContext("2d").getImageData(0, 0, o.width, o.height).data; let y = 0, w = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; if (d[i] > 220 && d[i + 1] > 200 && d[i + 2] < 120) y++; else if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) w++; } return { y, w }; }, t);
    let px = await hlAt(2.2); ok(px.w > 200 && px.y > 50, `Bold pop: white words with a yellow spoken word (${px.w} white, ${px.y} yellow px)`);
    px = await hlAt(6.6); ok(px.w + px.y < 20, "nothing drawn in the gap between captions");
    // editing: text, undo, split, merge, delete, add
    const ta = p.locator('#list .caprow[data-i="0"] textarea'); await ta.fill("Hello captions world"); await p.waitForTimeout(200);
    ok((await p.$eval('#list .caprow[data-i="0"] textarea', (t) => t.value)) === "Hello captions world", "edit a caption's text");
    await p.click("#capview"); await p.keyboard.press("Control+z"); await p.waitForTimeout(200);
    ok(/nightfall/.test(await p.$eval('#list .caprow[data-i="0"] textarea', (t) => t.value)), "⌘Z undoes the edit");
    const n0 = caps.length;
    await p.click('#list .caprow[data-i="0"] textarea'); await p.evaluate(() => { const t = document.querySelector('#list .caprow[data-i="0"] textarea'); t.setSelectionRange(20, 20); });
    await p.click('#list .caprow[data-i="0"] [data-a="split"]'); await p.waitForTimeout(200);
    const sp = await p.$$eval("#list .caprow", (r) => r.slice(0, 2).map((x) => ({ s: x.querySelector(".ts").value, e: x.querySelector(".te").value, t: x.querySelector("textarea").value })));
    ok((await p.$$eval("#list .caprow", (x) => x.length)) === n0 + 1 && sp[0].e === sp[1].s && /^After early/.test(sp[0].t) && !/^After/.test(sp[1].t), `split at the cursor (${sp[0].e})`);
    await p.click('#list .caprow[data-i="0"] [data-a="merge"]'); await p.waitForTimeout(200);
    ok((await p.$$eval("#list .caprow", (x) => x.length)) === n0 && /nightfall.*brothels/.test(await p.$eval('#list .caprow[data-i="0"] textarea', (t) => t.value)), "merge puts it back together");
    await p.fill('#list .caprow[data-i="1"] .ts', "0:07.50"); await p.press('#list .caprow[data-i="1"] .ts', "Enter"); await p.click("#capview"); await p.waitForTimeout(200);
    ok((await p.$eval('#list .caprow[data-i="1"] .ts', (t) => t.value)) === "0:07.50", "type a new start time");
    await p.click('#shift [data-d="0.25"]'); await p.waitForTimeout(150);
    ok((await p.$eval('#list .caprow[data-i="1"] .ts', (t) => t.value)) === "0:07.75", "shift every caption later");
    await p.click('#shift [data-d="-0.25"]');
    await p.fill("#findIn", "dishonored"); await p.fill("#replIn", "dishonoured"); await p.click("#replBtn"); await p.waitForTimeout(150);
    ok(/dishonoured/.test((await p.$$eval("#list textarea", (x) => x.map((t) => t.value))).join(" ")), "find and replace");
    // exports
    let f = await dl(p, '[data-exp="srt"]'); let txt = f.buf.toString();
    ok(f.name === "sample-talk.srt" && /^1\n00:00:00,000 --> 00:00:06,000\nAfter early nightfall/.test(txt) && /\n\n2\n00:00:07,500 --> /.test(txt), "SRT export: numbered blocks with comma milliseconds");
    f = await dl(p, '[data-exp="vtt"]'); txt = f.buf.toString(); ok(/^WEBVTT\n\n00:00:00\.000 --> 00:00:06\.000\n/.test(txt), "WebVTT export");
    f = await dl(p, '[data-exp="json"]'); const js = JSON.parse(f.buf.toString()), w0 = js.captions[0].words;
    ok(w0.length === js.captions[0].text.split(/\s+/).length && w0.every((w, i) => w.end > w.start && (i === 0 || w.start >= w0[i - 1].start - 1e-6)) && w0[0].start >= js.captions[0].start - 1e-6, `JSON export with ${w0.length} timed words`);
    // import SRT replaces the captions
    await p.setInputFiles("#subIn", { name: "x.srt", mimeType: "text/plain", buffer: Buffer.from("1\r\n00:00:01,000 --> 00:00:03,500\r\nFirst <i>line</i>\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\nSecond\r\nline two\r\n") }); await p.waitForTimeout(300);
    const im = await p.$$eval("#list .caprow", (r) => r.map((x) => x.querySelector(".ts").value + "|" + x.querySelector("textarea").value));
    ok(im.length === 2 && im[0] === "0:01.00|First line" && im[1] === "0:04.00|Second line two", "import SRT (tags stripped, lines joined)");
    await p.keyboard.press("Control+z"); await p.waitForTimeout(200); ok((await p.$$eval("#list .caprow", (x) => x.length)) === n0, "undo the import");
    // styles: switching preset changes the render; boxed word draws a purple box
    await p.click('.cappre[data-p="boxed"]'); px = await p.evaluate(async () => { const v = document.querySelector("#vid"); v.currentTime = 2.2; await new Promise((r) => v.addEventListener("seeked", r, { once: true })); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const o = document.querySelector("#ov"), d = o.getContext("2d").getImageData(0, 0, o.width, o.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200 && Math.abs(d[i] - 124) < 30 && Math.abs(d[i + 1] - 77) < 30 && d[i + 2] > 220) n++; return n; });
    ok(px > 300, `Boxed word style draws the word box (${px} px)`);
    ok(JSON.parse(await p.evaluate(() => localStorage.getItem("ed-captions-v1"))).preset === "boxed", "style is remembered");
    // burn-in export: a real MP4 with audio and the captions in the frames
    f = await dl(p, "#burnBtn", 240000);
    ok(f.name === "sample-talk-captioned.mp4" && f.buf.slice(4, 8).toString() === "ftyp" && f.size > 200000, `burn-in MP4 (${(f.size / 1e6).toFixed(1)} MB)`);
    const probe = await p.evaluate(async (b64) => { const M = await import("/vendor/mediabunny/mediabunny.min.mjs"); const u = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const inp = new M.Input({ source: new M.BufferSource(u), formats: M.ALL_FORMATS }), v = await inp.getPrimaryVideoTrack(), a = await inp.getPrimaryAudioTrack();
      const sink = new M.CanvasSink(v), fr = await sink.getCanvas(2.3), x = fr.canvas.getContext("2d"), d = x.getImageData(0, fr.canvas.height * 0.62, fr.canvas.width, fr.canvas.height * 0.2).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 124) < 40 && Math.abs(d[i + 1] - 77) < 40 && d[i + 2] > 200) n++;
      return { w: v.displayWidth, h: v.displayHeight, audio: !!a, dur: await inp.computeDuration(), box: n }; }, f.buf.toString("base64"));
    ok(probe.w === 540 && probe.h === 960 && probe.audio && Math.abs(probe.dur - 24.3) < 0.5, `burned video keeps size, length and sound (${probe.w}×${probe.h}, ${probe.dur.toFixed(1)} s)`);
    ok(probe.box > 300, `captions are burned into the frames (${probe.box} px of word box)`);
    f = await dl(p, "#overlayBtn", 240000);
    ok(f.name === "sample-talk-captions-overlay.webm" && f.buf.readUInt32BE(0) === 0x1a45dfa3, "transparent overlay WebM");
    // persistence: captions come back for the same file
    await p.reload(); await p.waitForTimeout(800); await p.uncheck("#autoRun"); await p.click("#sample"); await p.waitForSelector("#list .caprow"); await p.waitForTimeout(300);
    ok((await p.$$eval("#list .caprow", (x) => x.length)) === n0 && /dishonoured/.test((await p.$$eval("#list textarea", (x) => x.map((t) => t.value))).join(" ")), "edits are restored when the same file is opened again");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }
  if (!only || only === "lut") {
    console.log("\n# LUT Studio");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/lut", errs); await p.evaluate(() => localStorage.removeItem("ed-lut-v1")); await p.reload(); await p.waitForTimeout(500);
    ok(await p.isVisible("#drop") && await p.isHidden("#work"), "empty state with a drop zone");
    // a test card: grey ramp on top, pure colour patches below
    const card = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = 640; c.height = 400; const x = c.getContext("2d"); for (let i = 0; i < 640; i++) { const v = Math.round((i / 639) * 255); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, 0, 1, 200); }
      ["#d83a2f", "#e8a33c", "#3fae4a", "#2a7fd6", "#c98d6b"].forEach((col, i) => { x.fillStyle = col; x.fillRect(i * 128, 200, 128, 200); }); return c.toDataURL("image/png").split(",")[1]; });
    await p.setInputFiles("#fileIn", { name: "Test Card.png", mimeType: "image/png", buffer: Buffer.from(card, "base64") }); await p.waitForSelector("#work:not([hidden])"); await p.waitForTimeout(700);
    // read the graded preview at a point given as a fraction of the image
    const px = (fx, fy) => p.evaluate(([fx, fy]) => { const cv = document.getElementById("gl"), gl = cv.getContext("webgl2"), d = new Uint8Array(4); gl.readPixels(Math.round(fx * (cv.width - 1)), Math.round((1 - fy) * (cv.height - 1)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); return [...d.slice(0, 3)]; }, [fx, fy]);
    const g0 = await px(0.5, 0.25); ok(Math.abs(g0[0] - 128) < 4 && Math.abs(g0[1] - g0[2]) < 3, `untouched grade shows the photo unchanged (mid grey ${g0})`);
    ok((await p.$$eval("#looks .lutlook", (x) => x.length)) === 19 && (await p.$$eval("#looks canvas", (cs) => cs.filter((c) => c.getContext("2d").getImageData(60, 40, 1, 1).data[3] > 0).length)) >= 19, "18 looks plus Original, each with a rendered thumbnail");
    // exposure brightens, slider double-click resets
    await p.fill("#s-exposure", "1"); await p.dispatchEvent("#s-exposure", "input"); await p.waitForTimeout(400);
    const g1 = await px(0.5, 0.25); ok(g1[0] > g0[0] + 30, `exposure +1 brightens (${g0[0]} → ${g1[0]})`);
    await p.dblclick("#s-exposure"); await p.waitForTimeout(400); ok(Math.abs((await px(0.5, 0.25))[0] - g0[0]) < 3 && (await p.inputValue("#s-exposure")) === "0", "double-clicking a slider resets it");
    await p.fill("#s-temp", "60"); await p.dispatchEvent("#s-temp", "input"); await p.waitForTimeout(400); const w = await px(0.5, 0.25); ok(w[0] > w[2] + 15, `temperature warms the greys (${w})`);
    await p.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z"); await p.waitForTimeout(400); const u = await px(0.5, 0.25); ok(Math.abs(u[0] - u[2]) < 4, `⌘Z undoes (${u})`);
    await p.fill("#s-mono", "100"); await p.dispatchEvent("#s-mono", "input"); await p.waitForTimeout(400); const m = await px(0.1, 0.75); ok(Math.abs(m[0] - m[1]) < 3 && Math.abs(m[1] - m[2]) < 3, `black & white removes colour (red patch → ${m})`);
    await p.click("#resetBtn"); await p.waitForTimeout(400);
    // looks
    await p.click('.lutlook[data-n="Noir"]'); await p.waitForTimeout(500); const n = await px(0.1, 0.75); ok(Math.abs(n[0] - n[2]) < 3 && (await p.getAttribute('.lutlook[data-n="Noir"]', "aria-pressed")) === "true", `a look applies and is marked (Noir: ${n})`);
    await p.fill("#s-strength", "0"); await p.dispatchEvent("#s-strength", "input"); await p.waitForTimeout(400); const s0 = await px(0.1, 0.75); ok(s0[0] > s0[2] + 60, `strength 0 shows the original (${s0})`);
    await p.fill("#s-strength", "100"); await p.dispatchEvent("#s-strength", "input");
    await p.click('.lutlook[data-n="Teal & Orange"]'); await p.waitForTimeout(500); const to = await px(0.08, 0.25); ok(to[2] > to[0] + 4, `Teal & Orange tints the shadows teal (${to})`);
    // wheels: drag the shadows puck toward blue
    await p.click("#resetBtn"); await p.waitForTimeout(300); await p.locator('.lutwheel[data-k="lift"] .lwdisc').scrollIntoViewIfNeeded(); const disc = await (await p.$('.lutwheel[data-k="lift"] .lwdisc')).boundingBox();
    await p.mouse.click(disc.x + disc.width * 0.35, disc.y + disc.height * 0.9); await p.waitForTimeout(400); const lw = await px(0.1, 0.25); ok(lw[2] > lw[0] + 8, `shadows wheel tints dark tones (${lw})`);
    await p.focus('.lutwheel[data-k="lift"] .lwdisc'); await p.keyboard.press("Home"); await p.waitForTimeout(400); const lw2 = await px(0.1, 0.25); ok(Math.abs(lw2[0] - lw2[2]) < 3 && (await p.getAttribute('.lutwheel[data-k="lift"] .lwdisc', "aria-valuetext")) === "neutral", "Home resets a wheel from the keyboard");
    // curves: Invert preset on RGB
    await p.click('#curvePre [data-c="inv"]'); await p.waitForTimeout(400); const iv = await px(0.95, 0.25); ok(iv[0] < 30, `curve presets apply (Invert: white → ${iv[0]})`);
    await p.click('#curvePre [data-c="lin"]'); await p.locator("#curve").scrollIntoViewIfNeeded(); const cb = await (await p.$("#curve")).boundingBox(); await p.mouse.click(cb.x + cb.width * 0.5, cb.y + cb.height * 0.25); await p.waitForTimeout(400);
    const cu = await px(0.5, 0.25); ok(cu[0] > 150, `clicking the curve adds a point that lifts the mids (${cu[0]})`);
    await p.click('#curvePre [data-c="lin"]'); await p.waitForTimeout(300);
    // mixer: desaturate blue only
    await p.click('#bands [aria-label="Blue"]'); await p.fill("#m-s", "-100"); await p.dispatchEvent("#m-s", "input"); await p.waitForTimeout(400);
    const bl = await px(0.7, 0.75), rd = await px(0.1, 0.75); ok(Math.max(...bl) - Math.min(...bl) < 40 && rd[0] - rd[2] > 100 && await p.$eval('#bands [aria-label="Blue"]', (b) => b.classList.contains("on")), `colour mixer changes only its band (blue ${bl}, red ${rd})`);
    await p.click("#resetBtn"); await p.waitForTimeout(300);
    // compare
    await p.click('.lutlook[data-n="Noir"]'); await p.waitForTimeout(400); await p.keyboard.press("c"); await p.waitForTimeout(300);
    const left = await px(0.1, 0.75), right = await px(0.7, 0.75); ok(left[0] > left[2] + 60 && Math.abs(right[0] - right[2]) < 4 && await p.isVisible("#split"), `C shows a before / after split (${left} | ${right})`);
    await p.keyboard.press("c");
    // .cube export → parse → matches the preview
    let f = await dl(p, "#lutBtn"); const txt = f.buf.toString();
    ok(f.name === "noir-33.cube" && /LUT_3D_SIZE 33/.test(txt) && txt.trim().split("\n").filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).length === 33 ** 3, `.cube downloads with 33³ entries (${f.name})`);
    const rows = txt.trim().split("\n").filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)); const at = (r, g, bb) => rows[r + g * 33 + bb * 1089].split(" ").map(Number);
    ok(at(0, 0, 0)[0] < 0.05 && at(32, 32, 32)[0] > 0.9 && Math.abs(at(32, 0, 0)[0] - at(32, 0, 0)[2]) < 0.01, "the .cube is ordered red-fastest and holds the look (red → grey in Noir)");
    await p.selectOption("#lutSize", "17"); f = await dl(p, "#lutBtn2"); ok(/LUT_3D_SIZE 17/.test(f.buf.toString()) && f.name === "noir-17.cube", "LUT size 17 is honoured");
    await p.click('#lutFmt [data-v="hald"]'); f = await dl(p, "#lutBtn2"); ok(f.name === "noir-hald8.png" && f.buf.readUInt32BE(16) === 512 && f.buf.readUInt32BE(20) === 512, "Hald CLUT PNG is 512 × 512");
    const hald = f.buf; await p.click('#lutFmt [data-v="cube"]');
    // import: the exported Hald brings Noir back on a fresh grade
    await p.click("#resetBtn"); await p.waitForTimeout(300); await p.setInputFiles("#lutIn", { name: "noir-hald8.png", mimeType: "image/png", buffer: hald }); await p.waitForTimeout(600);
    const im = await px(0.1, 0.75); ok(Math.abs(im[0] - im[2]) < 5 && /64³/.test(await p.textContent("#impName")), `importing a Hald CLUT applies it (${im})`);
    await p.click("#impX"); await p.waitForTimeout(400);
    await p.setInputFiles("#lutIn", { name: "warm.cube", mimeType: "text/plain", buffer: Buffer.from('TITLE "warm"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 0.6\n1 0 0.6\n0 1 0.6\n1 1 0.6\n') }); await p.waitForTimeout(500);
    const wc = await px(0.5, 0.25); ok(wc[0] > wc[2] + 20 && await p.isVisible("#impRow"), `importing a .cube applies it with an amount (${wc})`);
    await p.fill("#c-imp", "0"); await p.dispatchEvent("#c-imp", "input"); await p.waitForTimeout(400); const w0 = await px(0.5, 0.25); ok(Math.abs(w0[0] - w0[2]) < 4, "import amount 0 removes its effect");
    await p.click("#impX"); await p.setInputFiles("#lutIn", { name: "bad.cube", mimeType: "text/plain", buffer: Buffer.from("hello") }); await p.waitForTimeout(300); ok(/isn’t a LUT/.test(await p.textContent("body")), "a broken .cube explains itself");
    // match a warm reference
    const ref = await p.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, "#40200a"); g.addColorStop(1, "#ffcf8a"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return c.toDataURL("image/png").split(",")[1]; });
    await p.setInputFiles("#refIn", { name: "sunset.png", mimeType: "image/png", buffer: Buffer.from(ref, "base64") }); await p.waitForTimeout(600);
    const mt = await px(0.5, 0.25); ok(mt[0] > mt[2] + 25 && await p.isVisible("#refChip"), `Match moves the colours toward the reference (${mt})`);
    await p.click("#refX"); await p.waitForTimeout(400);
    // finishing: vignette only in the photo, not the LUT
    await p.fill("#f-vig", "100"); await p.dispatchEvent("#f-vig", "input"); await p.waitForTimeout(400); const corner = await px(0.99, 0.01); ok(corner[0] < 200, `vignette darkens the corners (${corner})`);
    // save a look, persist
    await p.fill("#s-contrast", "40"); await p.dispatchEvent("#s-contrast", "input"); await p.fill("#lookName", "Client A"); await p.click("#saveLook"); await p.waitForTimeout(300);
    ok(await p.isVisible('.lutlook.mine[data-n="Client A"]'), "saving a look adds it to the grid");
    // image export at full size
    await p.selectOption("#imgFmt", "png"); f = await dl(p, "#imgBtn"); ok(f.name === "Test Card-client-a.png" && f.buf.readUInt32BE(16) === 640 && f.buf.readUInt32BE(20) === 400, `graded photo downloads at full size (${f.name})`);
    await p.reload(); await p.waitForTimeout(600);
    ok(await p.isVisible('.lutlook.mine[data-n="Client A"]') && (await p.inputValue("#s-contrast")) === "40" && (await p.inputValue("#f-vig")) === "100" && (await p.inputValue("#lutSize")) === "17", "grade, saved looks and export settings survive a reload");
    await p.click('.lutlook.mine[data-n="Client A"] .lutdel'); await p.waitForTimeout(200); ok(!(await p.$('.lutlook.mine')), "a saved look can be deleted");
    // video: grade and export
    await p.setInputFiles("#fileIn", path.join(root, "assets/captions-sample.mp4")); await p.waitForSelector("#trans:not([hidden])", { timeout: 15000 }); await p.waitForTimeout(800);
    ok(await p.isVisible("#vidBtn") && await p.isVisible("#vfmt") && (await p.textContent("#imgBtn")) === "Download this frame", "a video adds transport and video export");
    await p.click('.lutlook[data-n="Noir"]'); await p.click('#vfmt [data-v="webm"]'); const t0 = Date.now(); f = await dl(p, "#vidBtn", 180000);
    ok(f.name === "captions-sample-noir.webm" && f.buf.readUInt32BE(0) === 0x1a45dfa3 && f.size > 100000, `graded video exports (${(f.size / 1e6).toFixed(1)} MB in ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    ok(errs.length === 0, "no console errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "og") {
    console.log("\n# Share Image Maker");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/share-image", errs);
    await p.evaluate(() => localStorage.removeItem("ed-og-v1")); await p.reload(); await p.waitForTimeout(900);
    const px = () => p.evaluate(() => { const c = document.getElementById("cv"); return Array.from(c.getContext("2d").getImageData(0, 0, c.width, c.height).data.filter((_, i) => i % 97 === 0)).join(","); });
    ok((await p.$$("#tpls button")).length === 8 && (await p.$$("#lc-x img, #lc-li img, #lc-fb img, #lc-sl img, #lc-im img")).length === 5, "8 templates and 5 link-card previews");
    const a = await px(); await p.click('#tpls [data-v="center"]'); await p.waitForTimeout(250); ok((await px()) !== a, "switching template redraws");
    await p.fill("#title", "Hello share cards"); await p.waitForTimeout(300);
    ok((await p.textContent("#lc-li b")) === "Hello share cards" && /og:title" content="Hello share cards"/.test(await p.textContent("#metaOut")), "title flows into the link cards and meta tags");
    await p.fill("#title", "A <b>\"quoted\"</b> & title"); await p.waitForTimeout(300);
    ok(!(await p.$("#lc-li b b")) && /content="A &lt;b&gt;&quot;quoted&quot;&lt;\/b&gt; &amp; title"/.test(await p.textContent("#metaOut")), "HTML in the title is escaped in cards and tags");
    await p.fill("#title", "This is a very long title that keeps going and going well past the point where a link card would cut it off for sure"); await p.waitForTimeout(300);
    ok(/characters/.test(await p.textContent("#ognotes")), "long titles are flagged");
    await p.fill("#title", "Launch day"); await p.click('#themes [data-theme="Paper"]'); await p.waitForTimeout(200);
    ok((await p.inputValue("#bg")) === "#f7f5f0", "a theme sets the colours");
    let f = await dl(p, "#savePng"); ok(f.name === "launch-day.png" && f.buf.readUInt32BE(0) === 0x89504e47 && f.buf.readUInt32BE(16) === 1200 && f.buf.readUInt32BE(20) === 630, "saves a 1200 × 630 PNG named from the title");
    await p.selectOption("#size", "x"); await p.selectOption("#fmt", "jpg"); f = await dl(p, "#savePng");
    ok(f.name === "launch-day.jpg" && f.buf[0] === 0xff && f.buf[1] === 0xd8, "X size as JPG");
    await p.setInputFiles("#photoIn", path.join(root, "portrait.webp")); await p.waitForTimeout(400); await p.click('#tpls [data-v="split"]'); await p.waitForTimeout(300);
    ok(await p.isVisible("#photoClear"), "a photo can be added");
    await p.reload(); await p.waitForTimeout(1200); ok((await p.inputValue("#title")) === "Launch day" && await p.isVisible("#photoClear"), "text, style and photo survive a reload");
    await p.fill("#batch", "First post | one\nSecond post\n\nFirst post | again"); f = await dl(p, "#batchBtn", 60000);
    const names = []; for (let i = 0; i + 30 < f.buf.length;) { if (f.buf.readUInt32LE(i) !== 0x04034b50) break; const cs = f.buf.readUInt32LE(i + 18), nl = f.buf.readUInt16LE(i + 26), el = f.buf.readUInt16LE(i + 28); names.push(f.buf.slice(i + 30, i + 30 + nl).toString()); i += 30 + nl + el + cs; }
    ok(f.name === "share-images.zip" && names.join() === "first-post.jpg,second-post.jpg,first-post-3.jpg,index.tsv", "batch ZIP with unique names: " + names.join());
    ok(errs.length === 0, "no console errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "tools") {
    console.log("\n# All tools and grouped nav");
    const data = JSON.parse(fs.readFileSync(path.join(root, "scripts/tools.json"), "utf8"));
    const all = data.categories.flatMap((c) => c.tools.map((t) => t.slug)), planned = data.categories.reduce((n, c) => n + (c.planned || []).length, 0);
    const c = await ctx(b); const errs = []; let p = await page(c, B + "/tools", errs);
    ok((await p.$$eval("a.hubc", (x) => x.map((e) => e.getAttribute("href")))).sort().join() === [...all].sort().join(), `/tools links every tool (${all.length})`);
    ok((await p.$$(".hubc.plan")).length === planned && !(await p.$(".hubc.plan a")), `${planned} planned tools shown, none linked`);
    ok((await p.$$(".hubsec")).length === data.categories.length, "one section per group");
    await p.fill("#hubq", "favicon"); await p.waitForTimeout(100);
    ok((await p.$$eval(".hubc:not([hidden]) b", (x) => x.map((e) => e.textContent))).join() === "Icon Generator", "search finds the favicon tool");
    await p.fill("#hubq", "zzqq"); ok(await p.isVisible("#hubnone"), "no-match message");
    await p.fill("#hubq", ""); await p.click('.hubf [data-f="plan"]');
    ok((await p.$$(".hubc:not([hidden])")).length === planned && (await p.$$eval(".hubc:not([hidden])", (x) => x.every((e) => e.classList.contains("plan")))), "Planned filter");
    await p.click('.hubf [data-f="live"]'); ok((await p.$$(".hubc:not([hidden])")).length === all.length, "Ready filter");
    // every tool page: grouped nav marks its group and page, crumb names its group, related lists the rest of the group
    let bad = [];
    for (const cat of data.categories) for (const t of cat.tools) {
      if (t.slug === "/lab") continue;
      const h = fs.readFileSync(path.join(root, t.slug.slice(1) + ".html"), "utf8");
      const okp = h.includes(`<div class="ng cur" data-cat="${cat.id}">`) && h.includes(`<a href="${t.slug}" aria-current="page">`) && h.includes(`<a class="crumb" href="/tools#${cat.id}">`) && cat.tools.every((o) => o.slug === t.slug || h.includes(`<a class="relc" href="${o.slug}">`));
      if (!okp) bad.push(t.slug);
    }
    ok(!bad.length, "every tool page has its group, crumb and related links" + (bad.length ? ": " + bad : ""));
    p = await page(c, B + "/patterns", errs);
    await p.click('.ng[data-cat="video"] .ngb'); ok(await p.isVisible("#ng-video") && (await p.getAttribute('.ng[data-cat="video"] .ngb', "aria-expanded")) === "true", "a group menu opens");
    await p.click('.ng[data-cat="ui"] .ngb'); ok(await p.isHidden("#ng-video") && await p.isVisible("#ng-ui"), "opening another closes the first");
    await p.keyboard.press("Escape"); ok(await p.isHidden("#ng-ui"), "Escape closes it");
    await p.focus('.ng[data-cat="photo"] .ngb'); await p.keyboard.press("Enter"); await p.waitForTimeout(100);
    ok(await p.evaluate(() => document.activeElement.closest("#ng-photo") !== null), "keyboard opening moves focus into the menu");
    await p.click('#ng-photo a[href="/lut"]'); await p.waitForURL(/\/lut$/); ok(true, "a menu link navigates");
    await p.keyboard.press("g"); await p.keyboard.press("z"); await p.waitForURL(/\/tools$/); ok(true, "G then Z opens All tools");
    await p.goto(B + "/type"); await p.waitForTimeout(600); await p.evaluate(() => ED.openCmdk()); await p.waitForTimeout(200); await p.keyboard.type("roadmap"); await p.waitForTimeout(200);
    ok(/All tools/.test(await p.textContent(".cmdk-list") || ""), "⌘K finds All tools");
    ok(errs.length === 0, "no console errors" + (errs.length ? ": " + errs.join(" | ") : ""));
    await c.close();
    const m = await ctx(b, { viewport: { width: 390, height: 844 } }); p = await page(m, B + "/svg", []);
    await p.click(".menu-btn"); ok(await p.isVisible('#ng-brand a[href="/lab"]') && await p.isVisible('#ng-video a[href="/curves"]'), "mobile menu shows every group's tools");
    await m.close();
  }

  if (!only || only === "svg") {
    console.log("\n# SVG Optimizer");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/svg", errs); await p.evaluate(() => localStorage.removeItem("ed-svg-v1")); await p.reload(); await p.waitForTimeout(600);
    const bloated = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Generator: Adobe Illustrator 27.0, SVG Export Plug-In -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="120.000000px" height="120.000000px" viewBox="0 0 120.000000 120.000000" version="1.1" id="svg8" inkscape:version="1.2" onload="alert(1)">
  <title>Badge</title>
  <metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description/></rdf:RDF></metadata>
  <sodipodi:namedview id="base" pagecolor="#ffffff" inkscape:zoom="2.8"/>
  <defs id="defs2"><linearGradient id="unusedGradient123"><stop offset="0" style="stop-color:#ff0000;stop-opacity:1"/></linearGradient></defs>
  <script>alert("hi")</script>
  <g id="layer1" inkscape:label="Layer 1" inkscape:groupmode="layer" style="display:inline">
    <g id="g10" transform="translate(0.000000,0.000000)">
      <rect id="rect1" x="10.000000" y="10.000000" width="100.000000" height="100.000000" rx="20.000000" ry="20.000000" style="fill:#0a84ff;fill-opacity:1;stroke:none;stroke-width:1.000000" />
      <circle id="circle1" cx="60.0000001" cy="60.0000001" r="25.1234567" style="fill:#FFFFFF;fill-opacity:1.000000" />
      <path id="path1" d="M 45.000000,60.000000 L 55.000000,70.000000 L 75.000000,50.000000" style="fill:none;stroke:#0a84ff;stroke-width:6.000000;stroke-linecap:round;stroke-linejoin:round" />
    </g>
  </g>
</svg>`;
    await p.fill("#pasteIn", bloated); await p.click("#pasteBtn"); await p.waitForFunction(() => /Pixel-identical|Looks identical|differ/.test(document.querySelector("#check").textContent), null, { timeout: 15000 });
    const out = await p.textContent("#code"), pct = +(await p.textContent("#saved")).replace(/[^\d]/g, "");
    ok(pct >= 50, `bloated SVG shrinks by ${pct}%`);
    ok(/identical/i.test(await p.textContent("#check")), `visual check: ${await p.textContent("#check")}`);
    ok(!/script|onload|inkscape|sodipodi|metadata|<!--/.test(out), "scripts, handlers, editor data and comments removed");
    ok(/<title>Badge<\/title>/.test(out), "keeps <title> for accessibility by default");
    await p.check("#o-responsive"); await p.waitForTimeout(500); ok(!/<svg[^>]*\swidth=/.test(await p.textContent("#code")) && /viewBox/.test(await p.textContent("#code")), "responsive removes width/height and keeps viewBox");
    const pr3 = await p.textContent("#code"); await p.$eval("#precision", (e) => { e.value = "0"; e.dispatchEvent(new Event("input")); }); await p.waitForTimeout(500); ok((await p.textContent("#code")).length <= pr3.length, "lower precision is never larger");
    await p.$eval("#precision", (e) => { e.value = "3"; e.dispatchEvent(new Event("input")); }); await p.waitForTimeout(400);
    await p.selectOption("#fmt", "jsx"); const jsx = await p.textContent("#code");
    ok(/export default function Pasted\(props\)/.test(jsx) && /\{\.\.\.props\}/.test(jsx) && /strokeWidth[=:]/.test(jsx) && !/stroke-width/.test(jsx) && /<title>Badge<\/title>/.test(jsx), "React JSX component with camelCase attributes");
    await p.selectOption("#fmt", "tsx"); ok(/SVGProps<SVGSVGElement>/.test(await p.textContent("#code")), "TypeScript component");
    await p.selectOption("#fmt", "uri"); const uri = await p.textContent("#code"); ok(uri.startsWith("data:image/svg+xml,%3Csvg") && !/[<>#"]/.test(uri), "URL-encoded data URI");
    ok(await p.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); return im.naturalWidth > 0; }, uri), "the data URI renders as an image");
    await p.selectOption("#fmt", "mask"); ok(/mask: url\(/.test(await p.textContent("#code")) && /currentColor/.test(await p.textContent("#code")), "CSS mask output");
    // batch
    await p.selectOption("#fmt", "jsx");
    const files = ["arrow-left", "arrow-right", "star"].map((n, i) => ({ name: n + ".svg", mimeType: "image/svg+xml", buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><!-- ${n} --><path d="M ${4 + i}.000 12.000 L 20.000000 12.000000" stroke="#000000" stroke-width="2.0000"/></svg>`) }));
    await p.setInputFiles("#fileIn", files); await p.waitForFunction(() => document.querySelectorAll("#flist li").length === 4, null, { timeout: 15000 });
    ok(/4 files/.test(await p.textContent("#total")), "batch: 4 files listed with a total");
    let f = await dl(p, "#zipBtn"); const zn = f.buf.toString("latin1"); ok(["ArrowLeft.jsx", "ArrowRight.jsx", "Star.jsx", "index.js"].every((n) => zn.includes(n)), "ZIP of React components with index.js");
    f = await dl(p, "#sprite"); ok((f.buf.toString().match(/<symbol id=/g) || []).length === 4 && f.buf.toString().includes('id="arrow-left"'), "SVG sprite with 4 symbols");
    await p.selectOption("#fmt", "svg"); await p.click("#flist li:nth-child(3)"); f = await dl(p, "#dlBtn"); ok(f.name === "arrow-right.min.svg" && f.buf.toString().startsWith("<svg"), `downloads ${f.name}`);
    await p.check("#o-currentColor"); await p.waitForTimeout(600); ok(/currentColor/.test(await p.textContent("#code")), "currentColor makes icons themeable");
    // sprites (only <symbol>s) must keep their symbols and ids
    await p.setInputFiles("#fileIn", path.join(root, "assets/sigil.svg")); await p.waitForFunction(() => document.querySelectorAll("#flist li").length === 5, null, { timeout: 15000 });
    await p.click("#flist li:last-child"); await p.waitForFunction(() => /identical|differ/i.test(document.querySelector("#check").textContent), null, { timeout: 15000 });
    const spr = await p.textContent("#code"); ok(/<symbol id="s"/.test(spr) && spr.length > 1000 && !(await p.isHidden("#spriteNote")), `sprite keeps its symbol and id (${spr.length} bytes)`);
    ok(/identical/i.test(await p.textContent("#check")), "sprite compared symbol by symbol: identical");
    // a broken file shows an error instead of crashing
    await p.setInputFiles("#fileIn", { name: "broken.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg><path d='M0 0'></svg") }); await p.waitForTimeout(600);
    ok((await p.$$eval("#flist li", (x) => x.length)) === 6, "a malformed SVG is listed without breaking the batch");
    // —— upgrades: colours, compare, outline, zoom, PNG, Svelte / React Native, editable source
    await p.click("#clearAll"); await p.uncheck("#o-currentColor"); await p.uncheck("#o-responsive");
    const two = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120"><rect x="10" y="10" width="100" height="100" rx="20" fill="#FF0000"/><circle cx="60" cy="60" r="30" style="fill: rgb(0, 0, 255)"/><path d="M20 100 60 20l40 80Z" fill="#ff0000" stroke="black" stroke-width="2" opacity=".5"/><path d="M0 0h4v4z" fill="url(#ff0000)"/></svg>`;
    await p.setInputFiles("#fileIn", { name: "badge.svg", mimeType: "image/svg+xml", buffer: Buffer.from(two) }); await p.waitForTimeout(900);
    const cols = await p.$$eval("#colours input", (l) => l.map((i) => i.dataset.k));
    ok(cols[0] === "#ff0000" && cols.includes("#0000ff") && cols.includes("#000000") && cols.length === 3, `colours found across hex, rgb() and named, url(#…) ignored (${cols.join(" ")})`);
    await p.$eval('#colours input[data-k="#ff0000"]', (i) => { i.value = "#22aa55"; i.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(700);
    let code = await p.textContent("#code");
    ok(!/#f00\b|#ff0000/i.test(code.replace(/url\(#ff0000\)/, "")) && (code.match(/#2a5/g) || []).length === 2 && /url\(#ff0000\)/.test(code), "recolour replaces every use and leaves url(#id) alone");
    ok(/recoloured/.test(await p.textContent("#check")) && await p.isEnabled("#resetCols"), "check badge notes the recolour; reset enabled");
    await p.click("#resetCols"); await p.waitForTimeout(600); ok(/fill="(red|#f00)"/.test(await p.textContent("#code")) && !/#2a5/.test(await p.textContent("#code")), "reset colours restores the original");
    ok(/4 → \d elements/.test(await p.textContent("#stats")) || /elements/.test(await p.textContent("#stats")), `element / point stats (${await p.textContent("#stats")})`);
    await p.click("#zoomIn"); await p.click("#zoomIn"); await p.waitForTimeout(200);
    const zw = await p.$eval("#imgB", (i) => [i.getBoundingClientRect().width, i.closest(".svgbox").clientWidth]); ok(/4×/.test(await p.textContent("#zoomV")) && zw[0] > zw[1] * 3, "zoom 4× enlarges both previews");
    await p.keyboard.press("0"); await p.waitForTimeout(200); ok((await p.textContent("#zoomV")) === "Fit", "0 resets zoom to fit");
    await p.click('#views [data-v="wipe"]'); await p.waitForTimeout(200); ok(await p.isVisible("#wipeFig") && await p.isHidden("#cmp"), "slider compare view");
    const wb = await p.locator("#wipeBox").boundingBox(); await p.mouse.click(wb.x + wb.width * 0.25, wb.y + wb.height / 2); ok(Math.abs(+(await p.inputValue("#wipe")) - 25) <= 2, "clicking the slider view moves the cut");
    await p.click("#outlineBtn"); await p.waitForTimeout(300); const src = await p.$eval("#wB", (i) => i.src); const txt = await p.evaluate(async (u) => (await fetch(u)).text(), src);
    ok(/vector-effect:non-scaling-stroke/.test(txt), "outline view draws paths as hairlines"); await p.click("#outlineBtn"); await p.click('#views [data-v="side"]');
    await p.click('#pngScale [data-v="3"]'); f = await dl(p, "#pngBtn"); ok(f.name === "badge@3x.png" && f.buf.readUInt32BE(16) === 360 && f.buf.readUInt32BE(20) === 360, `PNG at 3× (${f.name})`);
    await p.selectOption("#fmt", "svelte"); code = await p.textContent("#code"); ok(/\$props\(\)/.test(code) && /viewBox="0 0 120 120" \{\.\.\.rest\}>/.test(code), "Svelte component with props spread last");
    await p.selectOption("#fmt", "rn"); code = await p.textContent("#code");
    ok(/^import Svg, \{ Circle, Path, Rect \} from "react-native-svg";/.test(code) && /<Circle [^>]*fill="#00f"/.test(code) && /strokeWidth="2"/.test(code) && !/style=/.test(code), "React Native component: imports, camelCase, styles as props");
    await p.selectOption("#fmt", "svg"); await p.click('#codeTabs [data-v="src"]'); await p.fill("#srcEdit", two.replace('r="30"', 'r="45"')); await p.waitForTimeout(900); await p.click('#codeTabs [data-v="out"]');
    ok(/r="45"/.test(await p.textContent("#code")), "editing the source re-optimises live");
    // Simplify: a jittery traced circle and square (hundreds of points) collapse to a few nodes, the outline stays put
    {
      const q = await page(c, B + "/svg", errs); let sd = 7; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5);
      const circ = Array.from({ length: 360 }, (_, i) => { const a = (i / 360) * 2 * Math.PI; return [60 + 40 * Math.cos(a) + rn() * 0.3, 60 + 40 * Math.sin(a) + rn() * 0.3]; });
      const sq = [...Array(150)].map((_, i) => [140 + i * 0.4, 20 + rn() * 0.2]).concat([...Array(150)].map((_, i) => [200 + rn() * 0.2, 20 + i * 0.4]), [...Array(150)].map((_, i) => [200 - i * 0.4, 80 + rn() * 0.2]), [...Array(150)].map((_, i) => [140 + rn() * 0.2, 80 - i * 0.4]));
      const P = (pts) => "M" + pts.map((v) => v.map((n) => n.toFixed(3)).join(" ")).join("L") + "Z";
      const traced = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 120"><path fill="#1d4ed8" d="${P(circ)}"/><path fill="#e11d48" d="${P(sq)}"/><path fill="none" stroke="#000" d="M10 110h20"/></svg>`;
      await q.fill("#pasteIn", traced); await q.click("#pasteBtn"); await q.waitForFunction(() => /identical|differ/.test(document.querySelector("#check").textContent), null, { timeout: 15000 });
      const nodes = () => q.evaluate(() => [...document.querySelector("#code").textContent.matchAll(/\sd="([^"]*)"/g)].map((m) => Math.round((m[1].match(/-?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi) || []).length / 2)));
      const n0 = await nodes(); ok(await q.$eval("#simplifyV", (e) => e.textContent) === "Off" && n0[0] > 300, `Simplify starts off (${n0[0]} points in the traced circle)`);
      await q.fill("#simplify", "5"); await q.waitForFunction(() => /nodes/.test(document.querySelector("#stats").textContent) && /identical|differ|moved/.test(document.querySelector("#check").textContent), null, { timeout: 15000 });
      const n1 = await nodes(), st = await q.$eval("#stats", (e) => e.textContent), ck = await q.$eval("#check", (e) => e.textContent);
      ok(n1[0] <= 30 && n1[1] <= 6 && n1[2] === n0[2], `circle and square rebuilt with few nodes, the clean stroke untouched (${n1.join(", ")} points · ${st.match(/nodes [^·]*/)[0].trim()})`);
      const pm = /([\d.]+)% of pixels/.exec(ck); ok(/identical/i.test(ck) || (pm && +pm[1] < 3), `the shapes barely move (${ck})`);
      const sq1 = await q.evaluate(() => [...document.querySelector("#code").textContent.matchAll(/\sd="([^"]*)"/g)][1][1]);
      ok(!/[csq]/i.test(sq1), `the square stays straight-edged with sharp corners (${sq1})`);
      ok(JSON.parse(await q.evaluate(() => localStorage.getItem("ed-svg-v1"))).simplify === 5, "Simplify level is remembered");
      await q.fill("#simplify", "0"); await q.waitForTimeout(600); ok((await nodes())[0] === n0[0], "turning it off restores the original paths");
      await q.close();
    }
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "lower") {
    console.log("\n# Lower Thirds & Captions");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/lower-thirds", errs); await p.evaluate(() => localStorage.removeItem("ed-lower-v1")); await p.reload(); await p.waitForTimeout(900);
    ok((await p.$$eval("#styles .lstyle", (x) => x.length)) === 10, "10 lower-third templates");
    const thumbInk = await p.$$eval("#styles canvas", (cs) => cs.every((c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) n++; return n > 20; }));
    ok(thumbInk, "every template thumbnail shows its text");
    // render a still for each template × animation at mid-hold and check something is drawn (transparent background)
    await p.click('#bgs [data-v="none"]');
    let f = await dl(p, '[data-ex="png"]'); ok(f.buf.readUInt32BE(16) === 1920 && f.buf[25] === 6, "PNG still is 1920 × 1080 with alpha");
    const px = await p.evaluate(async (b64) => { const im = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob()); const c = new OffscreenCanvas(im.width, im.height), g = c.getContext("2d"); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let op = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) op++; return [d[3], op / (d.length / 4)]; }, f.buf.toString("base64"));
    ok(px[0] === 0 && px[1] > 0.002 && px[1] < 0.2, `transparent around the graphic (${(px[1] * 100).toFixed(1)}% of pixels drawn)`);
    await p.fill("#name", "Jordan Lee"); await p.click('#styles [data-s="news"]'); await p.fill("#line3", "Live");
    const f2 = await dl(p, '[data-ex="png"]'); ok(f2.size !== f.size, "text and template changes reach the export");
    await p.click('#anims [data-v="pop"]'); await p.$eval("#hold", (e) => { e.value = "0.5"; e.dispatchEvent(new Event("input")); });
    await p.$eval("#tin", (e) => { e.value = "0.3"; e.dispatchEvent(new Event("input")); }); await p.$eval("#tout", (e) => { e.value = "0.2"; e.dispatchEvent(new Event("input")); });
    f = await dl(p, '[data-ex="webm"]', 120000); ok(f.buf.readUInt32BE(0) === 0x1a45dfa3 && f.buf.includes(Buffer.from([0x75, 0xa1])), `transparent WebM (alpha stream) (${f.size} bytes)`);
    f = await dl(p, '[data-ex="seq"]', 120000); const nPng = (f.buf.toString("latin1").match(/lower-third-news_\d{4}\.png/g) || []).length / 2; ok(nPng === 30, `PNG sequence has ${nPng} frames (1.0s at 30 fps)`);
    f = await dl(p, '[data-ex="gif"]', 120000); ok(f.buf.toString("latin1", 0, 6) === "GIF89a", `GIF (${f.size} bytes)`);
    // captions
    await p.click('#modes [data-v="captions"]'); ok(/3 captions · 7\.8s/.test(await p.textContent("#capInfo")), "sample SRT parses into 3 captions");
    await p.fill("#srt", "First line of the video\nSecond line here\nAnd a third"); ok(/3 captions[\s\S]*reading speed/.test(await p.textContent("#capInfo")), "plain lines are timed automatically");
    f = await dl(p, "#srtDl"); ok(/^1\n00:00:00,300 --> 00:00:0\d,\d{3}\nFirst line of the video/.test(f.buf.toString()), "saves a valid SRT");
    f = await dl(p, "#vttDl"); ok(f.buf.toString().startsWith("WEBVTT\n\n00:00:00.300 -->"), "saves a valid VTT");
    let still = 0; for (const cs of ["box", "outline", "pill", "karaoke", "pop"]) { await p.click(`#cstyles [data-v="${cs}"]`); const g = await dl(p, '[data-ex="png"]'); if (g.size > 3000) still++; } ok(still === 5, "all 5 caption styles render");
    // burn captions into a real video
    const tmp = path.join(require("os").tmpdir(), "ed-lower-test.mp4"); let haveVideo = false;
    try { require("child_process").execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", tmp]); haveVideo = true; } catch { console.log("  (ffmpeg not found — burn-in check skipped)"); }
    if (haveVideo) { await p.setInputFiles("#bgIn", tmp); await p.waitForFunction(() => document.querySelector('#bgs [data-v="video"]').getAttribute("aria-pressed") === "true", null, { timeout: 15000 });
      await p.fill("#srt", "1\n00:00:00,000 --> 00:00:01,000\nHello\n"); await p.selectOption("#canvas", "1280x720");
      f = await dl(p, '[data-ex="mp4"]', 120000); ok(f.buf.toString("latin1", 4, 8) === "ftyp", `captions burned into the video as MP4 (${f.size} bytes)`); }
    await p.click("#linkCopy"); const url = await p.evaluate(() => location.href); const c2 = await ctx(b); const p2 = await page(c2, url, errs); await p2.waitForTimeout(800);
    ok((await p2.inputValue("#name")) === "Jordan Lee" && (await p2.$eval('#modes [aria-pressed="true"]', (e) => e.dataset.v)) === "captions", "share link restores the design"); await c2.close();
    await p.$eval("#panelCol", (e) => { e.value = "#123456"; e.dispatchEvent(new Event("input", { bubbles: true })); });
    await p.evaluate(() => { const t = document.querySelector("aside.panel input[type=text]"); t.value = "Typing elsewhere"; t.dispatchEvent(new Event("input", { bubbles: true })); }); await p.waitForTimeout(300);
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem("ed-lower-v1") || "{}").panel === "#123456"), "panel colour is kept when other fields change");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "patterns") {
    console.log("\n# Pattern Generator");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/patterns", errs); await p.evaluate(() => localStorage.removeItem("ed-pattern-v1")); await p.reload(); await p.waitForTimeout(900);
    ok((await p.$$eval("#types .ptype", (x) => x.length)) === 14, "14 pattern types");
    // every type renders: canvas is not a single flat colour
    let blank = [];
    for (const t of await p.$$eval("#types .ptype", (x) => x.map((e) => e.dataset.t))) {
      await p.click(`#types [data-t="${t}"]`); await p.waitForTimeout(250);
      const n = await p.evaluate(() => { const c = document.querySelector("#cv"), d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let i = 0; i < d.length; i += 4 * 97) s.add(d[i] + "," + d[i + 1] + "," + d[i + 2]); return s.size; });
      if (n < 2) blank.push(t);
    }
    ok(!blank.length, "every pattern draws" + (blank.length ? " — blank: " + blank.join(",") : ""));
    // seamless: tile SVG edges match — render a 2x2 of the tile and compare the seam column with its neighbour
    await p.click('#types [data-t="topo"]'); await p.waitForTimeout(300);
    const seam = await p.evaluate(async () => { const svg = document.querySelector("#cssOut").textContent; const m = svg.match(/background-size: ([\d.]+)px ([\d.]+)px/); const w = Math.round(+m[1]);
      const c = document.createElement("canvas"); c.width = w * 2; c.height = w; const g = c.getContext("2d"); const im = new Image(); const url = svg.match(/url\("(.*)"\)/)[1].replace(/'/g, '"'); im.src = url; await im.decode(); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, w, w); g.drawImage(im, w, 0, w, w);
      const col = (x) => Array.from(g.getImageData(x, 0, 1, w).data).filter((_, i) => i % 4 === 0); const a = col(w - 1), b = col(w), z = col(w + 1); let diff = 0; for (let i = 0; i < w; i++) diff += Math.abs(a[i] - b[i]) > 120 && Math.abs(b[i] - z[i]) > 120 ? 1 : 0; return diff / w; });
    ok(seam < 0.03, `topographic tile is seamless (${(seam * 100).toFixed(1)}% seam pixels)`);
    const s1 = await p.textContent("#cssOut"); await p.keyboard.press("r"); await p.waitForTimeout(300); ok((await p.textContent("#cssOut")) !== s1, "R makes a new variation");
    await p.$eval("#a", (e) => { e.value = "#ff0000"; e.dispatchEvent(new Event("input")); }); ok((await p.textContent("#cssOut")).includes("%23ff0000"), "colour reaches the CSS");
    let f = await dl(p, '[data-ex="svgtile"]'); ok(f.buf.toString().startsWith("<svg") && f.buf.toString().includes("#ff0000"), `SVG tile (${f.size} bytes)`);
    f = await dl(p, '[data-ex="svg"]'); ok(/<pattern id="p"/.test(f.buf.toString()) && /width="1920"/.test(f.buf.toString()), "SVG artboard at 1920 × 1080");
    f = await dl(p, '[data-ex="png"]'); ok(f.buf.readUInt32BE(16) === 1920 && f.buf.readUInt32BE(20) === 1080, `PNG 1920 × 1080 (${f.size} bytes)`);
    await p.check("#clear"); f = await dl(p, '[data-ex="png"]'); ok(f.buf[25] === 6, "transparent PNG has alpha");
    ok(await p.$eval('[data-ex="mp4"]', (e) => e.disabled), "video export needs movement");
    await p.$eval("#motion", (e) => { e.value = "1"; e.dispatchEvent(new Event("input")); }); await p.$eval("#dur", (e) => { e.value = "1"; e.dispatchEvent(new Event("input")); });
    await p.selectOption("#canvas", "1080x1080"); await p.uncheck("#clear");
    f = await dl(p, '[data-ex="webm"]', 120000); ok(f.size > 1000 && f.buf.readUInt32BE(0) === 0x1a45dfa3, `WebM loop (${f.size} bytes)`);
    await p.click("#linkCopy"); const url = await p.evaluate(() => location.href); const c2 = await ctx(b); const p2 = await page(c2, url, errs); await p2.waitForTimeout(800);
    ok((await p2.$eval('#types [aria-pressed="true"]', (e) => e.dataset.t)) === "topo" && (await p2.inputValue("#a")) === "#ff0000", "share link restores the pattern"); await c2.close();
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "type") {
    console.log("\n# Type Scale");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/type", errs); await p.evaluate(() => localStorage.removeItem("ed-type-v1")); await p.reload(); await p.waitForTimeout(700);
    ok((await p.$$eval(".trow", (x) => x.length)) === 9, "9 steps (2 down, base, 6 up)");
    const css = await p.textContent("#codeOut"); ok(css.includes("--text-base: clamp(1rem, 0.9583rem + 0.1852vw, 1.125rem);"), "base step is clamp(16px → 18px) over 360–1440 px");
    // the CSS really resolves to the right sizes in a browser at both ends
    const real = await p.evaluate((css) => { const st = document.createElement("style"); st.textContent = css.replace(":root", ".tt"); document.head.appendChild(st); const d = document.createElement("div"); d.className = "tt"; d.style.fontSize = "var(--text-5xl)"; document.body.appendChild(d); const v = parseFloat(getComputedStyle(d).fontSize); d.remove(); st.remove(); return v; }, css);
    const vwNow = await p.evaluate(() => innerWidth); ok(real > 40 && real < 90, `--text-5xl resolves in the browser (${real.toFixed(1)}px at ${vwNow}px wide)`);
    await p.click('#devs [data-v="375"]'); const small = await p.$eval(".trow:first-child code", (e) => parseFloat(e.textContent));
    await p.click('#devs [data-v="1920"]'); const big = await p.$eval(".trow:first-child code", (e) => parseFloat(e.textContent));
    ok(small < big && Math.abs(big - Math.round(18 * 1.25 ** 6)) < 0.6, `largest step grows from ${small}px on a phone to ${big}px on desktop`);
    await p.check("#linked"); await p.selectOption("#ratioMin", "1.618"); ok((await p.$eval("#ratioMax", (e) => e.value)) === "1.618", "linked ratio follows");
    await p.uncheck("#linked"); await p.selectOption("#ratioMin", "1.2"); await p.selectOption("#ratioMax", "1.333"); ok(/1\.2/.test(await p.inputValue("#ratioMin")), "separate phone and desktop ratios");
    await p.click('#pairs [data-p="1"]'); ok((await p.inputValue("#head")) === "Didone" && (await p.$eval(".ain h1", (e) => getComputedStyle(e).fontFamily)).includes("Didot"), "font pairing applies to the article preview");
    await p.$eval("#measure", (e) => { e.value = "1000"; e.dispatchEvent(new Event("input")); }); ok((await p.getAttribute("#cpl", "class")).includes("bad"), "a too-wide column is flagged for line length");
    await p.$eval("#measure", (e) => { e.value = "640"; e.dispatchEvent(new Event("input")); }); ok((await p.getAttribute("#cpl", "class")).includes("good"), "a comfortable column passes");
    await p.selectOption("#fmt", "tw4"); ok(/@theme \{[\s\S]*--text-base--line-height:/.test(await p.textContent("#codeOut")), "Tailwind v4 export with line heights");
    await p.selectOption("#fmt", "json"); ok(JSON.parse(await p.textContent("#codeOut")).typography.base.$type === "typography", "design tokens JSON is valid");
    let f = await dl(p, "#allDl"); ok(["type-scale.css", "tailwind.config.js", "_type-scale.scss", "type-scale.csv"].every((n) => f.buf.toString("latin1").includes(n)), `all formats ZIP (${f.size} bytes)`);
    await p.click("#tbShare"); const url = await p.evaluate(() => location.href); const c2 = await ctx(b); const p2 = await page(c2, url, errs); await p2.waitForTimeout(600);
    ok((await p2.inputValue("#head")) === "Didone" && (await p2.inputValue("#ratioMax")) === "1.333", "share link restores the scale"); await c2.close();
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "palette") {
    console.log("\n# Palette Lab");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/palette", errs); await p.evaluate(() => localStorage.removeItem("ed-palette-v1")); await p.reload(); await p.waitForTimeout(700);
    ok((await p.$$eval(".swc", (x) => x.length)) === 5 && (await p.$$eval(".scell", (x) => x.length)) === 55, "5 colours with 11-step scales each");
    ok((await p.$$eval(".scell.base", (x) => x.map((e) => e.dataset.hex))).includes("#0a84ff"), "each base colour sits exactly in its own scale");
    const bw = await p.$eval("#matrix", (t) => { const rows = [...t.querySelectorAll("tbody tr")], h = [...t.querySelectorAll("thead th")].map((x) => x.textContent); const r = rows.find((x) => x.querySelector("th").textContent === "black"), ci = h.indexOf("white"); return r.children[ci].querySelector("span").textContent; });
    ok(bw === "21.00", `black on white reads 21:1 (got ${bw})`);
    await p.click('#metrics [data-v="apca"]'); const lc = await p.$eval("#matrix", (t) => { const rows = [...t.querySelectorAll("tbody tr")], h = [...t.querySelectorAll("thead th")].map((x) => x.textContent); return rows.find((x) => x.querySelector("th").textContent === "black").children[h.indexOf("white")].querySelector("span").textContent; });
    ok(/Lc 10[5-7]/.test(lc), `APCA black on white ≈ Lc 106 (got ${lc})`);
    await p.click('.swc [data-lock="0"]'); const before = await p.$$eval(".swhex span", (x) => x.map((e) => e.textContent));
    await p.keyboard.press("Space"); await p.waitForTimeout(150); const after = await p.$$eval(".swhex span", (x) => x.map((e) => e.textContent));
    ok(after[0] === before[0] && after.slice(1).join() !== before.slice(1).join(), "Space makes a new palette and keeps the locked colour");
    for (const h of ["complementary", "triadic", "split", "tetradic", "mono"]) await p.click(`#harm [data-v="${h}"]`);
    const hexes = await p.$$eval(".swhex span", (x) => x.map((e) => e.textContent)); ok(hexes.every((h) => /^#[0-9A-F]{6}$/.test(h)), "every harmony produces valid colours");
    const sw0 = await p.$eval(".swc", (e) => e.style.background); await p.click('#sims [data-v="deutan"]'); const sw1 = await p.$eval(".swc", (e) => e.style.background);
    ok(sw0 !== sw1 && !(await p.isHidden("#simNote")), "colour-blind simulation changes what you see"); await p.click('#sims [data-v="none"]');
    const img = await p.evaluate(async () => { const c = document.createElement("canvas"); c.width = 200; c.height = 100; const g = c.getContext("2d"); [["#ff0000", 0], ["#00b050", 50], ["#0050ff", 100], ["#ffd000", 150]].forEach(([col, x]) => { g.fillStyle = col; g.fillRect(x, 0, 50, 100); }); const b = await new Promise((r) => c.toBlob(r)); return Array.from(new Uint8Array(await b.arrayBuffer())); });
    await p.setInputFiles("#imgIn", { name: "art.png", mimeType: "image/png", buffer: Buffer.from(img) }); await p.waitForTimeout(500);
    const ex = await p.$$eval(".swhex span", (x) => x.map((e) => e.textContent)); const near = (h, t) => { const a = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)), b2 = [1, 3, 5].map((i) => parseInt(t.substr(i, 2), 16)); return a.every((v, i) => Math.abs(v - b2[i]) < 40); };
    ok(["#FF0000", "#00B050", "#0050FF", "#FFD000"].every((t) => ex.some((h) => near(h, t))), "palette from an image finds its four colours (" + ex.join(" ") + ")"); ok(ex.length === 4, "no duplicate colours from a 4-colour image");
    await p.selectOption("#fmt", "tw4"); ok(/@theme \{[\s\S]*--color-primary-500:/.test(await p.textContent("#codeOut")), "Tailwind v4 @theme export");
    await p.selectOption("#fmt", "json"); const tok = JSON.parse(await p.textContent("#codeOut")); ok(tok.color.primary["500"].$type === "color", "design tokens JSON is valid");
    let f = await dl(p, "#aseDl"); ok(f.buf.slice(0, 4).toString() === "ASEF" && f.buf.readUInt32BE(8) === 48, `Adobe .ase with 48 swatches (${f.size} bytes)`);
    f = await dl(p, "#zipDl"); const zt = f.buf.toString("latin1"); ok(["palette.css", "tailwind.config.js", "Color+Palette.swift", "palette.gpl", "palette.png"].every((n) => zt.includes(n)), `everything ZIP (${Math.round(f.size / 1024)} KB)`);
    await p.click("#tbShare"); const url = await p.evaluate(() => location.href); const c2 = await ctx(b); const p2 = await page(c2, url, errs); await p2.waitForTimeout(600);
    ok((await p2.$$eval(".swhex span", (x) => x.map((e) => e.textContent))).join() === ex.join(), "share link opens the same palette"); await c2.close();
    await p.click("#toGradient"); await p.waitForURL(/\/gradients/); await p.waitForTimeout(800); ok((await p.$$eval(".pt", (x) => x.length)) === 4, "Open in Gradient Studio carries the colours over");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "shots") {
    console.log("\n# Screenshot Beautifier");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/shots", errs); await p.evaluate(() => localStorage.removeItem("ed-shots-v1")); await p.reload(); await p.waitForTimeout(900);
    const sig = () => p.evaluate(() => { const cv = document.querySelector("#cv"), t = document.createElement("canvas"); t.width = 48; t.height = 30; const g = t.getContext("2d"); g.drawImage(cv, 0, 0, 48, 30); const d = g.getImageData(0, 0, 48, 30).data; let h = 0, s = 0; for (let i = 0; i < d.length; i += 4) { h = (h * 31 + d[i] + 3 * d[i + 1] + 7 * d[i + 2]) >>> 0; s += d[i + 3]; } return { h, a: s / (d.length / 4) }; });
    const s0 = await sig(); ok(s0.a > 250, "sample screenshot framed in the preview");
    const shotA = await p.screenshot(), shotB = await p.screenshot({ clip: { x: 0, y: 0, width: 800, height: 500 } });
    await p.setInputFiles("#fileIn", [{ name: "app.png", mimeType: "image/png", buffer: shotA }, { name: "detail.png", mimeType: "image/png", buffer: shotB }]); await p.waitForTimeout(800);
    ok((await p.$$eval(".sthumb", (x) => x.length)) === 2 && /2 screenshots/.test(await p.textContent("#shotCount")), "two screenshots added in one go");
    const sA = await sig(); await p.click('#frames [data-v="browser"]'); await p.waitForTimeout(200); const sB = await sig(); await p.click('#presets [data-bg="ambient"]'); await p.waitForTimeout(200); const sC = await sig();
    ok(new Set([s0.h, sA.h, sB.h, sC.h]).size === 4, "screenshot, browser frame and ambient background all change the image");
    let f = await dl(p, "#ex1x"); const w1 = f.buf.readUInt32BE(16); ok(f.name === "app-beautified.png" && w1 > 1280, `fit-to-screenshot PNG keeps full size (${w1} × ${f.buf.readUInt32BE(20)})`);
    await p.selectOption("#size", "1080x1080");
    f = await dl(p, "#ex1x"); ok(f.buf.readUInt32BE(16) === 1080 && f.buf.readUInt32BE(20) === 1080, "square size is exactly 1080 × 1080");
    f = await dl(p, "#ex2x"); ok(f.name.endsWith("@2x.png") && f.buf.readUInt32BE(16) === 2160, "2× export is 2160 px");
    await p.click('#presets [data-bg="none"]'); await p.waitForTimeout(150);
    f = await dl(p, "#ex1x"); const alpha = await p.evaluate(async (b64) => { const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode(); const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0); return [g.getImageData(3, 3, 1, 1).data[3], g.getImageData(540, 540, 1, 1).data[3]]; }, f.buf.toString("base64"));
    ok(alpha[0] === 0 && alpha[1] === 255, "transparent background really is transparent around the window");
    await p.selectOption("#fmt", "webp"); f = await dl(p, "#zipAll"); const zt = f.buf.toString("latin1");
    ok(f.name === "screenshots-beautified.zip" && zt.includes("app-beautified@2x.webp") && zt.includes("detail-beautified@2x.webp"), `batch ZIP holds both screenshots (${Math.round(f.size / 1024)} KB)`);
    await p.click('#presets [data-pre="Peach"]'); await p.click('#shadows [data-v="float"]'); await p.reload(); await p.waitForTimeout(700);
    ok((await p.getAttribute('#presets [data-pre="Peach"]', "aria-pressed")) === "true" && (await p.getAttribute('#shadows [data-v="float"]', "aria-pressed")) === "true" && (await p.inputValue("#size")) === "1080x1080", "style survives reload");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "gradients") {
    console.log("\n# Gradient Studio");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/gradients", errs); await p.evaluate(() => localStorage.removeItem("ed-gradient-v1")); await p.reload(); await p.waitForTimeout(1200);
    const stats = () => p.evaluate(() => { const cv = document.querySelector("#cv"), t = document.createElement("canvas"); t.width = 64; t.height = 36; const g = t.getContext("2d"); g.drawImage(cv, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let s = 0, s2 = 0, n = 0, h = 0; for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; s += l; s2 += l * l; n++; h = (h * 31 + d[i] + d[i + 2]) >>> 0; } const m = s / n; return { mean: m, sd: Math.sqrt(s2 / n - m * m), h }; });
    let a = await stats(); ok(a.sd > 8 && a.mean > 20, `preview draws a gradient (mean ${a.mean.toFixed(0)}, spread ${a.sd.toFixed(0)})`);
    ok((await p.$$eval(".hdl", (h) => h.length)) === 4, "mesh shows a draggable dot per colour");
    await p.click("#play"); await p.waitForTimeout(200);
    const box = await p.$eval(".hdl", (h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(...box); await p.mouse.down(); await p.mouse.move(box[0] + 160, box[1] + 90, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(200);
    const moved = await p.evaluate(() => JSON.parse(localStorage.getItem("ed-gradient-v1") || "{}").pts?.[0]); ok(moved && moved[1] > 0.2, `dragging a dot moves that colour (x ${moved && moved[1].toFixed(2)})`);
    for (const m of ["aurora", "linear", "radial", "conic"]) { await p.click(`#modes [data-mode="${m}"]`); await p.waitForTimeout(150); }
    const b2 = await stats(); ok(b2.sd > 5, "all five gradient types render");
    await p.click('#presets [data-pre="Peach"]'); await p.waitForTimeout(200); const pe = await stats(); ok(pe.h !== a.h, "presets change the image");
    await p.click("#addPt"); ok((await p.$$eval(".pt", (x) => x.length)) === 5, "a colour can be added");
    await p.selectOption("#size", "1080x1080");
    let f = await dl(p, '[data-ex="png"]'); ok(f.name.endsWith("1080x1080.png") && f.buf.readUInt32BE(16) === 1080 && f.buf.readUInt32BE(20) === 1080, `PNG is 1080 × 1080 (${Math.round(f.size / 1024)} KB)`);
    f = await dl(p, '[data-ex="png2"]'); ok(f.buf.readUInt32BE(16) === 2160, "2× PNG is 2160 px");
    await p.fill("#dur", "2"); await p.$eval("#dur", (e) => e.dispatchEvent(new Event("input"))); await p.$eval("#motion", (e) => { e.value = "0.6"; e.dispatchEvent(new Event("input")); });
    f = await dl(p, '[data-ex="webm"]', 120000); ok(f.name.endsWith(".webm") && f.size > 20000, `looping WebM exported (${Math.round(f.size / 1024)} KB)`);
    f = await dl(p, '[data-ex="gif"]', 120000); ok(f.buf.slice(0, 6).toString() === "GIF89a", `looping GIF exported (${Math.round(f.size / 1024)} KB)`);
    const css = await p.textContent("#cssOut"); ok(/background-image:/.test(css) && /feTurbulence/.test(css), "CSS with SVG grain generated");
    await p.click("#linkCopy"); const url = await p.evaluate(() => location.href); ok(url.includes("#g="), "share link written");
    const c2 = await ctx(b); const p2 = await page(c2, url, errs); await p2.waitForTimeout(1000); ok((await p2.$$eval(".pt", (x) => x.length)) === 5 && (await p2.inputValue("#size")) === "1080x1080", "share link restores the gradient in a fresh browser"); await c2.close();
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "icons") {
    console.log("\n# Icon Generator");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/icons", errs); await p.evaluate(() => localStorage.removeItem("ed-icons-v1")); await p.reload(); await p.waitForTimeout(800);
    const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#logoDrop")]); await fc.setFiles(path.join(root, "logo.svg"));
    await p.waitForFunction(() => !document.querySelector("#logoClear").hidden, null, { timeout: 10000 }); await p.waitForTimeout(300);
    const painted = await p.$eval("#pv-big", (cv) => { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n / (d.length / 4); });
    ok(painted > 0.5, `preview painted (${Math.round(painted * 100)}% coverage)`);
    await p.fill("#name", "Acme Studio"); await p.fill("#short", "Acme");
    await p.check('[data-pack="ios"]'); await p.check('[data-pack="android"]');
    let f = await dl(p, "#genBtn"); const zipText = f.buf.toString("latin1");
    const need = ["favicon.ico", "favicon.svg", "favicon-32x32.png", "apple-touch-icon.png", "android-chrome-192x192.png", "android-chrome-512x512.png", "maskable-512x512.png", "site.webmanifest", "head.html", "AppIcon.appiconset/Contents.json", "AppIcon.appiconset/AppIcon-1024.png", "android/mipmap-xxxhdpi/ic_launcher.png", "android/mipmap-anydpi-v26/ic_launcher.xml"];
    const missing = need.filter((n) => !zipText.includes(n)); ok(!missing.length, `icon pack ZIP has every file (${f.name}, ${Math.round(f.size / 1024)} KB)` + (missing.length ? " — missing " + missing.join(", ") : ""));
    // unpack the stored ZIP and check the important files
    const entries = {}; for (let o = 0; f.buf.readUInt32LE(o) === 0x04034b50;) { const n = f.buf.readUInt16LE(o + 26), sz = f.buf.readUInt32LE(o + 18), nm = f.buf.slice(o + 30, o + 30 + n).toString(); entries[nm] = f.buf.slice(o + 30 + n, o + 30 + n + sz); o += 30 + n + sz; }
    const ico = entries["favicon.ico"]; ok(ico && ico.readUInt16LE(2) === 1 && ico.readUInt16LE(4) === 3 && [ico[6], ico[22], ico[38]].join() === "16,32,48", "favicon.ico holds 16, 32 and 48 px");
    const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)].join("×");
    ok(pngSize(entries["apple-touch-icon.png"]) === "180×180" && pngSize(entries["maskable-512x512.png"]) === "512×512" && pngSize(entries["AppIcon.appiconset/AppIcon-1024.png"]) === "1024×1024", "PNG sizes are right (180, 512, 1024)");
    const man = JSON.parse(entries["site.webmanifest"].toString()); ok(man.name === "Acme Studio" && man.short_name === "Acme" && man.icons.some((i) => i.purpose === "maskable"), "manifest uses the app name and lists a maskable icon");
    ok(entries["favicon.svg"].toString().startsWith("<svg") && entries["head.html"].toString().includes('rel="apple-touch-icon"'), "favicon.svg and head tags generated");
    const svgOk = await p.evaluate(async (s) => { const im = new Image(); im.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(s))); try { await im.decode(); return im.naturalWidth > 0; } catch { return false; } }, entries["favicon.svg"].toString());
    ok(svgOk, "favicon.svg renders in the browser");
    await p.click('#srcSeg [data-src="text"]'); await p.fill("#text", "Az"); await p.click('#shapes [data-shape="circle"]'); await p.waitForTimeout(300);
    f = await dl(p, "#icoBtn"); ok(f.name === "favicon.ico" && f.buf.readUInt16LE(4) === 3, "letters → favicon.ico on its own");
    // favicon pack extras: iOS 18 variants, Android themed icon
    const cj = JSON.parse(entries["AppIcon.appiconset/Contents.json"].toString());
    ok(cj.images.length === 3 && cj.images.some((i) => i.appearances?.[0].value === "dark") && entries["AppIcon.appiconset/AppIcon-1024-tinted.png"] && entries["AppIcon.appiconset/AppIcon-1024-dark.png"], "iOS app icon has the iOS 18 dark and tinted versions");
    ok(entries["android/mipmap-anydpi-v26/ic_launcher.xml"].toString().includes("monochrome") && entries["android/mipmap-xxxhdpi/ic_launcher_monochrome.png"], "Android adaptive icon has a monochrome (themed) layer");
    // tab check: dark text on a transparent background vanishes on a dark tab
    await p.selectOption("#bg", "none"); await p.fill("#ink", "#111114"); await p.dispatchEvent("#ink", "input"); await p.waitForTimeout(300);
    ok((await p.textContent("#visD")) === "Nearly invisible" && (await p.textContent("#visL")) === "Clear" && await p.isVisible("#visTip"), "warns when the favicon disappears on dark tabs");
    await p.check("#dark"); await p.fill("#dInk", "#ffffff"); await p.dispatchEvent("#dInk", "input"); await p.waitForTimeout(300);
    ok((await p.textContent("#visD")) === "Clear" && await p.isHidden("#visTip"), "a dark-mode version fixes it");
    const tabD = await p.$eval("#pv-tabD", (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let mx = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) mx = Math.max(mx, d[i]); return mx; });
    ok(tabD > 200, `dark tab preview uses the dark version (brightest ${tabD})`);
    // small-size mark + badge + download
    await p.check("#smOn"); await p.fill("#smText", "Q"); await p.dispatchEvent("#smText", "input"); await p.check("#badgeOn"); await p.waitForTimeout(300);
    f = await dl(p, "#genBtn"); const E2 = {}; for (let o = 0; f.buf.readUInt32LE(o) === 0x04034b50;) { const n = f.buf.readUInt16LE(o + 26), sz = f.buf.readUInt32LE(o + 18), nm = f.buf.slice(o + 30, o + 30 + n).toString(); E2[nm] = f.buf.slice(o + 30 + n, o + 30 + n + sz); o += 30 + n + sz; }
    const sv = E2["favicon.svg"].toString();
    ok(/prefers-color-scheme:dark/.test(sv) && />Q</.test(sv) && E2["favicon-dark-32x32.png"], "favicon.svg carries the dark colours and the small-size mark");
    const svgDark = await p.evaluate(async (s) => { const im = new Image(); im.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(s))); await im.decode(); const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.drawImage(im, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) n++; return n; }, sv);
    ok(svgDark > 30, "that favicon.svg renders");
    const bs = E2["favicon-badge.js"]?.toString() || ""; ok(/setFaviconBadge/.test(bs) && /function drawBadge/.test(bs) && E2["head.html"].toString().includes("favicon-badge.js"), "badge script and its tag are included");
    const badgeWorks = await p.evaluate(async ([js, png]) => { const l = document.createElement("link"); l.rel = "icon"; l.href = "/favicon.ico"; document.head.append(l);
      const u = URL.createObjectURL(new Blob([Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))], { type: "image/png" })); (0, eval)(js.replace(/const SRC = "[^"]*"/, `const SRC = "${u}"`));
      await window.setFaviconBadge(4); const a = l.getAttribute("href").startsWith("data:image/png"); await window.setFaviconBadge(0); return a && l.getAttribute("href") === "/favicon.ico"; }, [bs, E2["favicon-96x96.png"].toString("base64")]);
    ok(badgeWorks, "setFaviconBadge swaps the tab icon and restores it");
    await p.reload(); await p.waitForTimeout(800);
    ok((await p.inputValue("#text")) === "Az" && (await p.getAttribute('#shapes [data-shape="circle"]', "aria-pressed")) === "true" && (await p.inputValue("#name")) === "Acme Studio", "settings survive reload");
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "brand") {
    console.log("\n# Brand Kit");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/brand", errs); await p.waitForTimeout(1000);
    ok((await p.$$("#book canvas")).length === 11, "brand book renders 11 pages");
    await p.fill("#bname", "Acme"); await p.waitForTimeout(400);
    let f = await dl(p, "#pdfBtn"); ok(f.buf.slice(0, 5).toString() === "%PDF-" && (f.buf.toString("latin1").match(/\/Type \/Page\b/g) || []).length === 11, `brand book PDF with 11 pages (${Math.round(f.size / 1024)} KB)`);
    await p.click("#pageList input[data-pg=misuse]"); await p.waitForTimeout(300); ok((await p.$$("#book canvas")).length === 10, "turning a page off removes it");
    const files = {};
    for (const k of ["ase", "aco", "gpl", "swatches", "css", "scss", "tailwind", "json", "figma", "svg", "png", "txt"]) { if (k === "svg") { await p.reload(); await p.waitForTimeout(1000); } files[k] = await dl(p, `[data-pal=${k}]`); }
    ok(files.ase.buf.slice(0, 4).toString() === "ASEF", ".ase valid"); ok(files.aco.buf.readUInt16BE(0) === 1, ".aco valid"); ok(files.gpl.buf.toString().startsWith("GIMP Palette"), ".gpl valid");
    ok(files.swatches.buf.toString("latin1").includes("Swatches.json"), "Procreate .swatches valid"); ok(files.css.buf.toString().includes("--"), "CSS variables"); ok(JSON.parse(files.json.buf).color, "DTCG tokens valid JSON");
    ok(JSON.parse(files.figma.buf).global, "Figma tokens valid JSON"); ok(files.png.buf.slice(1, 4).toString() === "PNG", "PNG swatch sheet");
    const pal = await p.$$eval(".pswatch [data-t]", (x) => x.map((i) => i.value).join());
    const imp = await p.$("#palDrop + input[type=file]");
    await p.click("[data-h=triad]"); await imp.setInputFiles({ name: "x.ase", mimeType: "application/octet-stream", buffer: files.ase.buf }); await p.waitForTimeout(300);
    ok((await p.$$eval(".pswatch [data-t]", (x) => x.map((i) => i.value).join())) === pal, "ASE round-trips exactly");
    await p.click("[data-h=triad]"); await imp.setInputFiles({ name: "x.aco", mimeType: "application/octet-stream", buffer: files.aco.buf }); await p.waitForTimeout(300);
    ok((await p.$$eval(".pswatch [data-t]", (x) => x.map((i) => i.value).join())) === pal, "ACO round-trips exactly");
    await p.fill("#palPaste", "https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51"); await p.click("#palPasteGo");
    ok((await p.$$(".pswatch")).length === 5, "Coolors link imports 5 colours");
    const logoIn = await p.$("#logoDrop + input[type=file]"); await logoIn.setInputFiles(path.join(root, "logo.svg")); await p.waitForTimeout(1500);
    ok(await p.isVisible("#acards"), "dropping a logo jumps to the animations");
    ok((await p.$$(".acard")).length >= 12, `${(await p.$$(".acard")).length} animations generated`);
    f = await dl(p, ".acard[data-a='0'] [data-f=webm]"); ok(f.buf.readUInt32BE(0) === 0x1a45dfa3, `logo reveal WebM (${Math.round(f.size / 1024)} KB)`);
    ok(!errs.length, "no console errors" + (errs.length ? ": " + errs.slice(0, 3).join(" | ") : ""));
    await c.close();
  }

  if (!only || only === "holo") {
    console.log("\n# Holo Foil (software GPU — slow)");
    const c = await ctx(b); const errs = []; const p = await page(c, B + "/holo", errs);
    await p.waitForSelector("#status.off", { timeout: 240000 }); ok(true, "foil shader compiled and first frame rendered");
    const f = await dl(p, "#codeDl"); ok(f.buf.toString().includes("holospot") && f.name.endsWith(".html"), "embed page downloads");
    await p.click("[data-code=json]"); const j = JSON.parse(await p.textContent("#codeOut")); ok(j.eternldraftHolo, "settings JSON valid");
    await p.click("#tbExport"); await p.click(".fmt[data-fmt=png]"); await p.selectOption("#exSize", "1080"); const png = await dl(p, "#exGo"); ok(png.buf.slice(1, 4).toString() === "PNG" && png.size > 20000, `PNG still exported (${png.name}, ${Math.round(png.size / 1024)} KB)`);
    await p.click(".fmt[data-fmt=glb]"); const glb = await dl(p, "#exGo"); ok(glb.buf.slice(0, 4).toString() === "glTF", `GLB exported (${Math.round(glb.size / 1024)} KB)`); await p.click("[data-close]");
    const box = await p.$eval("#frame", (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await p.mouse.move(box[0], box[1]); await p.mouse.down(); await p.mouse.move(box[0] + 200, box[1] + 60, { steps: 6 }); await p.mouse.up();
    ok(await p.evaluate(() => !!document.querySelector("#frame")), "free drag-rotate works without errors");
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
