// Brand Kit — eternldraft. Identity → brand book PDF, palette files for every app, and logo / text animations.
// Everything is drawn and encoded on this device.
import { byId, E, drawLogo, placeholderLogo, readable } from "/assets/kit/templates.js";
import * as X from "/assets/kit/export.js";
import { SYSTEM_FONTS, loadSavedFonts, saveFont, fontCSS, get as sget, set as sset, del as sdel } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, paintAll, sheet, command, shortcut, stamp } = window.ED;

// ================================================================== colour maths (OKLab / OKLCH)
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const l2s = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
function rgb2lab([r, g, b]) {
  r = s2l(r / 255); g = s2l(g / 255); b = s2l(b / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function lab2lin([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inGamut = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
const lab2rgb = (lab) => lab2lin(lab).map((v) => Math.round(clamp(l2s(clamp(v))) * 255));
const lch2lab = ([L, C, H]) => [L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)];
const lab2lch = ([L, a, b]) => [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
function lchFit([L, C, H]) { if (inGamut(lab2lin(lch2lab([L, C, H])))) return lab2rgb(lch2lab([L, C, H])); let lo = 0, hi = C; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (inGamut(lab2lin(lch2lab([L, m, H])))) lo = m; else hi = m; } return lab2rgb(lch2lab([L, lo, H])); }
const hex = (rgb) => "#" + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("").toUpperCase();
const unhex = (h) => { h = h.replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => s2l(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const oklch = (rgb) => { const [L, C, H] = lab2lch(rgb2lab(rgb)); return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${C < 0.002 ? 0 : H.toFixed(1)})`; };
const cmyk = ([r, g, b]) => { const k = 1 - Math.max(r, g, b) / 255; if (k >= 1) return [0, 0, 0, 100]; return [r, g, b].map((v) => Math.round(((1 - v / 255 - k) / (1 - k)) * 100)).concat(Math.round(k * 100)); };
function hsv2rgb(h, s, v) { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)].map((x) => Math.round(x * 255)); }
function rgb2hsv([r, g, b]) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((h * 60) + 360) % 360, mx ? d / mx : 0, mx]; }
function cielab2rgb(L, a, b) {   // CIE L*a*b* (D50, as in ASE / ACO) → sRGB
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, f = (t) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = 0.9642 * f(fx), Y = f(fy), Z = 0.8251 * f(fz);
  const lin = [3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z, -0.9787684 * X + 1.9161415 * Y + 0.033454 * Z, 0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z];
  return lin.map((v) => Math.round(clamp(l2s(clamp(v))) * 255));
}
const HUES = [[20, "Red"], [45, "Orange"], [70, "Amber"], [100, "Yellow"], [140, "Lime"], [170, "Green"], [200, "Teal"], [230, "Cyan"], [265, "Blue"], [295, "Indigo"], [325, "Violet"], [350, "Magenta"], [361, "Red"]];
function colourName(rgb) { const [L, C, H] = lab2lch(rgb2lab(rgb)); if (C < 0.03) return L > 0.93 ? "White" : L < 0.25 ? "Ink" : L > 0.7 ? "Silver" : "Grey"; const n = HUES.find(([h]) => H < h)[1]; return (L < 0.42 ? "Deep " : L > 0.84 ? "Pale " : "") + (C < 0.07 ? "Dusty " : "") + n; }
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950], STEP_L = [0.975, 0.94, 0.88, 0.8, 0.71, 0.62, 0.53, 0.44, 0.36, 0.28, 0.2];
const scale = (rgb) => { const [, C, H] = lab2lch(rgb2lab(rgb)); return STEP_L.map((L, i) => hex(lchFit([L, C * (1 - Math.abs(i - 5) / 9), H]))); };
function kmeans(pixels, k) {   // pixels: [[r,g,b]...] → k colours, most common first
  const pts = pixels.map(rgb2lab), d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  if (!pts.length) return [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let cent = [pts[Math.floor(rnd() * pts.length)]];
  while (cent.length < Math.min(k, pts.length)) { const ds = pts.map((p) => Math.min(...cent.map((c) => d2(p, c)))), tot = ds.reduce((a, b) => a + b, 0) || 1; let r = rnd() * tot, i = 0; while ((r -= ds[i]) > 0 && i < ds.length - 1) i++; cent.push(pts[i]); }
  let n = [];
  for (let it = 0; it < 12; it++) {
    const sum = cent.map(() => [0, 0, 0, 0]);
    pts.forEach((p) => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; b = j; } }); const s = sum[b]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; });
    cent = sum.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : cent[j])); n = sum.map((s) => s[3]);
  }
  return cent.map((c, i) => ({ c, n: n[i] })).filter((x) => x.n).sort((a, b) => b.n - a.n).map((x) => lab2rgb(x.c));
}

// ================================================================== state
const KEY = "ed-brand-v1", ROLES = ["Primary", "Secondary", "Accent", "Neutral", "Surface", "Highlight", "Support", "Muted", "Deep", "Glow", "Extra", "Extra"];
const DEF = () => ({ name: "Northwind", tagline: "Make something worth keeping.", about: "Northwind makes calm, useful tools for people who build things. We keep it simple, honest and well made.", palette: ["#0A84FF", "#FF375F", "#FFD60A", "#1C1C1E", "#F5F5F7"], fontH: "System Sans", fontB: "System Sans", pages: {}, theme: "light", aBg: "none", aSize: "auto", aLook: "chrome", aFmt: "webm", view: "book" });
let S = DEF();
try { S = Object.assign(DEF(), JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {}
let logo = null, logoFile = null, savedFonts = [];
let saveT; function save() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} sset("brand", brandForMotion()); }, 300); }
const rgbs = () => S.palette.map(unhex);
function derived() {
  const p = rgbs(), byL = [...p].sort((a, b) => lum(a) - lum(b)), dark = byL[0], light = byL[byL.length - 1];
  const darkOK = lum(dark) < 0.08 ? dark : [18, 18, 20], lightOK = lum(light) > 0.75 ? light : [250, 250, 248];
  const chroma = (c) => lab2lch(rgb2lab(c))[1];
  const brights = p.filter((c) => chroma(c) > 0.05);
  const primary = brights[0] || p[0], accent = brights[1] || p[1] || primary, third = brights[2] || p[2] || accent;
  return { p, dark: darkOK, light: lightOK, primary, accent, third };
}
function brandForMotion() { const d = derived(); return { name: S.name, tagline: S.tagline, palette: [d.primary, d.accent, d.third].map(hex), bg: hex(d.dark), ink: hex(d.light), fontHead: S.fontH, fontBody: S.fontB }; }
const names = () => { const used = {}; return S.palette.map((h, i) => { let n = colourName(unhex(h)); if (used[n]) n += " " + ++used[n]; else used[n] = 1; return n; }); };
const slug = (s) => (s || "brand").toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "brand";
const tok = (s) => s.toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");

// ================================================================== identity UI
function fontOptions() {
  const opts = [...Object.keys(SYSTEM_FONTS), ...savedFonts];
  for (const [id, k] of [["fontH", "fontH"], ["fontB", "fontB"]]) { if (!opts.includes(S[k])) S[k] = "System Sans"; $("#" + id).innerHTML = opts.map((o) => `<option>${esc(o)}</option>`).join(""); $("#" + id).value = S[k]; }
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
[["bname", "name"], ["btag", "tagline"], ["babout", "about"]].forEach(([id, k]) => { $("#" + id).value = S[k]; $("#" + id).addEventListener("input", (e) => { S[k] = e.target.value; changed(); }); });
["fontH", "fontB"].forEach((id) => $("#" + id).addEventListener("change", async (e) => { S[id] = e.target.value; await fontsReady(); changed(); }));
async function fontsReady() { try { await Promise.all([S.fontH, S.fontB].map((f) => document.fonts.load(`700 40px ${fontCSS(f)}`))); } catch {} }

async function setLogo(file, quiet) {
  if (file.size > 8e6) return toast("Logo is over 8 MB — use a smaller SVG or PNG");
  try {
    const url = await new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = j; fr.readAsDataURL(file); });
    const img = new Image(); img.src = url; await img.decode();
    if (/svg/.test(file.type) && !img.naturalWidth) throw new Error("SVG has no size");
    logo = img; logoFile = file; $("#logoPrev").src = url; $("#logoClear").hidden = false;
    await sset("brand-logo", file); three3d = null; shapes = null;
    if (!quiet) { if (S.palette.join() === DEF().palette.join()) fromLogo(true); setView("anim"); toast("Logo added — your animations are ready"); }
    changed();
  } catch (e) { console.warn(e); toast("Couldn’t read that logo"); }
}
async function addFont(f) {
  try { const name = await saveFont(f); if (!savedFonts.includes(name)) savedFonts.push(name); S.fontH = name; fontOptions(); await fontsReady(); changed(); setView("anim"); toast(`“${name}” is now your headline font`); }
  catch { toast("Couldn’t load that font file"); }
}
function drop(el, accept, fn, multi) {
  const inp = Object.assign(document.createElement("input"), { type: "file", accept, hidden: true, multiple: !!multi }); el.after(inp);
  el.tabIndex = 0; el.setAttribute("role", "button");
  el.addEventListener("click", () => inp.click()); el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } });
  inp.addEventListener("change", () => { if (inp.files[0]) fn(inp.files[0]); inp.value = ""; });
  ["dragenter", "dragover"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.remove("over"); }));
  el.addEventListener("drop", (e) => { e.stopPropagation(); const f = e.dataTransfer.files[0]; if (f) fn(f); });
  return inp;
}
drop($("#logoDrop"), "image/svg+xml,image/png,image/webp,image/jpeg,.svg", (f) => setLogo(f));
drop($("#fontDrop"), ".ttf,.otf,.woff,.woff2", addFont);
$("#logoClear").addEventListener("click", async () => { logo = null; logoFile = null; three3d = null; shapes = null; $("#logoPrev").src = "/logo.svg"; $("#logoClear").hidden = true; await sdel("brand-logo"); changed(); });

// ================================================================== palette UI
function renderPalette() {
  const nm = names();
  $("#palList").innerHTML = S.palette.map((h, i) => `<div class="pswatch"><input type="color" value="${h.toLowerCase()}" data-i="${i}" aria-label="${ROLES[i]} colour"><input type="text" value="${h}" data-t="${i}" maxlength="7" aria-label="${ROLES[i]} HEX" spellcheck="false"><span class="role">${ROLES[i]}<br>${nm[i]}</span><button class="x" data-del="${i}" aria-label="Remove ${ROLES[i]}"${S.palette.length < 3 ? " disabled" : ""}>×</button></div>`).join("");
  $("#palAdd").disabled = S.palette.length >= 10;
}
$("#palList").addEventListener("input", (e) => {
  const i = e.target.dataset.i ?? e.target.dataset.t; if (i == null) return;
  let v = e.target.value.trim(); if (!v.startsWith("#")) v = "#" + v;
  if (!/^#([\da-f]{3}|[\da-f]{6})$/i.test(v)) return;
  S.palette[+i] = hex(unhex(v));
  const row = e.target.closest(".pswatch"); if (e.target.dataset.i != null) row.querySelector("[data-t]").value = S.palette[+i]; else row.querySelector("[data-i]").value = S.palette[+i].toLowerCase();
  changed(false);
});
$("#palList").addEventListener("change", () => renderPalette());
$("#palList").addEventListener("click", (e) => { const d = e.target.closest("[data-del]"); if (d && S.palette.length > 2) { S.palette.splice(+d.dataset.del, 1); changed(); } });
$("#palAdd").addEventListener("click", () => { const [L, C, H] = lab2lch(rgb2lab(unhex(S.palette[0]))); S.palette.push(hex(lchFit([0.7, Math.max(C, 0.1), (H + 137.5 * S.palette.length) % 360]))); changed(); });
$$("#harm .chip").forEach((b) => b.addEventListener("click", () => harmony(b.dataset.h)));
function harmony(kind) {
  const [L, C, H] = lab2lch(rgb2lab(unhex(S.palette[0]))), c = Math.max(C, 0.09);
  const hues = { mono: [0, 0, 0], analog: [0, -30, 30], comp: [0, 180, 200], split: [0, 150, 210], triad: [0, 120, 240] }[kind];
  const Ls = kind === "mono" ? [L, clamp(L - 0.22, 0.25, 0.9), clamp(L + 0.18, 0.3, 0.92)] : [L, L, clamp(L + 0.08, 0, 0.9)];
  const cols = hues.map((h, i) => hex(lchFit([Ls[i], c, (H + h + 360) % 360])));
  S.palette = [...cols, hex(lchFit([0.2, 0.015, H])), hex(lchFit([0.97, 0.008, H]))];
  changed(); toast(kind[0].toUpperCase() + kind.slice(1) + " palette from your primary colour");
}
function fromLogo(quiet) {
  if (!logo) return quiet || toast("Drop a logo first");
  const c = document.createElement("canvas"), k = 120 / Math.max(logo.naturalWidth, logo.naturalHeight); c.width = Math.max(1, Math.round(logo.naturalWidth * k)); c.height = Math.max(1, Math.round(logo.naturalHeight * k));
  const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(logo, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 160) px.push([d[i], d[i + 1], d[i + 2]]);
  const all = dedupe(kmeans(px, 8)), vivid = all.filter((c) => lab2lch(rgb2lab(c))[1] > 0.05);
  if (quiet && !vivid.length) return;   // black-and-white logo: keep the current colours
  const cols = (vivid.length ? vivid : all).slice(0, 3).map(hex);
  if (!cols.length) return quiet || toast("No colours found in the logo");
  const pal = cols.slice(0, 3); const [, , H] = lab2lch(rgb2lab(unhex(pal[0])));
  while (pal.length < 3) pal.push(hex(lchFit([0.72, 0.12, (H + 150 * pal.length) % 360])));
  S.palette = [...pal, hex(lchFit([0.2, 0.015, H])), hex(lchFit([0.97, 0.008, H]))].filter((v, i, a) => a.indexOf(v) === i);
  changed(); if (!quiet) toast("Palette taken from your logo");
}
const dedupe = (cols) => { const out = []; for (const c of cols) { const l = rgb2lab(c); if (out.every((o) => { const m = rgb2lab(o); return Math.hypot(l[0] - m[0], l[1] - m[1], l[2] - m[2]) > 0.06; })) out.push(c); } return out; };
$("#palLogo").addEventListener("click", () => fromLogo());

// ---------------------------------------------------------------- palette import
function parseText(s) {
  const out = [];
  for (const m of s.matchAll(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{3})\b/gi)) out.push(hex(unhex(m[1].slice(0, m[1].length === 8 ? 6 : m[1].length))));
  for (const m of s.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi)) out.push(hex([+m[1], +m[2], +m[3]]));
  if (!out.length) { const url = /coolors\.co\/(?:palette\/)?([\da-f-]{6,})/i.exec(s); const src = url ? url[1] : s; for (const m of src.matchAll(/(?<![\da-f])([\da-f]{6})(?![\da-f])/gi)) out.push(hex(unhex(m[1]))); }
  return out;
}
function parseJSON(o) { const out = []; JSON.stringify(o, (k, v) => { if (typeof v === "string") out.push(...parseText(v)); return v; }); return out; }
function parseASE(buf) {
  const v = new DataView(buf); if (String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)) !== "ASEF") throw new Error("Not an ASE file");
  const n = v.getUint32(8), out = []; let o = 12;
  for (let b = 0; b < n && o < buf.byteLength; b++) {
    const type = v.getUint16(o), len = v.getUint32(o + 2); let p = o + 6;
    if (type === 1) {
      const nl = v.getUint16(p); p += 2 + nl * 2; const model = String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(p + i))); p += 4; const f = (i) => v.getFloat32(p + i * 4);
      if (model === "RGB ") out.push(hex([f(0), f(1), f(2)].map((x) => x * 255)));
      else if (model === "CMYK") { const [c, m, y, k] = [0, 1, 2, 3].map(f); out.push(hex([c, m, y].map((x) => 255 * (1 - x) * (1 - k)))); }
      else if (model === "Gray") out.push(hex([f(0) * 255, f(0) * 255, f(0) * 255]));
      else if (model === "LAB ") out.push(hex(cielab2rgb(f(0) * 100, f(1), f(2))));
    }
    o += 6 + len;
  }
  return out;
}
function parseACO(buf) {
  const v = new DataView(buf), n = v.getUint16(2), out = [];
  for (let i = 0; i < n; i++) {
    const o = 4 + i * 10; if (o + 10 > buf.byteLength) break;
    const sp = v.getUint16(o), w = v.getUint16(o + 2), x = v.getUint16(o + 4), y = v.getUint16(o + 6), z = v.getUint16(o + 8);
    if (sp === 0) out.push(hex([w, x, y].map((q) => q / 257)));
    else if (sp === 1) out.push(hex(hsv2rgb(w / 182.04, x / 65535, y / 65535)));
    else if (sp === 2) { const [c, m, ye, k] = [w, x, y, z].map((q) => 1 - q / 65535); out.push(hex([c, m, ye].map((q) => 255 * (1 - q) * (1 - k)))); }
    else if (sp === 7) out.push(hex(cielab2rgb(w / 100, v.getInt16(o + 4) / 100, v.getInt16(o + 6) / 100)));
    else if (sp === 8) { const g = 255 * (1 - w / 10000); out.push(hex([g, g, g])); }
  }
  return out;
}
const parseGPL = (s) => [...s.matchAll(/^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/gm)].map((m) => hex([+m[1], +m[2], +m[3]]));
async function parseSwatches(file) {
  const ent = (await X.readZip(file)).find((e) => /swatches\.json$/i.test(e.name)); if (!ent) throw new Error("No Swatches.json inside");
  const j = JSON.parse(new TextDecoder().decode(ent.data)), arr = Array.isArray(j) ? j : [j];
  return arr.flatMap((p) => (p.swatches || []).filter(Boolean).map((s) => hex(hsv2rgb((s.hue || 0) * 360, s.saturation || 0, s.brightness || 0))));
}
async function parseImage(file) {
  const img = await createImageBitmap(file), k = 160 / Math.max(img.width, img.height), c = new OffscreenCanvas(Math.max(1, Math.round(img.width * k)), Math.max(1, Math.round(img.height * k))), x = c.getContext("2d");
  x.drawImage(img, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push([d[i], d[i + 1], d[i + 2]]);
  return dedupe(kmeans(px, 10)).slice(0, 6).map(hex);
}
async function importPalette(file) {
  const n = file.name.toLowerCase(); let cols = [];
  try {
    if (n.endsWith(".ase")) cols = parseASE(await file.arrayBuffer());
    else if (n.endsWith(".aco")) cols = parseACO(await file.arrayBuffer());
    else if (n.endsWith(".swatches")) cols = await parseSwatches(file);
    else if (n.endsWith(".gpl")) cols = parseGPL(await file.text());
    else if (n.endsWith(".json")) cols = parseJSON(JSON.parse(await file.text()));
    else if (/^image\//.test(file.type) && !/svg/.test(file.type)) cols = await parseImage(file);
    else cols = parseText(await file.text());
  } catch (e) { return toast(e.message || "Couldn’t read that palette"); }
  usePalette(cols, file.name);
}
function usePalette(cols, from) {
  cols = cols.filter((v, i, a) => a.indexOf(v) === i).slice(0, 10);
  if (cols.length < 2) return toast("Found fewer than two colours there");
  S.palette = cols; changed(); toast(`${cols.length} colours imported${from ? " from " + from : ""}`);
}
drop($("#palDrop"), ".ase,.aco,.gpl,.swatches,.json,.css,.scss,.txt,.js,image/*", importPalette);
$("#palPasteGo").addEventListener("click", () => usePalette(parseText($("#palPaste").value), "your list"));
$("#palPaste").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#palPasteGo").click(); });
addEventListener("paste", (e) => { if (e.target.closest?.("input,textarea")) return; const t = e.clipboardData?.getData("text"); if (t && parseText(t).length >= 2) usePalette(parseText(t), "the clipboard"); });

// ---------------------------------------------------------------- palette export
function paletteFiles() {
  const nm = names().map(tok), H = S.palette, sc = rgbs().map(scale), base = slug(S.name);
  const css = `/* ${S.name} — brand colours */\n:root {\n${nm.map((n, i) => `  --${n}: ${H[i]};`).join("\n")}\n\n${nm.map((n, i) => sc[i].map((h, j) => `  --${n}-${STEPS[j]}: ${h};`).join("\n")).join("\n\n")}\n\n  --font-headline: ${fontCSS(S.fontH)};\n  --font-body: ${fontCSS(S.fontB)};\n}\n`;
  const scss = nm.map((n, i) => `$${n}: ${H[i]};`).join("\n") + `\n\n$palette: (\n${nm.map((n, i) => `  "${n}": (${sc[i].map((h, j) => `${STEPS[j]}: ${h}`).join(", ")}),`).join("\n")}\n);\n`;
  const tw = `// tailwind.config.js (v3)\nmodule.exports = {\n  theme: { extend: { colors: {\n${nm.map((n, i) => `    "${n}": { DEFAULT: "${H[i]}", ${sc[i].map((h, j) => `${STEPS[j]}: "${h}"`).join(", ")} },`).join("\n")}\n  } } }\n};\n\n/* Tailwind v4 — paste into your CSS */\n@theme {\n${nm.map((n, i) => `  --color-${n}: ${H[i]};`).join("\n")}\n}\n`;
  const json = JSON.stringify({ $description: `${S.name} design tokens (W3C DTCG)`, color: Object.fromEntries(nm.map((n, i) => [n, { $type: "color", $value: H[i], ...Object.fromEntries(sc[i].map((h, j) => [STEPS[j], { $type: "color", $value: h }])) }])), font: { headline: { $type: "fontFamily", $value: S.fontH }, body: { $type: "fontFamily", $value: S.fontB } } }, null, 2);
  const figma = JSON.stringify({ global: { color: Object.fromEntries(nm.map((n, i) => [n, { value: H[i], type: "color" }])), fontFamilies: { headline: { value: S.fontH, type: "fontFamilies" }, body: { value: S.fontB, type: "fontFamilies" } } } }, null, 2);
  const gpl = `GIMP Palette\nName: ${S.name}\nColumns: ${H.length}\n#\n` + rgbs().map((c, i) => `${c.map((v) => String(v).padStart(3)).join(" ")}\t${names()[i]}`).join("\n") + "\n";
  const txt = H.join("\n") + "\n";
  return {
    ase: { name: base + ".ase", data: ase() }, aco: { name: base + ".aco", data: aco() }, gpl: { name: base + ".gpl", data: gpl }, swatches: { name: base + ".swatches", data: procreate() },
    css: { name: base + ".css", data: css }, scss: { name: "_" + base + ".scss", data: scss }, tailwind: { name: base + "-tailwind.txt", data: tw }, json: { name: base + ".tokens.json", data: json },
    figma: { name: base + "-figma-tokens.json", data: figma }, svg: { name: base + "-swatches.svg", data: svgSheet() }, txt: { name: base + "-hex.txt", data: txt },
  };
}
function ase() {
  const nm = names(), parts = [];
  const h = new DataView(new ArrayBuffer(12)); "ASEF".split("").forEach((c, i) => h.setUint8(i, c.charCodeAt(0))); h.setUint16(4, 1); h.setUint32(8, S.palette.length); parts.push(new Uint8Array(h.buffer));
  rgbs().forEach((c, i) => {
    const name = nm[i] + "\0", len = 2 + name.length * 2 + 4 + 12 + 2, b = new DataView(new ArrayBuffer(6 + len)); let o = 6;
    b.setUint16(0, 1); b.setUint32(2, len); b.setUint16(o, name.length); o += 2; for (const ch of name) { b.setUint16(o, ch.charCodeAt(0)); o += 2; }
    "RGB ".split("").forEach((ch) => b.setUint8(o++, ch.charCodeAt(0))); c.forEach((v) => { b.setFloat32(o, v / 255); o += 4; }); b.setUint16(o, 2); parts.push(new Uint8Array(b.buffer));
  });
  return cat(parts);
}
function aco() {
  const nm = names(), c = rgbs(), parts = [];
  const v1 = new DataView(new ArrayBuffer(4 + c.length * 10)); v1.setUint16(0, 1); v1.setUint16(2, c.length);
  c.forEach((rgb, i) => { const o = 4 + i * 10; v1.setUint16(o, 0); rgb.forEach((x, j) => v1.setUint16(o + 2 + j * 2, x * 257)); }); parts.push(new Uint8Array(v1.buffer));
  const hd = new DataView(new ArrayBuffer(4)); hd.setUint16(0, 2); hd.setUint16(2, c.length); parts.push(new Uint8Array(hd.buffer));
  c.forEach((rgb, i) => { const s = nm[i], d = new DataView(new ArrayBuffer(10 + 4 + (s.length + 1) * 2)); rgb.forEach((x, j) => d.setUint16(2 + j * 2, x * 257)); d.setUint32(10, s.length + 1); [...s].forEach((ch, k) => d.setUint16(14 + k * 2, ch.charCodeAt(0))); parts.push(new Uint8Array(d.buffer)); });
  return cat(parts);
}
function procreate() {
  const sw = rgbs().map((c) => { const [h, s, v] = rgb2hsv(c); return { hue: h / 360, saturation: s, brightness: v, alpha: 1, colorSpace: 0 }; });
  while (sw.length < 30) sw.push(null);
  return X.makeZip([{ name: "Swatches.json", data: JSON.stringify([{ name: S.name, swatches: sw }]) }]);
}
const cat = (parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
function svgSheet() {
  const nm = names(), w = 240, h = 320, W = S.palette.length * w, f = fontCSS(S.fontB).replace(/"/g, "'");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="${f}">${rgbs().map((c, i) => `<g transform="translate(${i * w} 0)"><rect width="${w}" height="220" fill="${hex(c)}"/><rect y="220" width="${w}" height="100" fill="#fff"/><text x="16" y="252" font-size="20" font-weight="700" fill="#111">${hex(c)}</text><text x="16" y="276" font-size="13" fill="#555">${esc(nm[i])} · ${ROLES[i]}</text><text x="16" y="298" font-size="12" fill="#888">RGB ${c.join(" ")} · CMYK ${cmyk(c).join(" ")}</text></g>`).join("")}</svg>`;
}
async function svgToPng(svg, k = 2) { const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); await img.decode(); const c = document.createElement("canvas"); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return X.canvasBlob(c); }
$$("#palEx [data-pal]").forEach((b) => b.addEventListener("click", async () => {
  const k = b.dataset.pal;
  if (k === "png") return download(await svgToPng(svgSheet()), slug(S.name) + "-swatches.png");
  const f = paletteFiles()[k], type = { svg: "image/svg+xml", css: "text/css", json: "application/json", figma: "application/json" }[k] || (f.data instanceof Uint8Array || f.data instanceof Blob ? "application/octet-stream" : "text/plain");
  download(f.data instanceof Blob ? f.data : new Blob([f.data], { type }), f.name);
  if (k === "css") copy(f.data, "CSS downloaded and copied");
}));

// ================================================================== brand book
const PAGES = [["cover", "Cover"], ["about", "About"], ["logo", "Logo"], ["space", "Clear space"], ["misuse", "Logo don’ts"], ["colour", "Colour"], ["access", "Tints & contrast"], ["type", "Typography"], ["apps", "Applications"], ["motion", "Motion"], ["end", "Back cover"]];
const on = (id) => S.pages[id] !== false;
function renderPageList() {
  $("#pageList").innerHTML = PAGES.map(([id, n]) => `<label><input type="checkbox" data-pg="${id}"${on(id) ? " checked" : ""}>${n}</label>`).join("");
  $$("#pageList input").forEach((c) => c.addEventListener("change", () => { S.pages[c.dataset.pg] = c.checked; changed(); }));
}
$("#bookTheme").value = S.theme; $("#bookTheme").addEventListener("change", (e) => { S.theme = e.target.value; changed(); });
const marks = {}; const mark = (col) => (marks[col] ||= placeholderLogo(col));
const F = (w, s, body) => `${w} ${Math.round(s)}px ${fontCSS(body ? S.fontB : S.fontH)}`;
function txt(x, s, X0, Y0, size, w, col, body, align = "left", base = "alphabetic") { x.font = F(w, size, body); x.fillStyle = col; x.textAlign = align; x.textBaseline = base; x.fillText(s, X0, Y0); }
function fitTxt(x, s, maxW, size, w, body) { let z = size; x.font = F(w, z, body); while (x.measureText(s).width > maxW && z > 8) { z *= 0.94; x.font = F(w, z, body); } return z; }
function wrap(x, s, X0, Y0, maxW, size, lh, w, col, body, maxLines = 12) {
  x.font = F(w, size, body); x.fillStyle = col; x.textAlign = "left"; x.textBaseline = "alphabetic";
  const words = String(s).split(/\s+/); let line = "", y = Y0, n = 0;
  for (const wd of words) { const t = line ? line + " " + wd : wd; if (x.measureText(t).width > maxW && line) { x.fillText(line, X0, y); y += lh; line = wd; if (++n >= maxLines) return y; } else line = t; }
  if (line) x.fillText(line, X0, y); return y + lh;
}
function rr(x, X0, Y0, w, h, r) { x.beginPath(); x.roundRect(X0, Y0, w, h, r); }
function theLogo(col) { return logo || mark(col); }
function chrome(x, idx, title, T) {
  x.fillStyle = T.paper; x.fillRect(0, 0, 1920, 1080);
  txt(x, `${S.name} — Brand guidelines`, 96, 92, 22, 600, T.sub, true);
  txt(x, String(idx).padStart(2, "0"), 1824, 92, 22, 600, T.sub, true, "right");
  if (title) txt(x, title, 96, 220, 84, 800, T.ink, false);
  x.fillStyle = T.line; x.fillRect(96, 1000, 1728, 2);
}
function drawPage(x, id, idx, d) {
  const dark = S.theme === "dark", T = dark ? { paper: hex(d.dark), ink: hex(d.light), sub: "rgba(255,255,255,.55)", line: "rgba(255,255,255,.14)", card: "rgba(255,255,255,.06)" } : { paper: "#FBFBFA", ink: "#141416", sub: "rgba(0,0,0,.5)", line: "rgba(0,0,0,.1)", card: "#F0F0EE" };
  const P = hex(d.primary), DK = hex(d.dark), LT = hex(d.light);
  x.save();
  if (id === "cover") {
    x.fillStyle = DK; x.fillRect(0, 0, 1920, 1080);
    const g = x.createRadialGradient(1500, 200, 10, 1500, 200, 1200); g.addColorStop(0, P + "66"); g.addColorStop(1, P + "00"); x.fillStyle = g; x.fillRect(0, 0, 1920, 1080);
    drawLogo(x, theLogo(LT), 960, 430, 380);
    const z = fitTxt(x, S.name, 1500, 120, 800); txt(x, S.name, 960, 760, z, 800, LT, false, "center");
    if (S.tagline) { fitTxt(x, S.tagline, 1400, 42, 500, true); x.fillStyle = "rgba(255,255,255,.7)"; x.fillText(S.tagline, 960, 830); }
    txt(x, `Brand guidelines · ${new Date().getFullYear()}`, 960, 980, 24, 600, "rgba(255,255,255,.5)", true, "center");
  } else if (id === "about") {
    chrome(x, idx, "About the brand", T);
    wrap(x, S.about || S.tagline || "", 96, 340, 1000, 46, 66, 500, T.ink, true, 9);
    x.fillStyle = T.card; rr(x, 1240, 280, 584, 640, 32); x.fill();
    txt(x, "In this book", 1290, 350, 28, 700, T.ink, false);
    PAGES.filter(([p]) => on(p) && p !== "cover").forEach(([, n], i) => txt(x, `${String(i + 2).padStart(2, "0")}   ${n}`, 1290, 420 + i * 50, 26, 500, T.sub, true));
  } else if (id === "logo") {
    chrome(x, idx, "Logo", T);
    const boxes = [["On light", "#FFFFFF", null], ["On dark", DK, null], ["One colour", P, readable(P)]];
    boxes.forEach(([n, bg, tint], i) => { const X0 = 96 + i * 588; x.fillStyle = bg; rr(x, X0, 290, 552, 560, 28); x.fill(); if (bg === "#FFFFFF") { x.strokeStyle = T.line; x.lineWidth = 2; x.stroke(); } drawLogo(x, theLogo(readable(bg)), X0 + 276, 570, 300, tint); txt(x, n, X0, 905, 26, 600, T.sub, true); });
  } else if (id === "space") {
    chrome(x, idx, "Clear space & minimum size", T);
    x.fillStyle = T.card; rr(x, 96, 290, 1050, 640, 28); x.fill();
    const L = theLogo(T.ink), box = 300, h = drawLogo(x, L, 621, 610, box), lw = (L.naturalWidth || L.width), lh = (L.naturalHeight || L.height), k = box / Math.max(lw, lh), w = lw * k, m = Math.min(w, h) * 0.25;
    x.setLineDash([12, 10]); x.strokeStyle = P; x.lineWidth = 3; x.strokeRect(621 - w / 2 - m, 610 - h / 2 - m, w + 2 * m, h + 2 * m); x.setLineDash([]);
    x.fillStyle = P + "33"; x.fillRect(621 - w / 2 - m, 610 - h / 2 - m, m, m); txt(x, "x", 621 - w / 2 - m / 2, 610 - h / 2 - m / 2, Math.max(16, m * 0.6), 700, P, true, "center", "middle");
    wrap(x, "Keep a margin of at least one quarter of the logo’s height clear on every side. Nothing — text, images, edges — enters this space.", 1220, 340, 600, 30, 46, 500, T.ink, true);
    txt(x, "Minimum size", 1220, 640, 30, 700, T.ink, false);
    [[96, "Print · 20 mm"], [64, "Screen · 48 px"], [32, "Favicon · 24 px"]].forEach(([s, n], i) => { drawLogo(x, L, 1270 + i * 190, 770, s); txt(x, n, 1270 + i * 190, 880, 20, 500, T.sub, true, "center"); });
  } else if (id === "misuse") {
    chrome(x, idx, "Please don’t", T);
    const L = theLogo(T.ink), tiles = [["Stretch or squash it", (c) => { c.scale(1.6, 0.6); }], ["Rotate it", (c) => c.rotate(-0.35)], ["Change its colours", null], ["Put it on busy images", null]];
    tiles.forEach(([n, tf], i) => {
      const X0 = 96 + i * 438, cx = X0 + 201, cy = 520;
      x.fillStyle = T.card; rr(x, X0, 290, 402, 470, 28); x.fill();
      x.save(); x.beginPath(); x.roundRect(X0, 290, 402, 470, 28); x.clip();
      if (i === 3) { for (let k = 0; k < 40; k++) { x.fillStyle = S.palette[k % S.palette.length]; x.globalAlpha = 0.85; x.beginPath(); x.arc(X0 + ((k * 97) % 402), 290 + ((k * 53) % 470), 30 + (k % 5) * 16, 0, 7); x.fill(); } x.globalAlpha = 1; }
      x.translate(cx, cy); if (tf) tf(x); x.translate(-cx, -cy);
      drawLogo(x, L, cx, cy, 220, i === 2 ? "#7CFC00" : null); x.restore();
      x.strokeStyle = "#FF3B30"; x.lineWidth = 8; x.lineCap = "round"; x.beginPath(); x.moveTo(X0 + 340, 320); x.lineTo(X0 + 380, 360); x.moveTo(X0 + 380, 320); x.lineTo(X0 + 340, 360); x.stroke();
      txt(x, n, X0, 810, 26, 600, T.ink, true);
    });
  } else if (id === "colour") {
    chrome(x, idx, "Colour", T);
    const p = d.p, n = p.length, w = (1728 - (n - 1) * 20) / n, nm = names();
    p.forEach((c, i) => {
      const X0 = 96 + i * (w + 20); x.fillStyle = hex(c); rr(x, X0, 290, w, 430, 24); x.fill(); if (lum(c) > 0.85) { x.strokeStyle = T.line; x.lineWidth = 2; x.stroke(); }
      txt(x, ROLES[i], X0 + 24, 340, 24, 600, readable(hex(c)), true);
      const s = Math.min(34, w / 6); txt(x, hex(c), X0, 780, s, 800, T.ink, false);
      [nm[i], `RGB ${c.join(" ")}`, `CMYK ${cmyk(c).join(" ")}`, oklch(c)].forEach((l, j) => { x.font = F(500, Math.min(22, w / 9), true); x.fillStyle = T.sub; x.textAlign = "left"; x.fillText(l, X0, 830 + j * 36, w); });
    });
  } else if (id === "access") {
    chrome(x, idx, "Tints & contrast", T);
    const p = d.p.slice(0, 6), rowH = Math.min(70, 420 / p.length);
    p.forEach((c, i) => scale(c).forEach((h, j) => { x.fillStyle = h; x.fillRect(96 + j * 90, 280 + i * (rowH + 8), 86, rowH); }));
    STEPS.forEach((s, j) => txt(x, String(s), 96 + j * 90 + 43, 270, 16, 500, T.sub, true, "center"));
    txt(x, "Readable pairs", 1150, 300, 30, 700, T.ink, false);
    const pairs = []; d.p.forEach((a) => d.p.forEach((b) => { if (a !== b) { const r = contrast(a, b); if (r >= 3) pairs.push([a, b, r]); } }));
    pairs.sort((a, b) => b[2] - a[2]).slice(0, 7).forEach(([a, b, r], i) => { const Y0 = 340 + i * 88; x.fillStyle = hex(b); rr(x, 1150, Y0, 420, 72, 14); x.fill(); txt(x, "Aa  Text", 1176, Y0 + 47, 30, 700, hex(a), false); txt(x, `${r.toFixed(1)} : 1 · ${r >= 7 ? "AAA" : r >= 4.5 ? "AA" : "AA large"}`, 1600, Y0 + 46, 24, 600, T.ink, true); });
    if (!pairs.length) wrap(x, "No pair in this palette reaches 3 : 1 — add a darker or lighter colour for text.", 1150, 360, 620, 26, 38, 500, T.sub, true);
  } else if (id === "type") {
    chrome(x, idx, "Typography", T);
    txt(x, "Aa", 96, 640, 340, 800, hex(d.primary), false);
    txt(x, S.fontH, 700, 330, 44, 700, T.ink, false); txt(x, "Headlines", 700, 372, 22, 500, T.sub, true);
    txt(x, "ABCDEFGHIJKLMNOPQRSTUVWXYZ", 700, 450, 38, 700, T.ink, false); txt(x, "abcdefghijklmnopqrstuvwxyz 0123456789", 700, 502, 38, 500, T.ink, false);
    txt(x, S.fontB, 700, 610, 34, 700, T.ink, true); txt(x, "Body text", 700, 646, 22, 500, T.sub, true);
    wrap(x, S.about || "The quick brown fox jumps over the lazy dog.", 700, 700, 1080, 28, 42, 400, T.ink, true, 3);
    [["Display", 64, 800, false], ["Heading", 40, 700, false], ["Body", 22, 400, true], ["Caption", 16, 500, true]].forEach(([n, s, w, b], i) => { txt(x, n, 96 + i * 440, 910, Math.min(s, 40), w, T.ink, b); txt(x, `${s} px · ${w}`, 96 + i * 440, 950, 18, 500, T.sub, true); });
  } else if (id === "apps") {
    chrome(x, idx, "In use", T);
    // business card
    x.save(); x.shadowColor = "rgba(0,0,0,.18)"; x.shadowBlur = 30; x.shadowOffsetY = 10; x.fillStyle = DK; rr(x, 96, 290, 600, 345, 18); x.fill(); x.restore();
    drawLogo(x, theLogo(LT), 170, 360, 70); txt(x, S.name, 136, 560, 34, 800, LT, false); txt(x, S.tagline || "", 136, 598, 18, 500, "rgba(255,255,255,.65)", true);
    x.fillStyle = P; x.fillRect(96, 625, 600, 10);
    // social post
    x.fillStyle = P; rr(x, 96, 670, 290, 290, 18); x.fill(); drawLogo(x, theLogo(readable(P)), 241, 770, 120, readable(P)); fitTxt(x, S.tagline || S.name, 250, 22, 700, false); x.fillStyle = readable(P); x.textAlign = "center"; x.fillText(S.tagline || S.name, 241, 900);
    // app icon
    x.save(); x.shadowColor = "rgba(0,0,0,.2)"; x.shadowBlur = 24; x.shadowOffsetY = 8; const gi = x.createLinearGradient(420, 690, 650, 940); gi.addColorStop(0, P); gi.addColorStop(1, hex(d.accent)); x.fillStyle = gi; rr(x, 420, 690, 250, 250, 56); x.fill(); x.restore();
    drawLogo(x, theLogo("#fff"), 545, 815, 140, "#ffffff");
    // website hero
    x.fillStyle = T.card; rr(x, 760, 290, 1064, 670, 22); x.fill();
    x.fillStyle = LT; rr(x, 790, 330, 1004, 600, 14); x.fill(); x.fillStyle = "rgba(0,0,0,.06)"; x.fillRect(790, 330, 1004, 44);
    [0, 1, 2].forEach((k) => { x.fillStyle = ["#FF5F57", "#FEBC2E", "#28C840"][k]; x.beginPath(); x.arc(815 + k * 22, 352, 7, 0, 7); x.fill(); });
    drawLogo(x, theLogo(DK), 845, 420, 44); txt(x, S.name, 880, 428, 22, 700, DK, false, "left", "middle");
    const hz = fitTxt(x, S.tagline || S.name, 640, 64, 800, false); x.fillStyle = DK; x.textAlign = "left"; x.textBaseline = "alphabetic"; x.fillText(S.tagline || S.name, 830, 600);
    wrap(x, S.about || "", 830, 660, 640, 22, 32, 400, "rgba(0,0,0,.6)", true, 3);
    x.fillStyle = P; rr(x, 830, 790, 210, 62, 31); x.fill(); txt(x, "Get started", 935, 822, 22, 700, readable(P), true, "center", "middle");
    const gh = x.createLinearGradient(1500, 450, 1760, 880); d.p.slice(0, 3).forEach((c, k, a) => gh.addColorStop(k / Math.max(1, a.length - 1), hex(c))); x.fillStyle = gh; rr(x, 1500, 440, 260, 440, 28); x.fill();
  } else if (id === "motion") {
    chrome(x, idx, "Motion", T);
    wrap(x, "The logo arrives with confidence: a quick scale-in, a light sweep, then the name. Use the exported videos rather than re-animating by hand.", 96, 310, 1300, 28, 42, 500, T.ink, true, 2);
    const tpl = byId("logoReveal"), Pp = animProps(tpl, { text: "name", sub: "tagline" }, hex(d.dark));
    [0.15, 0.35, 0.55, 0.75, 0.95].forEach((f, i) => {
      const c = new OffscreenCanvas(640, 360), cx = c.getContext("2d"); tpl.draw(cx, tpl.dur * f, 640, 360, Pp);
      x.save(); rr(x, 96 + i * 350, 440, 330, 186, 16); x.clip(); x.drawImage(c, 96 + i * 350, 440, 330, 186); x.restore();
      txt(x, `${(tpl.dur * f).toFixed(1)} s`, 96 + i * 350, 660, 20, 500, T.sub, true);
    });
    txt(x, "Included animations", 96, 760, 30, 700, T.ink, false);
    ANIMS.forEach((a, i) => txt(x, `${byId(a.tpl).name} · ${byId(a.tpl).dur}s`, 96 + (i % 4) * 440, 820 + Math.floor(i / 4) * 44, 22, 500, T.sub, true));
  } else if (id === "end") {
    x.fillStyle = hex(d.primary); x.fillRect(0, 0, 1920, 1080);
    drawLogo(x, theLogo(readable(hex(d.primary))), 960, 480, 240, readable(hex(d.primary)));
    txt(x, S.name, 960, 700, 48, 800, readable(hex(d.primary)), false, "center");
    txt(x, "Made with eternldraft Brand Kit", 960, 980, 20, 500, readable(hex(d.primary)) === "#ffffff" ? "rgba(255,255,255,.6)" : "rgba(0,0,0,.5)", true, "center");
  }
  x.restore();
}
function renderBook() {
  const d = derived(), list = PAGES.filter(([id]) => on(id));
  const book = $("#book");
  if (book.children.length !== list.length || [...book.children].some((f, i) => f.dataset.pg !== list[i][0])) book.innerHTML = list.map(([id, n], i) => `<figure data-pg="${id}"><canvas width="1600" height="900" aria-label="${n} page"></canvas><figcaption><span>${n}</span><span>${i + 1} / ${list.length}</span></figcaption></figure>`).join("");
  list.forEach(([id], i) => { const c = book.children[i].querySelector("canvas"), x = c.getContext("2d"); x.setTransform(1600 / 1920, 0, 0, 900 / 1080, 0, 0); drawPage(x, id, i + 1, d); });
}
async function pageCanvases(W = 1920, H = 1080) {
  await fontsReady(); const d = derived();
  return PAGES.filter(([id]) => on(id)).map(([id, n], i) => { const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.scale(W / 1920, H / 1080); drawPage(x, id, i + 1, d); return { c, id, n }; });
}
async function bookPDF() { const pages = await pageCanvases(); return X.makePDF(pages.map((p) => ({ canvas: p.c, wPt: 960, hPt: 540 })), { title: `${S.name} — Brand guidelines` }); }
async function exportPDF() { $("#bookMsg").textContent = "Making the PDF…"; const b = await bookPDF(); download(b, slug(S.name) + "-brand-book.pdf"); $("#bookMsg").textContent = `Saved ${slug(S.name)}-brand-book.pdf · ${X.bytes(b.size)}`; }
$("#pdfBtn").addEventListener("click", exportPDF); $("#tbPdf").addEventListener("click", exportPDF);
$("#pngsBtn").addEventListener("click", async () => {
  $("#bookMsg").textContent = "Rendering pages…"; const pages = await pageCanvases(), files = [];
  for (const [i, p] of pages.entries()) files.push({ name: `${String(i + 1).padStart(2, "0")}-${p.id}.png`, data: new Uint8Array(await (await X.canvasBlob(p.c)).arrayBuffer()) });
  const z = X.makeZip(files); download(z, slug(S.name) + "-brand-book-pages.zip"); $("#bookMsg").textContent = `Saved ${files.length} pages · ${X.bytes(z.size)}`;
});

// ================================================================== animations
const ANIMS = [
  { tpl: "logoReveal", text: "name", sub: "tagline" }, { tpl: "logo3d", text: "name" }, { tpl: "logoParticles" }, { tpl: "logoSlices" },
  { tpl: "logoWipe" }, { tpl: "logoGlitch" }, { tpl: "logoStamp" }, { tpl: "kinetic", text: "name" },
  { tpl: "typewriter", text: "tagline" }, { tpl: "letters", text: "name" }, { tpl: "gradient", text: "name" }, { tpl: "lowerthird", text: "name", sub: "tagline" },
  { tpl: "paletteReveal", text: "name" }, { tpl: "typeSpecimen" }, { tpl: "socialIntro", text: "name", sub: "tagline" }, { tpl: "mesh" },
  { tpl: "logoBounce", text: "name" }, { tpl: "logoZoom", text: "name" }, { tpl: "logoInk", text: "name" }, { tpl: "logoNeon", text: "name" },
  { tpl: "logoSpin", text: "name" }, { tpl: "logoBlinds", text: "name" }, { tpl: "logoTrace", text: "name" }, { tpl: "logoPulse" },
  { tpl: "blurIn", text: "name", sub: "tagline" }, { tpl: "scramble", text: "name" }, { tpl: "tracking", text: "name", sub: "tagline" }, { tpl: "trLogo" },
  { tpl: "logoRays", text: "name" }, { tpl: "logoShatter", text: "name" }, { tpl: "logoCurtain", text: "name" }, { tpl: "logoOrbit", text: "name" },
  { tpl: "logoType", text: "name", sub: "tagline" }, { tpl: "logoMosaic" }, { tpl: "logoSheen", text: "name" }, { tpl: "circleText", text: "tagline" },
  { tpl: "liquid", text: "name" }, { tpl: "boxReveal", text: "name", sub: "tagline" }, { tpl: "story", text: "tagline", sub: "name" }, { tpl: "endCard" },
];
let three3d = null, shapes = null, L3D = null, threeBusy = false;
async function ensure3D() {
  if (three3d || threeBusy) return; threeBusy = true;
  try {
    L3D ||= await import("/assets/kit/logo3d.js");
    const t = new L3D.Logo3D();
    if (!shapes) shapes = logoFile ? (await L3D.readLogo(logoFile)).shapes : L3D.shapesFromSVG(await (await fetch("/logo.svg")).text());
    t.setShapes(shapes, { depth: 0.16, bevel: 0.03 }); const d = derived(); t.setLook(S.aLook, { c1: hex(d.primary), c2: hex(d.accent) }); three3d = t;
  } catch (e) { console.warn(e); } finally { threeBusy = false; }
}
function animBg(d) { return S.aBg === "none" ? null : S.aBg === "dark" ? hex(d.dark) : S.aBg === "light" ? hex(d.light) : hex(d.primary); }
function animProps(tpl, a, bgOverride) {
  const d = derived(), bg = bgOverride !== undefined ? bgOverride : animBg(d);
  const ink = bg ? readable(bg) === "#111111" ? hex(d.dark) : hex(d.light) : S.aBg === "none" ? (lum(d.primary) > 0.5 ? hex(d.dark) : hex(d.light)) : hex(d.light);
  return { text: a.text ? S[a.text] || "" : "", sub: a.sub ? S[a.sub] || "" : "", c1: hex(d.primary), c2: hex(d.accent), c3: hex(d.third), ink, bg, font: fontCSS(S.fontH), font2: fontCSS(S.fontB), logo, dur: tpl.dur, ease: E.outCubic, tintLogo: false, three: three3d, palette: S.palette, _mark: mark(ink) };
}
function sizeFor(tpl) { if (S.aSize !== "auto") return S.aSize.split("x").map(Number); return tpl.size || [1920, 1080]; }
function renderCards() {
  $("#acards").innerHTML = ANIMS.map((a, i) => { const t = byId(a.tpl); return `<div class="acard" data-a="${i}"><div class="cv checker"><canvas aria-label="${t.name} preview"></canvas></div><b>${t.name}</b><div class="acts"><button class="btn" data-f="webm">WebM</button><button class="btn" data-f="mp4">MP4</button><button class="btn" data-f="gif">GIF</button></div><div class="bar" hidden><i></i></div></div>`; }).join("");
  $$("#acards .acard").forEach((card) => { const t = byId(ANIMS[+card.dataset.a].tpl), [w, h] = sizeFor(t), k = Math.min(400 / w, 225 / h), c = card.querySelector("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k); io.observe(card); });
}
const visible = new Set();
const io = new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target))));
let busy = 0;
(function loop(now) {
  requestAnimationFrame(loop);
  if (S.view !== "anim" || busy) return;
  for (const card of visible) {
    const a = ANIMS[+card.dataset.a], tpl = byId(a.tpl), c = card.querySelector("canvas"), x = c.getContext("2d");
    if (tpl.needs3d && !three3d) ensure3D();
    const t = (now / 1000) % (tpl.dur + 0.6); x.save(); x.clearRect(0, 0, c.width, c.height); try { tpl.draw(x, Math.min(t, tpl.dur - 1e-3), c.width, c.height, animProps(tpl, a)); } catch (e) { console.warn(e); } x.restore();
  }
})(0);
async function renderAnim(a, fmt, onProgress, signal) {
  const tpl = byId(a.tpl); if (tpl.needs3d) { await ensure3D(); }
  const [W, H] = sizeFor(tpl).map(X.even), alpha = !animBg(derived()) && fmt !== "mp4" && !tpl.opaque;
  let w = W, h = H; if (fmt === "gif") { const k = Math.min(1, 640 / W); w = X.even(W * k); h = X.even(H * k); }
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d", { willReadFrequently: fmt === "gif" });
  const bgFor = fmt === "mp4" && !animBg(derived()) ? hex(derived().dark) : undefined, P = animProps(tpl, a, bgFor);
  const fps = fmt === "gif" ? 25 : 30, frames = Math.round(tpl.dur * fps);
  const draw = (i, t) => { x.save(); x.clearRect(0, 0, w, h); tpl.draw(x, t, w, h, P); x.restore(); };
  const o = { canvas: c, fps, frames, draw, onProgress, signal };
  const blob = fmt === "gif" ? await X.encodeGIF({ ...o, alpha }) : await X.encodeVideo({ ...o, format: fmt, alpha });
  return { blob, name: `${slug(S.name)}-${tpl.id}-${w}x${h}.${fmt}` };
}
$("#acards").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-f]"); if (!b || busy) return;
  const card = b.closest(".acard"), a = ANIMS[+card.dataset.a], bar = card.querySelector(".bar"), fill = bar.querySelector("i");
  busy++; bar.hidden = false; $$("[data-f]", card).forEach((x) => (x.disabled = true));
  try { const r = await renderAnim(a, b.dataset.f, (p) => (fill.style.width = p * 100 + "%")); download(r.blob, r.name); toast(`Saved ${r.name} · ${X.bytes(r.blob.size)}`); }
  catch (err) { console.error(err); toast("Export failed: " + err.message); }
  finally { busy--; bar.hidden = true; fill.style.width = "0"; $$("[data-f]", card).forEach((x) => (x.disabled = false)); }
});
async function animZipFiles(fmts, progress, signal) {
  const files = [];
  for (const [i, a] of ANIMS.entries()) for (const [j, f] of fmts.entries()) {
    const r = await renderAnim(a, f, (p) => progress((i * fmts.length + j + p) / (ANIMS.length * fmts.length), byId(a.tpl).name), signal);
    files.push({ name: "animations/" + r.name, data: new Uint8Array(await r.blob.arrayBuffer()) });
  }
  return files;
}
function progressSheet(title) {
  const ctl = new AbortController(), s = sheet(`<h3>${title}</h3><p class="note" id="pgMsg">Starting…</p><div class="exbar"><i id="pgBar"></i></div><div style="margin-top:12px"><button class="btn" id="pgCancel">Cancel</button></div>`, title);
  $("#pgCancel", s.el).addEventListener("click", () => ctl.abort()); s.el.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) ctl.abort(); });
  return { ctl, set: (p, m) => { $("#pgBar", s.el).style.width = (p * 100).toFixed(1) + "%"; if (m) $("#pgMsg", s.el).textContent = m; }, s };
}
$("#animAll").addEventListener("click", async () => {
  if (busy) return; busy++; const fmts = S.aFmt === "both" ? ["webm", "mp4"] : [S.aFmt], ps = progressSheet("Exporting animations");
  try { const files = await animZipFiles(fmts, (p, n) => ps.set(p, `Rendering ${n}… ${Math.round(p * 100)}%`), ps.ctl.signal); const z = X.makeZip(files); download(z, slug(S.name) + "-animations.zip"); ps.set(1, `Saved ${files.length} files · ${X.bytes(z.size)}`); }
  catch (e) { ps.set(0, e.name === "AbortError" ? "Cancelled" : "Failed: " + e.message); }
  finally { busy--; }
});
[["aBg", "aBg"], ["aSize", "aSize"], ["aFmt", "aFmt"]].forEach(([id, k]) => { $("#" + id).value = S[k]; $("#" + id).addEventListener("change", (e) => { S[k] = e.target.value; save(); if (k === "aSize") renderCards(); }); });
$("#aLook").value = S.aLook; $("#aLook").addEventListener("change", (e) => { S.aLook = e.target.value; const d = derived(); three3d?.setLook(S.aLook, { c1: hex(d.primary), c2: hex(d.accent) }); save(); });

// ================================================================== full kit
$("#tbKit").addEventListener("click", () => {
  const { el } = sheet(`<h3>Download the brand kit</h3><p class="note">One ZIP with everything, made on your device.</p>
  <div class="stack" style="margin-top:12px">
    <label class="row two"><span>Brand book (PDF)</span><input type="checkbox" id="kPdf" checked></label>
    <label class="row two"><span>Palette files (ASE, ACO, GPL, Procreate, CSS, Tailwind, tokens…)</span><input type="checkbox" id="kPal" checked></label>
    <label class="row two"><span>Logo and fonts you added</span><input type="checkbox" id="kLogo" checked></label>
    <label class="row two"><span>All animations (WebM + MP4) — takes a minute</span><input type="checkbox" id="kAnim"></label>
  </div><div class="exbar" hidden><i></i></div><div style="display:flex;gap:8px;align-items:center;margin-top:14px"><button class="btn pri" id="kGo">Download ZIP</button><span class="msg" id="kMsg" aria-live="polite"></span></div>`, "Download the brand kit");
  $("#kGo", el).addEventListener("click", async () => {
    if (busy) return; busy++; const msg = (m) => ($("#kMsg", el).textContent = m), bar = $(".exbar", el), fill = $(".exbar i", el); $("#kGo", el).disabled = true;
    try {
      const files = [], base = slug(S.name);
      if ($("#kPdf", el).checked) { msg("Brand book…"); files.push({ name: `${base}-brand-book.pdf`, data: new Uint8Array(await (await bookPDF()).arrayBuffer()) }); }
      if ($("#kPal", el).checked) { msg("Palette files…"); for (const f of Object.values(paletteFiles())) files.push({ name: "palette/" + f.name, data: f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data }); files.push({ name: `palette/${base}-swatches.png`, data: new Uint8Array(await (await svgToPng(svgSheet())).arrayBuffer()) }); }
      if ($("#kLogo", el).checked) {
        if (logoFile) files.push({ name: "logo/" + logoFile.name, data: new Uint8Array(await logoFile.arrayBuffer()) });
        const fonts = (await sget("fonts")) || []; for (const f of fonts) if ([S.fontH, S.fontB].includes(f.name)) files.push({ name: "fonts/" + (f.file || f.name + ".ttf"), data: new Uint8Array(f.data) });
      }
      if ($("#kAnim", el).checked) { bar.hidden = false; files.push(...(await animZipFiles(["webm", "mp4"], (p, n) => { fill.style.width = p * 100 + "%"; msg(`Animating ${n}…`); }))); }
      files.push({ name: "README.txt", data: `${S.name} brand kit\n\nColours: ${S.palette.join(", ")}\nHeadline font: ${S.fontH}\nBody font: ${S.fontB}\n\nMade with eternldraft Brand Kit — everything was generated on your device.\n` });
      const z = X.makeZip(files); download(z, base + "-brand-kit.zip"); msg(`Saved ${files.length} files · ${X.bytes(z.size)}`);
    } catch (e) { console.error(e); msg("Failed: " + e.message); }
    finally { busy--; $("#kGo", el).disabled = false; }
  });
});

// ================================================================== views, drop anywhere, wiring
function setView(v) {
  S.view = v; $$("#views [data-view]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.view === v)));
  $("#book").hidden = v !== "book"; $("#acards").hidden = v !== "anim"; save();
}
$$("#views [data-view]").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
const stage = $("#bstage");
["dragenter", "dragover"].forEach((t) => stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.remove("over"); }));
stage.addEventListener("drop", (e) => {
  for (const f of e.dataTransfer.files) {
    const n = f.name.toLowerCase();
    if (/\.(ttf|otf|woff2?)$/.test(n)) addFont(f);
    else if (/\.(ase|aco|gpl|swatches|json|css|scss|txt)$/.test(n)) importPalette(f);
    else if (/^image\//.test(f.type) || n.endsWith(".svg")) setLogo(f);
    else toast("Drop a logo, a font or a palette file");
  }
});
let bookT;
function changed(redrawPalette = true) {
  if (redrawPalette) renderPalette();
  if (three3d) { const d = derived(); three3d.setLook(S.aLook, { c1: hex(d.primary), c2: hex(d.accent) }); }
  clearTimeout(bookT); bookT = setTimeout(renderBook, 120); save();
}
command({ t: "Export brand book PDF", i: "⤓", k: "guidelines pdf", run: exportPDF });
command({ t: "Download the brand kit (ZIP)", i: "▤", k: "zip everything", run: () => $("#tbKit").click() });
command({ t: "Export all animations", i: "▶", k: "logo reveal video webm", run: () => $("#animAll").click() });
command({ t: "Palette from my logo", i: "◐", k: "colours extract", run: () => fromLogo() });
command({ t: "Download Adobe swatches (.ase)", i: "⤓", k: "illustrator photoshop", run: () => $("[data-pal=ase]").click() });
shortcut("B", "Brand book view"); shortcut("A", "Animations view");
addEventListener("keydown", (e) => { if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return; if (e.key === "b") setView("book"); else if (e.key === "a") setView("anim"); });

(async () => {
  savedFonts = await loadSavedFonts(); fontOptions(); await fontsReady();
  const lf = await sget("brand-logo"); if (lf) await setLogo(lf, true);
  renderPalette(); renderPageList(); renderCards(); setView(S.view); renderBook(); paintAll(); save();
})();
