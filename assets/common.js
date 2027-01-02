// eternldraft Studio — shared shell: theme, menu, ⌘K command palette, shortcuts, PWA, toasts and file helpers (exposes window.ED)
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const MOD = isMac ? "⌘" : "Ctrl ";

  // ------------------------------------------------------------ appearance
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const stored = () => { try { return localStorage.getItem("ed-theme"); } catch { return null; } };
  function setTheme(t, persist = true) {
    root.dataset.theme = t;
    if (persist) try { localStorage.setItem("ed-theme", t); } catch {}
    $$("button[data-theme-toggle]").forEach((b) => b.setAttribute("aria-pressed", String(t === "dark")));
    dispatchEvent(new CustomEvent("ed:theme", { detail: t }));
  }
  if (!root.dataset.theme) setTheme(stored() || (mq.matches ? "dark" : "light"), false);
  mq.addEventListener?.("change", (e) => { if (!stored()) setTheme(e.matches ? "dark" : "light", false); });
  const toggleTheme = () => { setTheme(root.dataset.theme === "dark" ? "light" : "dark"); toast(root.dataset.theme === "dark" ? "Dark appearance" : "Light appearance"); };

  // ------------------------------------------------------------ toast
  let toastEl, toastT;
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "toast"; toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  async function copy(text, label = "Copied") {
    try { await navigator.clipboard.writeText(text); }
    catch { const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
    toast(label);
  }

  function download(blobOrUrl, name) {
    const url = typeof blobOrUrl === "string" ? blobOrUrl : URL.createObjectURL(blobOrUrl);
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    if (typeof blobOrUrl !== "string") setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // drag-and-drop + click-to-pick for a .drop zone
  function dropZone(el, accept, onFile) {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = accept; inp.hidden = true; el.after(inp);
    el.tabIndex = 0; el.setAttribute("role", "button");
    el.addEventListener("click", () => inp.click());
    el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } });
    inp.addEventListener("change", () => { if (inp.files[0]) onFile(inp.files[0]); inp.value = ""; });
    ["dragenter", "dragover"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.remove("over"); }));
    el.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) onFile(f); });
    return inp;
  }

  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");

  // range inputs: paint the filled part of the track
  const paint = (el) => { const mn = +el.min || 0, mx = +el.max || 100; el.style.setProperty("--p", ((+el.value - mn) / (mx - mn || 1)) * 100 + "%"); };
  document.addEventListener("input", (e) => { if (e.target.type === "range") paint(e.target); });
  const paintAll = (r = document) => $$("input[type=range]", r).forEach(paint);

  // ------------------------------------------------------------ dialogs
  function sheet(html, label) {
    const ovl = document.createElement("div"); ovl.className = "sheet-ovl";
    ovl.innerHTML = `<div class="sheet-box" role="dialog" aria-modal="true" aria-label="${label}">${html}<div style="margin-top:22px;text-align:right"><button class="btn pri" data-close>Done</button></div></div>`;
    const prev = document.activeElement;
    const close = () => { ovl.remove(); removeEventListener("keydown", esc, true); prev?.focus?.(); };
    const esc = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    ovl.addEventListener("click", (e) => { if (e.target === ovl || e.target.closest("[data-close]")) close(); });
    addEventListener("keydown", esc, true);
    document.body.appendChild(ovl); $("[data-close]", ovl).focus();
    return { el: ovl, close };
  }

  const shortcuts = [
    [`${MOD}K`, "Search tools and actions"], ["/", "Search"], ["?", "Keyboard shortcuts"],
    ["⇧D", "Switch light / dark appearance"], ["G then H / L / B / F / X / G / O / K / Y / I / V / S / D / R / U / E / A / T / M / W / N / C / Z", "Go to Overview, Geometry Lab, Brand Kit, Holo Foil Studio, Pattern Generator, Gradient Studio, Mockup Studio, Palette Lab, Type Scale, Icon Generator, SVG Optimizer, Screenshot Beautifier, Share Image Maker, Background Remover, Image Upscaler, LUT Studio, Social Resizer, Media Toolkit, Motion Studio, Video Captions, Lower Thirds & Captions, Easing Curves, All tools"],
  ];
  function showKeys() {
    const rows = shortcuts.map(([k, d]) => `<kbd>${k}</kbd><span>${d}</span>`).join("");
    sheet(`<h3>Keyboard shortcuts</h3><p class="note">Shortcuts work when you are not typing in a field.</p><div class="keys">${rows}</div>`, "Keyboard shortcuts");
  }

  // ------------------------------------------------------------ PWA
  let installEvt = null;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; });
  async function install() {
    if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice; installEvt = null; toast(r.outcome === "accepted" ? "Installed" : "Not installed"); return; }
    if (matchMedia("(display-mode: standalone)").matches) return toast("Already running as an app");
    sheet(`<h3>Install eternldraft Studio</h3><p class="note" style="font-size:14px;line-height:1.55">Use it like a native app, offline included.</p><div class="keys"><kbd>Safari</kbd><span>Share › Add to Dock (Mac) or Add to Home Screen (iPhone, iPad)</span><kbd>Chrome · Edge</kbd><span>The install icon at the right of the address bar</span></div>`, "Install");
  }
  if ("serviceWorker" in navigator && location.protocol === "https:") addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));

  // ------------------------------------------------------------ ⌘K command palette
  const PAGES = [
    { t: "Overview", d: "Home", i: "◎", go: "/", k: "home studio start" },
    { t: "All tools", d: "Every tool by group, and what’s planned", i: "▦", go: "/tools", k: "all tools list directory categories roadmap planned coming soon" },
    { t: "Geometry Lab", d: "Brand & Graphics · Sacred geometry, logos and patterns", i: "⬡", go: "/lab", k: "geometry logo pattern grid vector svg" },
    { t: "Brand Kit", d: "Brand & Graphics · Palette, brand book PDF and logo animations", i: "◈", go: "/brand", k: "brand book palette colour color fonts logo reveal swatch ase tokens" },
    { t: "Holo Foil Studio", d: "Brand & Graphics · Holographic foil cards and objects", i: "✦", go: "/holo", k: "foil holographic 3d card emboss render video" },
    { t: "Pattern Generator", d: "Brand & Graphics · Seamless SVG patterns: dots, waves, honeycomb, cubes, topographic, confetti", i: "▦", go: "/patterns", k: "pattern texture seamless tile svg background dots stripes waves hex topographic truchet" },
    { t: "Gradient Studio", d: "Brand & Graphics · Mesh, aurora and linear gradients with film grain and seamless loops", i: "✺", go: "/gradients", k: "gradient mesh grain noise background wallpaper aurora texture loop" },
    { t: "Mockup Studio", d: "Brand & Graphics · Your design on phones, laptops, posters, mugs — PNG and video", i: "▣", go: "/mockup", k: "mockup device phone iphone laptop macbook poster mug business card billboard tote book box presentation dribbble behance" },
    { t: "Palette Lab", d: "UI & Web · Colour palettes, 50–950 scales, WCAG and APCA contrast, colour-blind checks", i: "◉", go: "/palette", k: "palette colour color contrast wcag apca accessibility tailwind tokens scale harmony swatch" },
    { t: "Type Scale", d: "UI & Web · Fluid clamp() type scales, font pairing and line-length checks", i: "Aa", go: "/type", k: "type typography font scale clamp fluid tailwind pairing heading size" },
    { t: "Icon Generator", d: "UI & Web · Favicon.ico, app icons, maskable PWA icons and the web manifest", i: "◆", go: "/icons", k: "favicon ico apple touch icon app icon android ios pwa manifest maskable generator" },
    { t: "SVG Optimizer", d: "UI & Web · Minify SVGs with SVGO, convert to React, Vue, data URI or CSS", i: "⟨⟩", go: "/svg", k: "svg optimize optimise minify svgo compress react jsx tsx vue data uri base64 sprite icon developer" },
    { t: "Screenshot Beautifier", d: "UI & Web · Frame screenshots on gradients with window chrome, shadow and social sizes", i: "▢", go: "/shots", k: "screenshot beautify frame browser mockup window shadow background social" },
    { t: "Share Image Maker", d: "UI & Web · Open Graph images for links, with live X, LinkedIn and Slack previews and the meta tags", i: "▭", go: "/share-image", k: "og open graph share image social card twitter card link preview meta tags thumbnail blog cover 1200x630" },
    { t: "Background Remover", d: "Photo & Image · Cut out people, products and pets with on-device AI", i: "✂︎", go: "/remove-bg", k: "remove background bg cutout cut out transparent png erase mask product photo portrait sticker ai" },
    { t: "Image Upscaler", d: "Photo & Image · Enlarge photos and art 2×–4× with on-device AI", i: "⤢", go: "/upscale", k: "upscale upscaler enlarge resize bigger super resolution esrgan sharpen hd 4k photo ai" },
    { t: "LUT Studio", d: "Photo & Image · Colour-grade photos and video, export the look as a .cube LUT for any editor", i: "◧", go: "/lut", k: "lut luts cube 3d lut color colour grade grading film look preset filter premiere resolve davinci final cut capcut lumetri hald teal orange curves wheels" },
    { t: "Social Resizer", d: "Photo & Image · Every Instagram, TikTok, YouTube, X and LinkedIn size from one image", i: "▦", go: "/social", k: "social resize resizer sizes instagram story reel tiktok youtube thumbnail banner x twitter header linkedin facebook cover pinterest crop open graph" },
    { t: "Media Toolkit", d: "Photo & Image · Compress, convert, resize and crop images and video; GIFs, frames, audio", i: "▤", go: "/media", k: "compress image converter resize webp avif jpg png heic optimize social crop video trim mp4 gif frames audio extract tinypng handbrake" },
    { t: "Motion Studio", d: "Video & Motion · Template animations to transparent WebM, MP4, GIF", i: "▶", go: "/motion", k: "animation video webm lottie after effects logo reveal loop" },
    { t: "Video Captions", d: "Video & Motion · Auto subtitles with Whisper, animated word-by-word styles, SRT/VTT and burn-in", i: "❝", go: "/captions", k: "captions subtitles subtitle srt vtt transcribe transcription whisper speech to text auto captions burn in hardcode karaoke tiktok reels shorts" },
    { t: "Lower Thirds & Captions", d: "Video & Motion · Animated name titles and SRT captions — transparent WebM, PNG sequence", i: "▭", go: "/lower-thirds", k: "lower third titles name caption subtitle srt vtt karaoke video editor alpha premiere" },
    { t: "Easing Curves", d: "Video & Motion · Bezier and spring curves for any tool", i: "〰", go: "/curves", k: "easing bezier spring curve after effects css" },
    { t: "Support the artist", d: "Tip with any UPI app", i: "♥", go: "/support", k: "support donate tip upi pay coffee artist" },
    { t: "Privacy", d: "What stays on your device", i: "🔒", go: "/privacy", k: "privacy data" },
  ];
  const commands = [];
  const baseActions = () => [
    { t: root.dataset.theme === "dark" ? "Use light appearance" : "Use dark appearance", i: "◑", run: toggleTheme, k: "theme dark light mode appearance" },
    { t: "Keyboard shortcuts", i: "⌨", run: showKeys, k: "keys help" },
    { t: "Install as an app", i: "⇣", run: install, k: "pwa install offline" },
    { t: "Copy link to this page", i: "🔗", run: () => copy(location.href, "Link copied"), k: "share url" },
  ];
  let cmdOpen = false;
  function openCmdk() {
    if (cmdOpen) return; cmdOpen = true;
    const ovl = document.createElement("div"); ovl.className = "cmdk";
    ovl.innerHTML = `<div class="cmdk-box" role="dialog" aria-modal="true" aria-label="Search"><div class="cmdk-in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" placeholder="Search tools and actions" aria-label="Search" role="combobox" aria-expanded="true" aria-controls="cmdkList" autocomplete="off" spellcheck="false"></div><div class="cmdk-list" id="cmdkList" role="listbox"></div></div>`;
    document.body.appendChild(ovl);
    const inp = $("input", ovl), list = $(".cmdk-list", ovl), prev = document.activeElement;
    let items = [], sel = 0;
    const here = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "/") || "/";
    const groups = () => [
      ["This page", commands],
      ["Go to", PAGES.filter((p) => p.go !== here).map((p) => ({ ...p, run: () => (location.href = p.go) }))],
      ["Studio", baseActions()],
    ];
    const score = (it, q) => { if (!q) return 1; const s = (it.t + " " + (it.d || "") + " " + (it.k || "")).toLowerCase(); return q.split(/\s+/).every((w) => s.includes(w)) ? (it.t.toLowerCase().startsWith(q) ? 3 : 2) : 0; };
    function draw() {
      const q = inp.value.trim().toLowerCase(); items = []; let html = "";
      for (const [g, arr] of groups()) {
        const hit = arr.map((it) => [it, score(it, q)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
        if (!hit.length) continue;
        html += `<h6>${g}</h6>` + hit.map((it) => { items.push(it); const n = items.length - 1; return `<button class="cmdk-item" role="option" data-n="${n}" aria-selected="${n === sel}"><i>${it.i || "›"}</i><span>${it.t}</span>${it.d ? `<small>${it.d}</small>` : it.key ? `<small>${it.key}</small>` : ""}</button>`; }).join("");
      }
      list.innerHTML = html || `<div class="cmdk-empty">No results for “${inp.value.replace(/</g, "&lt;")}”</div>`;
    }
    const mark = () => { $$(".cmdk-item", list).forEach((b) => b.setAttribute("aria-selected", String(+b.dataset.n === sel))); $(`[data-n="${sel}"]`, list)?.scrollIntoView({ block: "nearest" }); };
    const close = () => { cmdOpen = false; ovl.remove(); prev?.focus?.(); };
    const run = (n) => { const it = items[n]; if (!it) return; close(); setTimeout(() => it.run(), 0); };
    inp.addEventListener("input", () => { sel = 0; draw(); });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); mark(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); mark(); }
      else if (e.key === "Enter") { e.preventDefault(); run(sel); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
    });
    list.addEventListener("click", (e) => { const b = e.target.closest(".cmdk-item"); if (b) run(+b.dataset.n); });
    list.addEventListener("mousemove", (e) => { const b = e.target.closest(".cmdk-item"); if (b && +b.dataset.n !== sel) { sel = +b.dataset.n; mark(); } });
    ovl.addEventListener("click", (e) => { if (e.target === ovl) close(); });
    draw(); inp.focus();
  }

  // ------------------------------------------------------------ keyboard
  const typing = (e) => e.target.closest?.("input,textarea,select,[contenteditable]") && !e.target.matches?.("input[type=range],input[type=color],input[type=checkbox]");
  let gPending = 0;
  addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openCmdk(); return; }
    if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || cmdOpen || $(".sheet-ovl")) return;
    if (e.key === "/") { e.preventDefault(); openCmdk(); }
    else if (e.key === "?") { e.preventDefault(); showKeys(); }
    else if (e.key === "D" && e.shiftKey) { e.preventDefault(); toggleTheme(); }
    else if (e.key === "g") { gPending = Date.now(); }
    else if (gPending && Date.now() - gPending < 1200) {
      const to = { h: "/", p: "/brand", z: "/tools", l: "/lab", b: "/brand", f: "/holo", x: "/patterns", g: "/gradients", o: "/mockup", k: "/palette", y: "/type", i: "/icons", v: "/svg", s: "/shots", d: "/share-image", r: "/remove-bg", u: "/upscale", e: "/lut", a: "/social", t: "/media", m: "/motion", w: "/captions", n: "/lower-thirds", c: "/curves" }[e.key]; gPending = 0;
      if (to) { e.preventDefault(); location.href = to; }
    }
  });

  // ------------------------------------------------------------ wire the shell
  function wire() {
    const mb = $(".menu-btn"), tl = $(".tools");
    // grouped nav: each group opens a menu (click, Enter or Space; Escape or a click elsewhere closes it)
    const groups = $$(".tools .ng"), closeAll = (except) => groups.forEach((g) => { if (g !== except) { g.classList.remove("open"); g.querySelector(".ngb").setAttribute("aria-expanded", "false"); } });
    groups.forEach((g) => {
      const b = g.querySelector(".ngb");
      b.addEventListener("click", (e) => { e.stopPropagation(); const o = !g.classList.contains("open"); closeAll(g); g.classList.toggle("open", o); b.setAttribute("aria-expanded", String(o)); if (o && e.detail === 0) g.querySelector(".ngm a")?.focus(); });
      g.addEventListener("keydown", (e) => { if (e.key === "Escape" && g.classList.contains("open")) { e.stopPropagation(); closeAll(); b.focus(); } });
      g.addEventListener("focusout", (e) => { if (!g.contains(e.relatedTarget)) { g.classList.remove("open"); b.setAttribute("aria-expanded", "false"); } });
    });
    document.addEventListener("click", (e) => { if (!e.target.closest?.(".ng")) closeAll(); });
    if (mb && tl) {
      mb.addEventListener("click", (e) => { e.stopPropagation(); const o = tl.classList.toggle("open"); mb.setAttribute("aria-expanded", o); });
      document.addEventListener("click", (e) => { if (!tl.contains(e.target)) { tl.classList.remove("open"); mb.setAttribute("aria-expanded", "false"); } });
    }
    $$("[data-cmdk]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); openCmdk(); }));
    $$("[data-theme-toggle]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); toggleTheme(); }));
    $$("[data-keys]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); showKeys(); }));
    $$("[data-install]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); install(); }));
    setTheme(root.dataset.theme, false);
    const kb = $(".kbd-hint kbd"); if (kb && !isMac) kb.textContent = "Ctrl K";
    paintAll();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();

  // tools register their own commands and shortcuts: ED.command({t, run, i, k, key}) · ED.shortcut(key, description)
  const command = (c) => commands.push(c);
  const shortcut = (k, d) => shortcuts.push([k, d]);

  // ------------------------------------------------------------ safe state
  // Settings come back from localStorage or a shared link (#t=…). Only keys the tool defines, with the same type,
  // are accepted, so a crafted link can't smuggle markup into a setting that ends up in the page.
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i, DIG = /^\d+$/, DIMS = /^\d+x\d+$/;
  const safeLeaf = (v) => typeof v === "number" ? Number.isFinite(v) : typeof v === "boolean" || v === null || (typeof v === "string" && v.length <= 200 && !/[<>"'`]/.test(v));
  const safeArr = (v) => Array.isArray(v) && v.length <= 1000 && v.every((x) => Array.isArray(x) ? safeArr(x) : x && typeof x === "object" ? Object.values(x).every((y) => Array.isArray(y) ? safeArr(y) : safeLeaf(y)) : safeLeaf(x));
  function typed(def, o) {
    const out = structuredClone(def);
    if (!o || typeof o !== "object") return out;
    for (const k of Object.keys(def)) {
      const d = def[k], v = o[k];
      if (v === undefined) continue;
      if (typeof d === "number") { if (typeof v === "number" && Number.isFinite(v)) out[k] = v; }
      else if (typeof d === "boolean") { if (typeof v === "boolean") out[k] = v; }
      else if (typeof d === "string") { if (typeof v === "string" && v.length <= 20000 && (!HEX.test(d) || HEX.test(v)) && (!DIG.test(d) || DIG.test(v)) && (!DIMS.test(d) || DIMS.test(v) || /^[a-z]+$/.test(v))) out[k] = v; }
      else if (Array.isArray(d)) { if (safeArr(v)) out[k] = structuredClone(v); }
      else if (d && typeof d === "object") out[k] = typed(d, v);
      else if (d === null && safeLeaf(v)) out[k] = v;
    }
    return out;
  }
  /** Saved settings for a tool, checked against its defaults. */
  function loadState(key, def) { let o = null; try { o = JSON.parse(localStorage.getItem(key) || "null"); } catch {} return typed(def, o); }
  /** Settings from a shared link (#p=base64json) merged over cur, checked against def; cur unchanged if there are none. */
  function hashState(prefix, def, cur) {
    try { const h = location.hash.slice(1); if (!h.startsWith(prefix)) return cur; return typed(def, { ...cur, ...JSON.parse(decodeURIComponent(escape(atob(h.slice(prefix.length))))) }); } catch { return cur; }
  }

  window.ED = { esc, typed, loadState, hashState, $, $$, toast, copy, download, dropZone, paintAll, stamp, sheet, command, shortcut, setTheme, openCmdk, isMac, MOD };
})();
