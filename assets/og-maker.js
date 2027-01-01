// Share Image Maker — eternldraft. Open Graph / social share cards from templates: title, description, logo and photo in,
// a 1200 × 630 PNG (or X / square sizes) out, with live link-card previews, crop guides, the meta tags, and a batch ZIP.
import * as X from "/assets/kit/export.js";
import { wrap, fit, lengthNotes, esc, metaTags, parseBatch, slug } from "/assets/og-core.js";
import { SYSTEM_FONTS, loadSavedFonts, saveFont, fontCSS, get as sget, set as sset, del as sdel } from "/assets/kit/store.js";

const { $, $$, toast, download, copy, command, shortcut } = window.ED;
const KEY = "ed-og-v1";
export const SIZES = { og: [1200, 630, "Link preview · 1200 × 630"], x: [1600, 900, "X / Twitter · 1600 × 900"], sq: [1200, 1200, "Square · 1200 × 1200"], li: [1200, 627, "LinkedIn · 1200 × 627"] };
export const THEMES = {
  Midnight: { bg: "#0b0b14", bg2: "#1c1a3a", ink: "#ffffff", accent: "#7c7cff" },
  Paper: { bg: "#f7f5f0", bg2: "#ebe6da", ink: "#1d1d1f", accent: "#e0513b" },
  Ocean: { bg: "#032b4f", bg2: "#0a84ff", ink: "#ffffff", accent: "#64d2ff" },
  Sunset: { bg: "#ff5e62", bg2: "#ff9966", ink: "#ffffff", accent: "#3a0ca3" },
  Forest: { bg: "#0f2a1d", bg2: "#1f5c3a", ink: "#f1f7ed", accent: "#9ef01a" },
  Grape: { bg: "#2a0845", bg2: "#6441a5", ink: "#ffffff", accent: "#ff7ad9" },
  Mono: { bg: "#ffffff", bg2: "#f2f2f4", ink: "#111111", accent: "#111111" },
};
export const TEMPLATES = { classic: "Classic", split: "Photo side", photo: "Full photo", center: "Centred", card: "Card", quote: "Quote", code: "Developer", launch: "Launch" };
const DEF = {
  tpl: "classic", size: "og", theme: "Midnight", ...THEMES.Midnight, font: "System Sans",
  eyebrow: "eternldraft blog", title: "Design systems that scale with your team", desc: "How we went from 40 button styles to one, without slowing anyone down.",
  author: "Asif Khan", site: "eternldraft.app", date: "", logoText: "ed", grad: true, grain: false, guides: false, alt: "", fmt: "png", pageUrl: "https://eternldraft.app/blog/design-systems",
};
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let logo = null, photo = null;

const hostOf = (u) => { try { return new URL(u).host.replace(/^www\./, ""); } catch { return S.site || "example.com"; } };

// ================================================================== drawing
const F = () => fontCSS(S.font);
const font = (w, px, fam = F()) => `${w} ${px}px ${fam}${/(serif|monospace)\s*$/.test(fam) ? "" : /mono|Menlo|Consolas/i.test(fam) ? ", monospace" : /serif|Georgia|Didot/i.test(fam) ? ", serif" : ", sans-serif"}`;
function cover(g, im, x, y, w, h) { const k = Math.max(w / im.width, h / im.height), iw = im.width * k, ih = im.height * k; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); g.restore(); }
function background(g, W, H, c) {
  if (S.grad) { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, c.bg); gr.addColorStop(1, c.bg2); g.fillStyle = gr; } else g.fillStyle = c.bg;
  g.fillRect(0, 0, W, H);
}
let noise;
function grain(g, W, H) {
  if (!S.grain) return;
  if (!noise) { noise = document.createElement("canvas"); noise.width = noise.height = 160; const n = noise.getContext("2d"), d = n.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; } n.putImageData(d, 0, 0); }
  g.save(); g.globalCompositeOperation = "overlay"; g.globalAlpha = 0.12; g.fillStyle = g.createPattern(noise, "repeat"); g.fillRect(0, 0, W, H); g.restore();
}
function mark(g, x, y, s, c) {
  if (logo) { const k = s / Math.max(logo.width, logo.height); g.drawImage(logo, x, y + (s - logo.height * k) / 2, logo.width * k, logo.height * k); return logo.width * k; }
  if (!S.logoText) return 0;
  g.fillStyle = c.accent; g.beginPath(); g.roundRect(x, y, s, s, s * 0.24); g.fill();
  g.fillStyle = contrastInk(c.accent); g.font = font(800, s * (S.logoText.length > 2 ? 0.32 : 0.44)); g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(S.logoText.slice(0, 3), x + s / 2, y + s / 2 + s * 0.02); g.textAlign = "left"; g.textBaseline = "alphabetic"; return s;
}
function lum(hex) { const n = parseInt(hex.slice(1), 16), f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); }
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const contrastInk = (hex) => (lum(hex) > 0.4 ? "#111111" : "#ffffff");
function textBlock(g, txt, { x, y, maxW, maxLines, max, min, weight = 800, color, lh = 1.08, align = "left", fam, dry = false }) {
  if (!txt) return { h: 0, size: 0 };
  const r = fit(txt, { maxW, maxLines, max, min, measureAt: (s, px) => { g.font = font(weight, px, fam); return g.measureText(s).width; } });
  if (dry) return { h: r.lines.length * r.size * lh, size: r.size, cut: r.cut };
  g.font = font(weight, r.size, fam); g.fillStyle = color; g.textAlign = align; g.textBaseline = "top";
  r.lines.forEach((l, i) => g.fillText(l, x, y + i * r.size * lh));
  g.textAlign = "left"; g.textBaseline = "alphabetic"; return { h: r.lines.length * r.size * lh, size: r.size, cut: r.cut };
}
function footer(g, x, y, W, c, s) {
  const lw = mark(g, x, y - s, s, c); g.font = font(600, s * 0.42); g.fillStyle = c.ink; g.textBaseline = "middle";
  const who = [S.author, S.date].filter(Boolean).join(" · "); g.fillText(who || S.site, x + (lw ? lw + s * 0.35 : 0), y - s / 2);
  if (who && S.site) { g.globalAlpha = 0.7; g.textAlign = "right"; g.fillText(S.site, W - x, y - s / 2); g.textAlign = "left"; g.globalAlpha = 1; }
  g.textBaseline = "alphabetic";
}
function eyebrow(g, x, y, c, px, align = "left") { if (!S.eyebrow) return 0; g.font = font(700, px); g.fillStyle = c.accent; g.textAlign = align; g.textBaseline = "top"; g.fillText(S.eyebrow.toUpperCase(), x, y); g.textAlign = "left"; g.textBaseline = "alphabetic"; return px * 1.9; }

/** Draws the card at W × H. Returns info about fitted text (for warnings). */
export function drawCard(g, W, H, row = {}) {
  const c = { bg: S.bg, bg2: S.bg2, ink: S.ink, accent: S.accent }, title = row.title ?? S.title, desc = row.desc ?? S.desc;
  const u = Math.min(W, H * 1.9) / 1200, m = 72 * u, sq = H / W > 0.8, info = {};
  g.clearRect(0, 0, W, H); g.save();
  const T = S.tpl;
  if (T === "photo" && photo) { cover(g, photo, 0, 0, W, H); const gr = g.createLinearGradient(0, H * 0.25, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.82)"); g.fillStyle = gr; g.fillRect(0, 0, W, H); c.ink = "#ffffff"; }
  else background(g, W, H, c);
  if (T === "split") {
    const pw = sq ? W : W * 0.42, ph = sq ? H * 0.42 : H, px = sq ? 0 : W - pw;
    if (photo) cover(g, photo, px, 0, pw, ph); else { g.fillStyle = c.accent; g.globalAlpha = 0.25; g.fillRect(px, 0, pw, ph); g.globalAlpha = 1; }
    const tx = m, ty = sq ? ph + m * 0.8 : m, tw = (sq ? W : W - pw) - m * 2;
    const e = eyebrow(g, tx, ty, c, 24 * u);
    const t = textBlock(g, title, { x: tx, y: ty + e, maxW: tw, maxLines: sq ? 3 : 4, max: 68 * u, min: 38 * u, color: c.ink }); info.title = t;
    textBlock(g, desc, { x: tx, y: ty + e + t.h + 22 * u, maxW: tw, maxLines: 2, max: 28 * u, min: 22 * u, weight: 500, color: c.ink, lh: 1.35 });
    footer(g, tx, H - m * 0.8, sq ? W : W - pw, c, 46 * u);
  } else if (T === "center" || T === "launch") {
    const launch = T === "launch"; let y = H * (launch ? 0.16 : 0.24);
    if (launch) { const s = 96 * u; if (logo || S.logoText) { mark(g, (W - s) / 2, y, s, c); y += s + 36 * u; } const lbl = S.eyebrow || "New"; g.font = font(700, 22 * u); const bw = g.measureText(lbl.toUpperCase()).width + 36 * u; g.fillStyle = c.accent; g.beginPath(); g.roundRect((W - bw) / 2, y, bw, 40 * u, 20 * u); g.fill(); g.fillStyle = contrastInk(c.accent); g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(lbl.toUpperCase(), W / 2, y + 21 * u); g.textAlign = "left"; y += 66 * u; }
    else y += eyebrow(g, W / 2, y, c, 24 * u, "center");
    const t = textBlock(g, title, { x: W / 2, y, maxW: W - m * 3, maxLines: 3, max: 84 * u, min: 44 * u, color: c.ink, align: "center" }); info.title = t;
    textBlock(g, desc, { x: W / 2, y: y + t.h + 24 * u, maxW: W - m * 4, maxLines: 2, max: 30 * u, min: 22 * u, weight: 500, color: c.ink, lh: 1.35, align: "center" });
    if (!launch) { g.globalAlpha = 0.75; g.font = font(600, 24 * u); g.fillStyle = c.ink; g.textAlign = "center"; g.fillText(S.site, W / 2, H - m * 0.9); g.textAlign = "left"; g.globalAlpha = 1; }
  } else if (T === "card") {
    const p = 56 * u, cw = W - p * 2, ch = H - p * 2; g.save(); g.shadowColor = "rgba(0,0,0,.25)"; g.shadowBlur = 40 * u; g.shadowOffsetY = 14 * u;
    const cardBg = lum(c.bg) < 0.3 ? "#ffffff" : "#111114", ink = contrastInk(cardBg); g.fillStyle = cardBg; g.beginPath(); g.roundRect(p, p, cw, ch, 28 * u); g.fill(); g.restore();
    const cc = { ...c, ink }, x = p + 56 * u; const e = eyebrow(g, x, p + 52 * u, cc, 22 * u);
    const t = textBlock(g, title, { x, y: p + 52 * u + e, maxW: cw - 112 * u, maxLines: 3, max: 68 * u, min: 38 * u, color: ink }); info.title = t;
    textBlock(g, desc, { x, y: p + 52 * u + e + t.h + 20 * u, maxW: cw - 112 * u, maxLines: 2, max: 28 * u, min: 22 * u, weight: 500, color: ink, lh: 1.35 });
    footer(g, x, H - p - 44 * u, W, cc, 44 * u);
  } else if (T === "quote") {
    g.font = font(800, 220 * u, SYSTEM_FONTS["Classic Serif"]); g.fillStyle = c.accent; g.textBaseline = "top"; g.fillText("“", m - 10 * u, m * 0.2); g.textBaseline = "alphabetic";
    const t = textBlock(g, title, { x: m, y: m + 120 * u, maxW: W - m * 2, maxLines: sq ? 6 : 4, max: 74 * u, min: 32 * u, weight: 600, color: c.ink, lh: 1.2, fam: fontCSS(S.font === "System Sans" ? "Classic Serif" : S.font) }); info.title = t;
    footer(g, m, H - m * 0.8, W, { ...c }, 46 * u);
  } else if (T === "code") {
    g.fillStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.roundRect(m * 0.6, m * 0.6, W - m * 1.2, H - m * 1.2, 20 * u); g.fill();
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(m * 0.6 + 34 * u + i * 30 * u, m * 0.6 + 32 * u, 9 * u, 0, 7); g.fill(); });
    const mono = SYSTEM_FONTS.Monospace, x = m * 1.2; g.font = font(600, 24 * u, mono); g.fillStyle = c.accent; g.textBaseline = "top"; g.fillText("$ " + (S.eyebrow || S.site), x, m * 0.6 + 80 * u); g.textBaseline = "alphabetic";
    const t = textBlock(g, title, { x, y: m * 0.6 + 130 * u, maxW: W - x * 2, maxLines: 3, max: 64 * u, min: 34 * u, weight: 700, color: c.ink, lh: 1.15, fam: mono }); info.title = t;
    textBlock(g, desc ? "// " + desc : "", { x, y: m * 0.6 + 130 * u + t.h + 20 * u, maxW: W - x * 2, maxLines: 2, max: 26 * u, min: 20 * u, weight: 500, color: c.ink, lh: 1.4, fam: mono });
    footer(g, x, H - m * 1.1, W, c, 40 * u);
  } else if (T === "photo") {
    const tx = m, tw = W - m * 2 - 60 * u, bottom = H - m - 70 * u, o = { x: tx, maxW: tw, maxLines: 3, max: 80 * u, min: 42 * u, color: c.ink, lh: 1.06 };
    const t = textBlock(g, title, { ...o, y: 0, dry: true }), d = desc ? textBlock(g, desc, { x: tx, y: 0, maxW: tw, maxLines: 2, max: 28 * u, min: 22 * u, weight: 500, lh: 1.35, dry: true }).h + 20 * u : 0;
    const ty = bottom - t.h - d; eyebrow(g, tx, ty - 44 * u, c, 24 * u); info.title = textBlock(g, title, { ...o, y: ty });
    textBlock(g, desc, { x: tx, y: ty + t.h + 20 * u, maxW: tw, maxLines: 2, max: 28 * u, min: 22 * u, weight: 500, color: c.ink, lh: 1.35 });
    footer(g, tx, H - m * 0.8, W, c, 46 * u);
  } else { // classic
    const tx = m, tw = W - m * 2 - (sq ? 0 : 60 * u); let y = sq ? H * 0.2 : m;
    y += eyebrow(g, tx, y, c, 24 * u);
    const t = textBlock(g, title, { x: tx, y, maxW: tw, maxLines: sq ? 5 : 3, max: 80 * u, min: 42 * u, color: c.ink, lh: 1.06 }); info.title = t;
    textBlock(g, desc, { x: tx, y: y + t.h + 24 * u, maxW: tw * 0.9, maxLines: 2, max: 30 * u, min: 22 * u, weight: 500, color: c.ink, lh: 1.35 });
    footer(g, tx, H - m * 0.8, W, c, 46 * u);
  }
  grain(g, W, H); g.restore();
  info.inkContrast = contrast(S.ink, S.bg);
  return info;
}
export function render(row, k = 1) { const [W, H] = SIZES[S.size]; const c = document.createElement("canvas"); c.width = W * k; c.height = H * k; const g = c.getContext("2d"); g.scale(k, k); drawCard(g, W, H, row); return c; }

// ================================================================== preview + link cards
const cv = $("#cv"), frame = $("#ogframe");
let rq = 0, lastUrl = "";
const redraw = () => { cancelAnimationFrame(rq); rq = requestAnimationFrame(paint); };
function paint() {
  const [W, H] = SIZES[S.size], box = $("#ogstage").getBoundingClientRect(), fitK = Math.min((box.width || 800) / W, Math.max(240, innerHeight - 300) / H, 1);
  frame.style.width = Math.round(W * fitK) + "px"; frame.style.height = Math.round(H * fitK) + "px";
  const dpr = Math.min(2, devicePixelRatio || 1), k = W * fitK * dpr / W; cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const g = cv.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); const info = drawCard(g, W, H);
  guides(W, H);
  const notes = lengthNotes(S.title, S.desc);
  if (info.title?.cut) notes.push(["warn", "The title is too long for this template — it ends with “…”. Shorten it or pick Centred."]);
  if (info.inkContrast < 3 && S.tpl !== "photo" && S.tpl !== "card") notes.push(["warn", `Text contrast is ${info.inkContrast.toFixed(1)}:1 — hard to read in a small preview. Aim for 4.5:1.`]);
  if (["split", "photo"].includes(S.tpl) && !photo) notes.push(["info", "This template looks best with a photo — add one in step 3."]);
  $("#ognotes").innerHTML = notes.map(([t, m]) => `<li class="${t}">${esc(m)}</li>`).join("");
  $("#outSize").textContent = `${W} × ${H}`;
  clearTimeout(paint.t); paint.t = setTimeout(cards, 120);
}
function guides(W, H) {
  const o = $("#ogguides"); o.hidden = !S.guides; if (!S.guides) return;
  const sqW = Math.min(W, H) / W * 100, y2h = Math.min(100, (W / 2) / H * 100);
  o.innerHTML = `<i class="gsq" style="width:${sqW}%;left:${(100 - sqW) / 2}%"><b>Square thumbnail (iMessage, WhatsApp, Slack)</b></i>` + (y2h < 99 ? `<i class="g21" style="height:${y2h}%;top:${(100 - y2h) / 2}%;width:100%"><b>2:1 crop (X in-feed)</b></i>` : "");
}
async function cards() {
  const b = await X.canvasBlob(cv, "image/png"); if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = URL.createObjectURL(b);
  const host = hostOf(S.pageUrl), t = esc(S.title || "Untitled"), d = esc(S.desc), img = `<img src="${lastUrl}" alt="">`;
  $("#lc-x").innerHTML = `<div class="lcimg">${img}<span class="lcdom">${esc(host)}</span></div><p class="lcx">${t}</p>`;
  $("#lc-li").innerHTML = `<div class="lcimg">${img}</div><div class="lcbody"><b>${t}</b><small>${esc(host)}</small></div>`;
  $("#lc-fb").innerHTML = `<div class="lcimg">${img}</div><div class="lcbody"><small>${esc(host.toUpperCase())}</small><b>${t}</b>${d ? `<span>${d}</span>` : ""}</div>`;
  $("#lc-sl").innerHTML = `<div class="lcsl"><small>${esc(S.site || host)}</small><a>${t}</a>${d ? `<span>${d}</span>` : ""}<div class="lcimg">${img}</div></div>`;
  $("#lc-im").innerHTML = `<div class="lcimg sq">${img}</div><div class="lcbody"><b>${t}</b><small>${esc(host)}</small></div>`;
  $("#metaOut").textContent = meta();
}
const imageUrl = () => { try { const u = new URL(S.pageUrl); return `${u.origin}/og/${slug(S.title)}.${S.fmt}`; } catch { return `https://example.com/og/${slug(S.title)}.${S.fmt}`; } };
const meta = () => { const [w, h] = SIZES[S.size]; return metaTags({ title: S.title, desc: S.desc, url: S.pageUrl, image: imageUrl(), alt: S.alt || S.title, w, h, site: S.site }); };
new ResizeObserver(redraw).observe($("#ogstage"));

// ================================================================== controls
$("#tpls").innerHTML = Object.entries(TEMPLATES).map(([v, l]) => `<button type="button" data-v="${v}"><canvas width="120" height="63" aria-hidden="true"></canvas><span>${l}</span></button>`).join("");
$("#themes").innerHTML = Object.entries(THEMES).map(([n, t]) => `<button type="button" class="pre" data-theme="${n}" style="background:linear-gradient(135deg,${t.bg},${t.bg2})"><span style="color:${t.ink}">${n}</span></button>`).join("");
$("#size").innerHTML = Object.entries(SIZES).map(([v, [, , l]]) => `<option value="${v}">${l}</option>`).join("");
const TEXT = ["title", "desc", "eyebrow", "author", "site", "date", "logoText", "bg", "bg2", "ink", "accent", "size", "alt", "pageUrl", "font", "fmt"], BOOL = ["grad", "grain", "guides"];
for (const k of TEXT) $("#" + k).addEventListener("input", (e) => { S[k] = e.target.value; if (["bg", "bg2", "ink", "accent"].includes(k)) S.theme = ""; save(); sync(); });
for (const k of BOOL) $("#" + k).addEventListener("change", (e) => { S[k] = e.target.checked; save(); sync(); });
$("#tpls").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { S.tpl = b.dataset.v; save(); sync(); } });
$("#themes").addEventListener("click", (e) => { const b = e.target.closest("[data-theme]"); if (b) { S.theme = b.dataset.theme; Object.assign(S, THEMES[S.theme]); save(); sync(); } });
function thumbs() {
  const keep = S.tpl; $$("#tpls button").forEach((b) => { S.tpl = b.dataset.v; const c = b.querySelector("canvas"), g = c.getContext("2d"), [W, H] = [1200, 630]; g.setTransform(c.width / W, 0, 0, c.height / H, 0, 0); drawCard(g, W, H); }); S.tpl = keep;
}
function sync() {
  for (const k of TEXT) { const el = $("#" + k); if (document.activeElement !== el && el.value !== String(S[k])) el.value = String(S[k]); }
  for (const k of BOOL) $("#" + k).checked = S[k];
  $$("#tpls button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.tpl)));
  $$("#themes .pre").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.theme === S.theme)));
  $("#bg2Row").hidden = !S.grad; $("#titleN").textContent = S.title.length; $("#descN").textContent = S.desc.length;
  $("#photoClear").hidden = !photo; $("#logoClear").hidden = !logo;
  redraw(); clearTimeout(sync.t); sync.t = setTimeout(thumbs, 200);
}
$("#reset").addEventListener("click", () => { const keep = { title: S.title, desc: S.desc, pageUrl: S.pageUrl }; S = { ...DEF, ...keep }; save(); sync(); toast("Style reset"); });

// images: logo + photo, kept on this device (IndexedDB) so they survive a reload
async function decode(f) { if (!f || !/^image\//.test(f.type)) throw new Error("Choose an image file"); return createImageBitmap(f); }
async function setImg(which, f, persist = true) {
  try { const bmp = await decode(f); if (which === "logo") logo = bmp; else photo = bmp; if (persist) await sset("og-" + which, f); sync(); }
  catch (e) { toast(e.message || "That image couldn’t be opened"); }
}
for (const which of ["logo", "photo"]) {
  const drop = $(`#${which}Drop`), inp = $(`#${which}In`);
  drop.addEventListener("click", () => inp.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inp.click(); } });
  inp.addEventListener("change", () => { if (inp.files[0]) setImg(which, inp.files[0]); inp.value = ""; });
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { const f = e.dataTransfer?.files?.[0]; if (f) setImg(which, f); });
  $(`#${which}Clear`).addEventListener("click", async () => { if (which === "logo") logo = null; else photo = null; await sdel("og-" + which); sync(); });
}
$("#ogstage").addEventListener("dragover", (e) => e.preventDefault());
$("#ogstage").addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) setImg("photo", f); });
addEventListener("paste", (e) => { if (e.target.closest?.("input,textarea")) return; const f = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"))?.getAsFile(); if (f) { e.preventDefault(); setImg("photo", f); toast("Pasted as the photo"); } });

// fonts
async function fontOptions(saved = []) {
  const list = [...Object.keys(SYSTEM_FONTS), ...saved.filter((f) => !(f in SYSTEM_FONTS))]; if (!list.includes(S.font)) S.font = "System Sans";
  $("#font").innerHTML = list.map((f) => `<option>${esc(f)}</option>`).join(""); $("#font").value = S.font;
}
$("#fontUp").addEventListener("click", () => $("#fontIn").click());
$("#fontIn").addEventListener("change", async () => { const f = $("#fontIn").files[0]; $("#fontIn").value = ""; if (!f) return; try { const n = await saveFont(f); await fontOptions(await loadSavedFonts()); S.font = n; save(); sync(); toast(`Using “${n}”`); } catch { toast("That font file couldn’t be read"); } });

// ================================================================== export
const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
async function blob(row) { return X.canvasBlob(render(row), MIME[S.fmt], 0.9); }
async function save1() {
  const b = await blob(); const n = `${slug(S.title)}.${S.fmt}`; download(b, n);
  const big = b.size > 5e6 ? " — over 5 MB; X and others may reject it, use JPG" : "";
  $("#exMsg").textContent = `Saved ${n} · ${SIZES[S.size][0]} × ${SIZES[S.size][1]} · ${X.bytes(b.size)}${big}`;
}
$("#savePng").addEventListener("click", save1); $("#tbSave").addEventListener("click", save1);
async function copyImg() { try { const b = await X.canvasBlob(render(), "image/png"); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); toast("Image copied"); } catch { toast("This browser won’t copy images; use Save instead"); } }
$("#copyImg").addEventListener("click", copyImg); $("#tbCopy").addEventListener("click", copyImg);
$("#copyMeta").addEventListener("click", () => copy(meta(), "Meta tags copied"));
$("#batchBtn").addEventListener("click", async () => {
  const rows = parseBatch($("#batch").value); if (!rows.length) return toast("Add one title per line — “Title | description”");
  if (rows.length > 200) return toast("Up to 200 at a time");
  const files = [], used = new Set(), tags = [];
  for (const [i, r] of rows.entries()) {
    $("#batchMsg").textContent = `Rendering ${i + 1} of ${rows.length}…`; await X.tick();
    let n = slug(r.title); while (used.has(n)) n += "-" + (i + 1); used.add(n);
    files.push({ name: `${n}.${S.fmt}`, data: new Uint8Array(await (await blob(r)).arrayBuffer()) });
    tags.push(`${r.title}\t${n}.${S.fmt}`);
  }
  files.push({ name: "index.tsv", data: new TextEncoder().encode("title\tfile\n" + tags.join("\n") + "\n") });
  const z = X.makeZip(files); download(z, "share-images.zip"); $("#batchMsg").textContent = `Saved ${rows.length} images · ${X.bytes(z.size)}`;
});

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || e.altKey || $(".sheet-ovl") || $(".cmdk-ovl")) return;
  if (e.key === "p" || e.key === "P") save1(); else if (e.key === "c" || e.key === "C") copyImg();
  else if (e.key === "[" || e.key === "]") { const ks = Object.keys(TEMPLATES), i = ks.indexOf(S.tpl); S.tpl = ks[(i + (e.key === "]" ? 1 : ks.length - 1)) % ks.length]; save(); sync(); }
});
shortcut("P", "Save image"); shortcut("C", "Copy image"); shortcut("[ ]", "Previous / next template"); shortcut("⌘V", "Paste a photo");
command({ t: "Copy share-image meta tags", i: "▭", k: "og open graph meta tags twitter card", run: () => copy(meta(), "Meta tags copied") });

(async () => {
  const saved = await loadSavedFonts().catch(() => []); await fontOptions(saved);
  for (const w of ["logo", "photo"]) { const f = await sget("og-" + w); if (f) await setImg(w, f, false); }
  sync();
})();
sync();
