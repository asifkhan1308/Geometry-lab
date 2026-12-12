// usage: node audit.js [siteRoot] [pages...]  — console errors, failed requests, broken links, overflow, axe a11y, SEO basics
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".glb": "model/gltf-binary", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain", ".wasm": "application/wasm" };
const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const pages = process.argv.slice(3).length ? process.argv.slice(3) : ["/", "/lab", "/holo", "/motion", "/brand", "/curves", "/privacy", "/404"];
const resolve = (u) => { if (u.endsWith("/")) u += "index.html"; let f = path.join(root, decodeURIComponent(u)); if (!fs.existsSync(f) && fs.existsSync(f + ".html")) f += ".html"; return fs.existsSync(f) && fs.statSync(f).isFile() ? f : null; };
(async () => {
  const b = await chromium.launch({ args: ["--ignore-gpu-blocklist"] });
  const links = new Set();
  for (const pg of pages) for (const [vw, vh, label] of [[1440, 900, "desk"], [390, 844, "mob"]]) for (const theme of ["light", "dark"]) {
    if (pg === "/lab" && theme === "light") continue;
    const ctx = await b.newContext({ viewport: { width: vw, height: vh }, colorScheme: theme });
    const p = await ctx.newPage();
    const errs = [], fails = [];
    await p.route("http://site.local/**", (r) => { const f = resolve(new URL(r.request().url()).pathname); if (!f) { fails.push("404 " + new URL(r.request().url()).pathname); return r.fulfill({ status: 404, body: "nf" }); } r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: types[path.extname(f)] || "application/octet-stream" }); });
    await p.route(/^https?:\/\/(?!site\.local)/, (r) => r.abort());
    p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
    p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message.slice(0, 160)));
    await p.goto("http://site.local" + pg, { waitUntil: "load" }); await p.waitForTimeout(1800);
    const info = await p.evaluate(() => {
      document.querySelectorAll(".reveal").forEach((e) => e.classList.add("in"));
      const over = document.documentElement.scrollWidth - innerWidth;
      const wide = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 2 && getComputedStyle(e).position !== "fixed" && !e.closest(".tools,.cmdk,[hidden]"); }).slice(0, 4).map((e) => e.tagName + "." + [...e.classList].join(".") + "#" + e.id + " r=" + Math.round(e.getBoundingClientRect().right));
      const ids = {}; document.querySelectorAll("[id]").forEach((e) => (ids[e.id] = (ids[e.id] || 0) + 1));
      return { over, wide, dupIds: Object.entries(ids).filter(([, n]) => n > 1).map(([k]) => k), title: document.title, desc: document.querySelector('meta[name=description]')?.content?.length || 0, h1: document.querySelectorAll("h1").length, lang: document.documentElement.lang, links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")) };
    });
    info.links.forEach((l) => links.add(l));
    let axe = [];
    if (theme === "light" || pg === "/lab" || label === "desk") {
      await p.addScriptTag({ content: AXE });
      axe = await p.evaluate(async () => { const r = await axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "best-practice"], resultTypes: ["violations"] }); return r.violations.map((v) => `${v.impact} ${v.id} (${v.nodes.length}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`); });
    }
    console.log(`\n== ${pg} ${label} ${theme} | h1=${info.h1} desc=${info.desc} lang=${info.lang} overflow=${info.over}`);
    if (info.wide.length && info.over > 0) console.log("  WIDE:", info.wide.join(", "));
    if (info.dupIds.length) console.log("  DUP IDS:", info.dupIds.join(","));
    errs.forEach((e) => console.log("  ERR:", e)); fails.forEach((e) => console.log("  FAIL:", e));
    axe.forEach((a) => console.log("  AXE:", a));
    await ctx.close();
  }
  console.log("\n== LINKS");
  for (const l of links) { if (/^(https?:|mailto:|#)/.test(l) || l === "#") continue; const u = l.split(/[?#]/)[0]; if (!resolve(u || "/")) console.log("  BROKEN:", l); }
  console.log("  external:", [...links].filter((l) => /^https?:/.test(l)).join(" "));
  await b.close();
})();
