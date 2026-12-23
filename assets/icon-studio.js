// Icon Generator — eternldraft. One logo (or letters / an emoji) → favicon.ico, favicon.svg, PNG favicons,
// Apple touch icon, Android / PWA icons incl. maskable, site.webmanifest and the <head> tags; optional iOS
// AppIcon.appiconset and Android mipmap sets. Everything is drawn on this device.
import * as X from "/assets/kit/export.js";
import { SYSTEM_FONTS, get as sget, set as sset, del as sdel } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, dropZone, command, shortcut } = window.ED;
const KEY = "ed-icons-v1";
const DEF = {
  src: "logo", text: "Ed", font: "System Sans", weight: "700", textScale: 0.62, ink: "#ffffff",
  bg: "solid", c1: "#0a84ff", c2: "#5e5ce6", shape: "rounded", pad: 0.14, tint: false, tintCol: "#ffffff",
  name: "My Site", short: "Site", theme: "#0a84ff", bgColor: "#ffffff", path: "/",
  packs: { web: true, ios: false, android: false, all: false },
};
let S = structuredClone(DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || "{}"); S = { ...S, ...s, packs: { ...S.packs, ...s.packs } }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

let img = null, svgText = null, srcName = "icon"; // decoded logo (canvas) and original SVG source
const SHAPES = { square: 0, rounded: 0.22, squircle: -1, circle: 0.5 };

// ================================================================== drawing
function shapePath(g, s, shape) {
  g.beginPath();
  if (shape === "circle") g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2);
  else if (shape === "squircle") { // superellipse, n = 5 (close to the iOS mask)
    const n = 5, r = s / 2; for (let i = 0; i <= 120; i++) { const t = (i / 120) * Math.PI * 2, c = Math.cos(t), si = Math.sin(t);
      const x = r + r * Math.sign(c) * Math.abs(c) ** (2 / n), y = r + r * Math.sign(si) * Math.abs(si) ** (2 / n); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath();
  } else g.roundRect(0, 0, s, s, s * (SHAPES[shape] || 0));
}
function fillBg(g, s, o) {
  if (o.bg === "none") return;
  if (o.bg === "gradient") { const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, o.c1); gr.addColorStop(1, o.c2); g.fillStyle = gr; }
  else g.fillStyle = o.c1;
  g.fill();
}
/**
 * Draws one icon. mode: "favicon" (your shape), "full" (square, full bleed — the OS masks it: Apple, Android legacy fill),
 * "maskable" (full bleed + content inside the 80 % safe circle), "flat" (your shape, forced opaque — Apple touch).
 */
function draw(size, mode = "favicon", o = S) {
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  const shape = mode === "full" || mode === "maskable" || mode === "flat" ? "square" : o.shape;
  const bgOn = o.bg !== "none" || mode === "flat" || mode === "maskable";
  shapePath(g, size, shape);
  if (bgOn) { const oo = o.bg === "none" ? { ...o, bg: "solid", c1: o.bgColor } : o; fillBg(g, size, oo); }
  g.save(); g.clip();
  // content box: maskable keeps everything inside the centre 80 % circle → a square of 0.8/√2 ≈ 0.566
  let pad = o.bg === "none" && mode === "favicon" ? Math.min(o.pad, 0.08) : o.pad;
  if (mode === "maskable") pad = Math.max(pad, 0.5 - 0.4 / Math.SQRT2 + 0.02);
  if (size <= 32 && mode === "favicon") pad *= 0.6; // tiny sizes: use the pixels
  const box = size * (1 - pad * 2), ox = (size - box) / 2;
  if (o.src === "text") {
    const t = o.text.trim() || "A", fam = SYSTEM_FONTS[o.font] || o.font; let fs = box * o.textScale * (t.length > 2 ? 2.2 / t.length : 1) * 1.25;
    g.font = `${o.weight} ${fs}px ${fam}`; const m = g.measureText(t); if (m.width > box) { fs *= box / m.width; g.font = `${o.weight} ${fs}px ${fam}`; }
    g.fillStyle = o.ink; g.textAlign = "center"; g.textBaseline = "middle";
    const mm = g.measureText(t), dy = (mm.actualBoundingBoxAscent - mm.actualBoundingBoxDescent) / 2;
    g.fillText(t, size / 2, size / 2 + dy);
  } else {
    const src = img || placeholder(), k = Math.min(box / src.width, box / src.height), w = src.width * k, h = src.height * k;
    if (o.tint) { const t = document.createElement("canvas"); t.width = Math.ceil(w); t.height = Math.ceil(h); const tg = t.getContext("2d"); tg.drawImage(src, 0, 0, w, h); tg.globalCompositeOperation = "source-in"; tg.fillStyle = o.tintCol; tg.fillRect(0, 0, w, h); g.drawImage(t, (size - w) / 2, (size - h) / 2); }
    else g.drawImage(src, (size - w) / 2, (size - h) / 2, w, h);
  }
  g.restore();
  return c;
}
let ph = null;
function placeholder() {
  if (ph) return ph; ph = document.createElement("canvas"); ph.width = ph.height = 512; const g = ph.getContext("2d");
  g.fillStyle = "#fff"; g.beginPath(); g.moveTo(256, 40); g.lineTo(470, 440); g.lineTo(42, 440); g.closePath(); g.fill(); return ph;
}
const png = async (c) => new Uint8Array(await (await X.canvasBlob(c, "image/png")).arrayBuffer());

// ================================================================== ICO (PNG-compressed entries, Windows Vista+ and every browser)
export function makeICO(pngs) { // [{ size, data: Uint8Array }]
  const head = 6 + 16 * pngs.length, total = head + pngs.reduce((s, p) => s + p.data.length, 0), buf = new Uint8Array(total), dv = new DataView(buf.buffer);
  dv.setUint16(2, 1, true); dv.setUint16(4, pngs.length, true);
  let off = head;
  pngs.forEach((p, i) => { const e = 6 + i * 16; buf[e] = p.size >= 256 ? 0 : p.size; buf[e + 1] = p.size >= 256 ? 0 : p.size; dv.setUint16(e + 4, 1, true); dv.setUint16(e + 6, 32, true); dv.setUint32(e + 8, p.data.length, true); dv.setUint32(e + 12, off, true); buf.set(p.data, off); off += p.data.length; });
  return buf;
}

// ================================================================== favicon.svg (vector, when the logo is SVG or letters)
function faviconSVG(o = S) {
  const s = 100, r = { square: 0, rounded: 22, circle: 50 }[o.shape];
  const clip = o.shape === "squircle" ? `<path d="${squirclePath(s)}"/>` : `<rect width="${s}" height="${s}" rx="${r ?? 22}"/>`;
  const fill = o.bg === "gradient" ? "url(#g)" : o.c1;
  const defs = `<defs>${o.bg === "gradient" ? `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${o.c1}"/><stop offset="1" stop-color="${o.c2}"/></linearGradient>` : ""}<clipPath id="c">${clip}</clipPath></defs>`;
  const bgEl = o.bg === "none" ? "" : clip.replace("/>", ` fill="${fill}"/>`);
  const pad = (o.bg === "none" ? Math.min(o.pad, 0.08) : o.pad) * s, box = s - pad * 2;
  let content;
  if (o.src === "text") {
    const t = (o.text.trim() || "A").replace(/[<&"]/g, (ch) => ({ "<": "&lt;", "&": "&amp;", '"': "&quot;" })[ch]), fs = box * o.textScale * (o.text.trim().length > 2 ? 2.2 / o.text.trim().length : 1) * 1.25;
    content = `<text x="50" y="50" dominant-baseline="central" text-anchor="middle" font-family='${(SYSTEM_FONTS[o.font] || o.font).replace(/'/g, "")}' font-weight="${o.weight}" font-size="${fs.toFixed(1)}" fill="${o.ink}">${t}</text>`;
  } else if (svgText) {
    const b64 = btoa(unescape(encodeURIComponent(svgText)));
    const im = `<image x="${pad}" y="${pad}" width="${box}" height="${box}" preserveAspectRatio="xMidYMid meet" href="data:image/svg+xml;base64,${b64}"/>`;
    content = o.tint ? `<mask id="m" style="mask-type:alpha">${im}</mask><rect width="${s}" height="${s}" fill="${o.tintCol}" mask="url(#m)"/>` : im;
  } else return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">${defs}${bgEl}<g clip-path="url(#c)">${content}</g></svg>`;
}
function squirclePath(s) { const n = 5, r = s / 2; let d = ""; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2, c = Math.cos(t), si = Math.sin(t); d += (i ? "L" : "M") + (r + r * Math.sign(c) * Math.abs(c) ** (2 / n)).toFixed(2) + " " + (r + r * Math.sign(si) * Math.abs(si) ** (2 / n)).toFixed(2); } return d + "Z"; }

// ================================================================== outputs
const P = () => (S.path || "/").replace(/\/?$/, "/");
function manifest() {
  return JSON.stringify({ name: S.name, short_name: S.short || S.name, icons: [
    { src: `${P()}android-chrome-192x192.png`, sizes: "192x192", type: "image/png" },
    { src: `${P()}android-chrome-512x512.png`, sizes: "512x512", type: "image/png" },
    { src: `${P()}maskable-512x512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" }],
    theme_color: S.theme, background_color: S.bgColor, display: "standalone", start_url: "/" }, null, 2);
}
function headTags() {
  const p = P(), svg = !!faviconSVG();
  return [`<link rel="icon" href="${p}favicon.ico" sizes="48x48">`, svg ? `<link rel="icon" href="${p}favicon.svg" type="image/svg+xml">` : `<link rel="icon" href="${p}favicon-32x32.png" type="image/png" sizes="32x32">`,
    `<link rel="apple-touch-icon" href="${p}apple-touch-icon.png">`, `<link rel="manifest" href="${p}site.webmanifest">`, `<meta name="theme-color" content="${S.theme}">`].join("\n");
}
async function buildFiles(onProg = () => {}) {
  const files = [], add = async (name, c) => files.push({ name, data: c instanceof Uint8Array ? c : await png(c) });
  if (S.packs.web) {
    const ico = []; for (const s of [16, 32, 48]) ico.push({ size: s, data: await png(draw(s)) });
    files.push({ name: "favicon.ico", data: makeICO(ico) });
    const sv = faviconSVG(); if (sv) files.push({ name: "favicon.svg", data: sv });
    await add("favicon-16x16.png", draw(16)); await add("favicon-32x32.png", draw(32)); await add("favicon-96x96.png", draw(96));
    await add("apple-touch-icon.png", draw(180, "flat"));
    await add("android-chrome-192x192.png", draw(192)); await add("android-chrome-512x512.png", draw(512)); await add("maskable-512x512.png", draw(512, "maskable"));
    files.push({ name: "site.webmanifest", data: manifest() }, { name: "head.html", data: headTags() + "\n" });
    onProg(0.4);
  }
  if (S.packs.ios) {
    // Xcode 14+ single-size app icon (1024 pt, opaque, square — iOS applies the mask)
    files.push({ name: "AppIcon.appiconset/Contents.json", data: JSON.stringify({ images: [{ filename: "AppIcon-1024.png", idiom: "universal", platform: "ios", size: "1024x1024" }], info: { author: "eternldraft", version: 1 } }, null, 2) });
    await add("AppIcon.appiconset/AppIcon-1024.png", draw(1024, "flat")); onProg(0.6);
  }
  if (S.packs.android) {
    for (const [d, s] of [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]]) {
      await add(`android/mipmap-${d}/ic_launcher.png`, draw(s, S.shape === "circle" ? "favicon" : "favicon"));
      await add(`android/mipmap-${d}/ic_launcher_round.png`, draw(s, "favicon", { ...S, shape: "circle" }));
      await add(`android/mipmap-${d}/ic_launcher_foreground.png`, draw(Math.round(s * 2.25), "maskable", { ...S, bg: "none", bgColor: "rgba(0,0,0,0)" }));
    }
    files.push({ name: "android/mipmap-anydpi-v26/ic_launcher.xml", data: `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@color/ic_launcher_background"/>\n  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n` });
    files.push({ name: "android/values/ic_launcher_background.xml", data: `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">${S.bg === "none" ? S.bgColor : S.c1}</color>\n</resources>\n` });
    await add("android/play-store-512.png", draw(512, "full")); onProg(0.8);
  }
  if (S.packs.all) for (const s of [16, 24, 32, 48, 64, 96, 128, 180, 192, 256, 512, 1024]) await add(`png/icon-${s}.png`, draw(s));
  files.push({ name: "README.txt", data: `Icons made with eternldraft Icon Generator.\n\n1. Upload the files in this folder to your site root (or ${P()}).\n2. Paste these tags into <head>:\n\n${headTags()}\n\nfavicon.ico holds 16, 32 and 48 px. The maskable icon keeps your logo inside the safe zone so Android can crop it to any shape.\n${S.packs.ios ? "\niOS: drag AppIcon.appiconset into Assets.xcassets in Xcode.\n" : ""}${S.packs.android ? "\nAndroid: copy the android/ folders into app/src/main/res/.\n" : ""}` });
  onProg(1);
  return files;
}

// ================================================================== preview
const previews = { tabL: [16, "favicon"], tabD: [16, "favicon"], ios: [120, "flat"], android: [96, "favicon"], mask: [160, "maskable"], big: [320, "favicon"] };
let rT = 0;
function renderSoon() { cancelAnimationFrame(rT); rT = requestAnimationFrame(render); }
function render() {
  for (const [id, [s, mode]] of Object.entries(previews)) {
    const el = $("#pv-" + id); if (!el) continue; const dpr = Math.min(3, devicePixelRatio || 1), px = Math.round(s * dpr);
    const c = draw(id.startsWith("tab") ? Math.max(32, px) : px, mode); el.width = c.width; el.height = c.height; el.getContext("2d").drawImage(c, 0, 0);
  }
  $$(".tabname").forEach((e) => (e.textContent = S.name || "My Site")); $$(".appname").forEach((e) => (e.textContent = S.short || S.name || "App"));
  $("#headOut").textContent = headTags(); $("#manOut").textContent = manifest();
  $("#svgNote").hidden = !!faviconSVG();
}

// ================================================================== source
async function setLogo(file, quiet) {
  try {
    if (/svg/.test(file.type) || /\.svg$/i.test(file.name || "")) svgText = await file.text(); else svgText = null;
    const url = URL.createObjectURL(file), im = new Image(); im.src = url; await im.decode(); URL.revokeObjectURL(url);
    let w = im.naturalWidth || 512, h = im.naturalHeight || 512; const k = svgText ? 1024 / Math.max(w, h) : Math.min(1, 2048 / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    img = trim(c);
  } catch { return toast("That file couldn’t be opened"); }
  srcName = (file.name || "logo").replace(/\.[^.]+$/, "");
  await sset("icons-logo", file); $("#logoPrev").src = URL.createObjectURL(file); $("#logoClear").hidden = false;
  S.src = "logo"; save(); sync(); if (!quiet) toast(`${file.name || "Logo"} loaded`);
}
// crop transparent margins so padding means the same for every logo
function trim(c) {
  const g = c.getContext("2d", { willReadFrequently: true }), { data, width: w, height: h } = g.getImageData(0, 0, c.width, c.height);
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1)) return c;
  const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext("2d").drawImage(c, -x0, -y0); return o;
}
dropZone($("#logoDrop"), "image/svg+xml,image/png,image/webp,image/jpeg,.svg", (f) => setLogo(f));
$("#logoClear").addEventListener("click", async () => { img = null; svgText = null; await sdel("icons-logo"); $("#logoPrev").src = "/logo.svg"; $("#logoClear").hidden = true; renderSoon(); });
addEventListener("paste", (e) => { const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/")); if (it) { e.preventDefault(); setLogo(it.getAsFile()); } });
["dragenter", "dragover"].forEach((t) => $("#stage").addEventListener(t, (e) => { e.preventDefault(); $("#stage").classList.add("over"); }));
["dragleave", "drop"].forEach((t) => $("#stage").addEventListener(t, (e) => { e.preventDefault(); $("#stage").classList.remove("over"); }));
$("#stage").addEventListener("drop", (e) => { const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/") || /\.svg$/i.test(x.name)); if (f) setLogo(f); });

// ================================================================== controls
$("#font").innerHTML = Object.keys(SYSTEM_FONTS).map((f) => `<option>${f}</option>`).join("");
const bind = (id, k, cast = String) => $(id).addEventListener("input", (e) => { S[k] = e.target.type === "checkbox" ? e.target.checked : cast(e.target.value); save(); sync(); });
[["#text", "text"], ["#font", "font"], ["#weight", "weight"], ["#ink", "ink"], ["#bg", "bg"], ["#c1", "c1"], ["#c2", "c2"], ["#tintCol", "tintCol"], ["#name", "name"], ["#short", "short"], ["#theme", "theme"], ["#bgColor", "bgColor"], ["#path", "path"]].forEach(([id, k]) => bind(id, k));
bind("#textScale", "textScale", Number); bind("#pad", "pad", Number); bind("#tint", "tint");
$$("#srcSeg button").forEach((b) => b.addEventListener("click", () => { S.src = b.dataset.src; save(); sync(); }));
$$("#shapes button").forEach((b) => b.addEventListener("click", () => { S.shape = b.dataset.shape; save(); sync(); }));
$$("[data-pack]").forEach((el) => el.addEventListener("change", () => { S.packs[el.dataset.pack] = el.checked; save(); sync(); }));
function sync() {
  for (const k of ["text", "font", "weight", "ink", "bg", "c1", "c2", "tintCol", "name", "short", "theme", "bgColor", "path", "textScale", "pad"]) { const el = $("#" + k); if (el && document.activeElement !== el && el.value !== String(S[k])) el.value = String(S[k]); }
  $("#tint").checked = S.tint; $$("[data-pack]").forEach((el) => (el.checked = !!S.packs[el.dataset.pack]));
  $$("#srcSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.src === S.src)));
  $$("#shapes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.shape === S.shape)));
  $$("[data-src-show]").forEach((el) => (el.hidden = el.dataset.srcShow !== S.src));
  $("#c2").closest("label").hidden = S.bg !== "gradient"; $("#c1").closest("label").hidden = S.bg === "none"; $("#tintCol").hidden = !S.tint;
  $("#padV").textContent = Math.round(S.pad * 100) + "%"; $("#textScaleV").textContent = Math.round(S.textScale * 100) + "%";
  $("#genBtn").disabled = !Object.values(S.packs).some(Boolean);
  renderSoon();
}
const PRESETS = [["Electric", "gradient", "#0a84ff", "#5e5ce6"], ["Sunset", "gradient", "#ff9f0a", "#ff375f"], ["Mint", "gradient", "#30d158", "#0a84ff"], ["Ink", "solid", "#111114", "#111114"], ["Paper", "solid", "#ffffff", "#ffffff"], ["Clear", "none", "#000000", "#000000"]];
$("#presets").innerHTML = PRESETS.map(([n, bg, a, b]) => `<button class="chip" data-p="${n}"><i style="background:${bg === "none" ? "repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/8px 8px" : `linear-gradient(135deg,${a},${b})`}"></i>${n}</button>`).join("");
$$("#presets [data-p]").forEach((b) => b.addEventListener("click", () => { const [, bg, a, c] = PRESETS.find((p) => p[0] === b.dataset.p); S.bg = bg; if (bg !== "none") { S.c1 = a; S.c2 = c; S.theme = a; } S.ink = bg === "none" || a === "#ffffff" ? "#111114" : "#ffffff"; save(); sync(); }));

// ================================================================== generate
async function generate() {
  const btn = $("#genBtn"); btn.disabled = true; const t0 = performance.now();
  try {
    const files = await buildFiles((p) => { $("#gbar").hidden = false; $("#gbar i").style.width = p * 100 + "%"; });
    const slug = (S.name || srcName || "icons").toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "icons";
    const z = X.makeZip(files); download(z, `${slug}-icons.zip`);
    $("#gMsg").textContent = `Saved ${slug}-icons.zip · ${files.length} files · ${X.bytes(z.size)} · ${((performance.now() - t0) / 1000).toFixed(1)}s`;
  } catch (e) { console.error(e); $("#gMsg").textContent = "Couldn’t make the icons: " + (e.message || e); }
  finally { btn.disabled = false; }
}
$("#genBtn").addEventListener("click", generate); $("#tbGen").addEventListener("click", generate);
$("#icoBtn").addEventListener("click", async () => { const ico = []; for (const s of [16, 32, 48]) ico.push({ size: s, data: await png(draw(s)) }); download(new Blob([makeICO(ico)], { type: "image/x-icon" }), "favicon.ico"); });
$("#headCopy").addEventListener("click", () => copy(headTags(), "Head tags copied"));
$("#manCopy").addEventListener("click", () => copy(manifest(), "Manifest copied"));

async function brandAvailable() {
  const b = await sget("brand"), lf = await sget("brand-logo"); if (!b && !lf) return;
  $("#useBrand").hidden = false;
  $("#useBrand").addEventListener("click", async () => {
    const p = b?.palette || []; if (p[0]) { S.bg = p[1] ? "gradient" : "solid"; S.c1 = p[0]; S.c2 = p[1] || p[0]; S.theme = p[0]; S.bgColor = b.bg || "#ffffff"; }
    if (b?.name) { S.name = b.name; S.short = b.name.split(/\s+/)[0]; }
    if (lf) await setLogo(new File([lf], "brand-logo" + (lf.type?.includes("svg") ? ".svg" : ".png"), { type: lf.type || "image/png" }), true);
    save(); sync(); toast("Brand Kit applied");
  });
}

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "e" || e.key === "E") generate();
});
shortcut("E", "Download the icon pack"); shortcut("⌘V", "Paste a logo");
command({ t: "Download favicon pack", i: "◆", k: "favicon ico apple touch icon manifest pwa", run: generate });

sync();
(async () => { const f = await sget("icons-logo"); if (f) await setLogo(f, true); renderSoon(); brandAvailable(); })();
