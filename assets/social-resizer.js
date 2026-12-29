// Social Resizer — eternldraft. One image in, every social size out. Each size is cropped around the most interesting
// part of the picture (edges, colour and skin tones, found on a small saliency map), or fitted on a blurred or solid
// background. Drag any card to reframe it, check the platform's UI safe zones, and export every size as a ZIP.
import { makeZip, canvasBlob } from "/assets/kit/export.js";
import { get as sget } from "/assets/kit/store.js";
const { $, $$, toast, download, command, shortcut } = window.ED;

// ================================================================== sizes
// safe: the parts of the frame the platform's own interface covers (fractions of the frame), for the preview overlay only
const STORY = [{ r: [0, 0, 1, 0.13], t: "Profile & close" }, { r: [0, 0.8, 1, 0.2], t: "Reply bar" }];
const SHORT = [{ r: [0, 0, 1, 0.08], t: "Tabs" }, { r: [0.86, 0.34, 0.14, 0.42], t: "Buttons" }, { r: [0, 0.74, 1, 0.26], t: "Caption & sound" }];
const SIZES = [
  { id: "ig-square", p: "Instagram", n: "Post · square", w: 1080, h: 1080, pop: 1 },
  { id: "ig-portrait", p: "Instagram", n: "Post · portrait", w: 1080, h: 1350, pop: 1 },
  { id: "ig-story", p: "Instagram", n: "Story & Reel", w: 1080, h: 1920, pop: 1, safe: STORY },
  { id: "ig-landscape", p: "Instagram", n: "Post · landscape", w: 1080, h: 566 },
  { id: "tt-video", p: "TikTok", n: "Video cover", w: 1080, h: 1920, safe: SHORT },
  { id: "yt-thumb", p: "YouTube", n: "Thumbnail", w: 1280, h: 720, pop: 1, safe: [{ r: [0.84, 0.86, 0.14, 0.1], t: "Duration" }] },
  { id: "yt-banner", p: "YouTube", n: "Channel banner", w: 2560, h: 1440, safe: [{ out: [0.198, 0.353, 0.604, 0.294], t: "Only the centre shows on every device" }] },
  { id: "yt-short", p: "YouTube", n: "Shorts", w: 1080, h: 1920, safe: SHORT },
  { id: "x-post", p: "X", n: "Post", w: 1600, h: 900, pop: 1 },
  { id: "x-header", p: "X", n: "Header", w: 1500, h: 500, safe: [{ c: [0.13, 0.98, 0.095], t: "Profile photo" }, { r: [0, 0, 1, 0.1], t: "Can be cropped" }, { r: [0, 0.9, 1, 0.1], t: "" }] },
  { id: "fb-post", p: "Facebook", n: "Post", w: 1200, h: 630 },
  { id: "fb-cover", p: "Facebook", n: "Page cover", w: 1640, h: 624, safe: [{ r: [0, 0, 0.11, 1], t: "Mobile crop" }, { r: [0.89, 0, 0.11, 1], t: "" }, { c: [0.13, 0.95, 0.08], t: "Profile photo" }] },
  { id: "fb-story", p: "Facebook", n: "Story", w: 1080, h: 1920, safe: STORY },
  { id: "li-post", p: "LinkedIn", n: "Post", w: 1200, h: 627, pop: 1 },
  { id: "li-square", p: "LinkedIn", n: "Post · square", w: 1200, h: 1200 },
  { id: "li-banner", p: "LinkedIn", n: "Profile banner", w: 1584, h: 396, safe: [{ c: [0.115, 1.02, 0.1], t: "Profile photo" }] },
  { id: "pin", p: "Pinterest", n: "Pin", w: 1000, h: 1500 },
  { id: "threads", p: "Threads", n: "Post", w: 1080, h: 1350 },
  { id: "og", p: "Web", n: "Link preview (Open Graph)", w: 1200, h: 630, pop: 1 },
  { id: "dribbble", p: "Web", n: "Dribbble shot", w: 1600, h: 1200 },
  { id: "behance", p: "Web", n: "Behance cover", w: 808, h: 632 },
];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const KEY = "ed-social-v1", MAXSRC = 4096, PREV = 1280;
const DEF = { sel: SIZES.filter((s) => s.pop).map((s) => s.id), custom: [], fit: "crop", bg: "auto", pad: 6, focus: "smart", fmt: "jpg", q: 90, safe: true };
let S = { ...DEF }; try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const all = () => [...SIZES, ...S.custom.map((c) => ({ ...c, p: "Custom" }))];
const chosen = () => all().filter((s) => S.sel.includes(s.id));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const CAN_FILTER = (() => { try { const x = document.createElement("canvas").getContext("2d"); x.filter = "blur(2px)"; return x.filter === "blur(2px)"; } catch { return false; } })();

// ================================================================== files
/** f: { id, name, url, src (canvas ≤4096), prev (canvas ≤1280), W, H, sal: {gw, gh, I}, edge, pt: {x,y}, ov: { sizeId: {fx, fy, z} } } */
let FILES = [], cur = null, seq = 0;
async function add(file) {
  if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) return toast(`${file.name} isn’t an image`);
  let bmp; try { bmp = await createImageBitmap(file); } catch { return toast(`Can’t read ${file.name}`); }
  let W = bmp.width, H = bmp.height; const k = Math.min(1, MAXSRC / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k);
  const src = canvas(W, H), sx = src.getContext("2d"); sx.imageSmoothingQuality = "high"; sx.drawImage(bmp, 0, 0, W, H); bmp.close?.();
  const kp = Math.min(1, PREV / Math.max(W, H)), prev = canvas(W * kp, H * kp), px = prev.getContext("2d"); px.imageSmoothingQuality = "high"; px.drawImage(src, 0, 0, prev.width, prev.height);
  const f = { id: ++seq, name: file.name, url: URL.createObjectURL(file), src, prev, W, H, pt: { x: 0.5, y: 0.5 }, ov: {} };
  analyse(f); FILES.push(f); cur = f; renderList(); show();
}

// saliency: gradient + saturation + skin, smoothed, with a gentle pull to the centre; summed-area table for fast windows
function analyse(f) {
  const G = 96, k = G / Math.max(f.W, f.H), gw = Math.max(4, Math.round(f.W * k)), gh = Math.max(4, Math.round(f.H * k));
  const c = canvas(gw, gh), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(f.prev, 0, 0, gw, gh); const d = x.getImageData(0, 0, gw, gh).data;
  const L = new Float32Array(gw * gh), E = new Float32Array(gw * gh); let er = 0, eg = 0, eb = 0, en = 0;
  for (let i = 0; i < gw * gh; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3] / 255; L[i] = (0.299 * r + 0.587 * g + 0.114 * b) * a;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0, skin = r > 95 && g > 40 && b > 20 && r > g && r > b && r - g > 15 && mx - mn > 15;
    E[i] = (40 * sat + (skin ? 45 : 0)) * a; const px = i % gw, py = (i / gw) | 0;
    if (px === 0 || py === 0 || px === gw - 1 || py === gh - 1) { er += r; eg += g; eb += b; en++; } }
  for (let y = 1; y < gh - 1; y++) for (let x2 = 1; x2 < gw - 1; x2++) { const i = y * gw + x2; E[i] += Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + gw] - L[i - gw]); }
  let A = E; for (let pass = 0; pass < 2; pass++) { const B = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x2 = 0; x2 < gw; x2++) { let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x2 + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw) { s += A[yy * gw + xx]; n++; } } B[y * gw + x2] = s / n; } A = B; }
  const I = new Float64Array((gw + 1) * (gh + 1));
  for (let y = 0; y < gh; y++) { let row = 0; for (let x2 = 0; x2 < gw; x2++) { const dx = (x2 + 0.5) / gw - 0.5, dy = (y + 0.5) / gh - 0.5; row += A[y * gw + x2] * (1 - 0.5 * (dx * dx + dy * dy)); I[(y + 1) * (gw + 1) + x2 + 1] = I[y * (gw + 1) + x2 + 1] + row; } }
  f.sal = { gw, gh, I }; f.edge = "#" + [er, eg, eb].map((v) => Math.round(v / en).toString(16).padStart(2, "0")).join("");
}
// best window of rx × ry (fractions of the image) by saliency → its centre
function smart(f, rx, ry) {
  const { gw, gh, I } = f.sal, ww = Math.max(1, Math.min(gw, Math.round(rx * gw))), wh = Math.max(1, Math.min(gh, Math.round(ry * gh))), W1 = gw + 1;
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y <= gh - wh; y++) for (let x = 0; x <= gw - ww; x++) {
    const s = I[(y + wh) * W1 + x + ww] - I[y * W1 + x + ww] - I[(y + wh) * W1 + x] + I[y * W1 + x];
    const cx = (x + ww / 2) / gw - 0.5, cy = (y + wh / 2) / gh - 0.5, v = s * (1 - 0.04 * (cx * cx + cy * cy));
    if (v > best) { best = v; bx = x; by = y; } }
  return { fx: (bx + ww / 2) / gw, fy: (by + wh / 2) / gh };
}

// ================================================================== layout + drawing (in the target size's pixels)
function place(f, sz, W = sz.w, H = sz.h) {
  const o = f.ov[sz.id] || {}, z = o.z || 1, base = S.fit === "crop" ? Math.max(W / f.W, H / f.H) : Math.min(W / f.W, H / f.H) * (1 - (2 * S.pad) / 100);
  const s = base * z, dw = f.W * s, dh = f.H * s;
  let fx = o.fx, fy = o.fy;
  if (fx == null) { if (S.focus === "point") { fx = f.pt.x; fy = f.pt.y; } else ({ fx, fy } = smart(f, Math.min(1, W / dw), Math.min(1, H / dh))); }
  const ax = (D, C, fc) => (D <= C ? (C - D) / 2 : Math.min(0, Math.max(C - D, C / 2 - fc * D)));
  return { s, dw, dh, x: ax(dw, W, fx), y: ax(dh, H, fy), up: s * (f.W / f.src.width) };
}
const bgColour = (f) => (S.bg === "auto" ? f.edge : S.bg);
function render(x, f, sz, src, k = 1, preview = false) {   // x: 2d context, k: canvas pixels per target pixel
  const W = sz.w, H = sz.h, P = place(f, sz);
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height);
  if (S.fmt === "jpg" || S.fit === "colour") { x.fillStyle = S.fit === "colour" ? bgColour(f) : "#fff"; x.fillRect(0, 0, x.canvas.width, x.canvas.height); }
  if (S.fit === "blur") {           // the photo itself, filling the frame and blurred, behind the fitted copy
    const cw = x.canvas.width, ch = x.canvas.height, r = Math.max(cw, ch) * 0.035, cs = Math.max((cw + 6 * r) / f.W, (ch + 6 * r) / f.H);
    if (CAN_FILTER) { x.save(); x.filter = `blur(${r.toFixed(1)}px)`; x.drawImage(src, (cw - f.W * cs) / 2, (ch - f.H * cs) / 2, f.W * cs, f.H * cs); x.restore(); }
    else { const t = canvas(24, Math.max(4, Math.round(24 * ch / cw))), tx = t.getContext("2d"); tx.drawImage(src, (t.width - f.W * cs * t.width / cw) / 2, (t.height - f.H * cs * t.height / ch) / 2, f.W * cs * t.width / cw, f.H * cs * t.height / ch);
      x.imageSmoothingQuality = "high"; x.drawImage(t, 0, 0, cw, ch); }
    x.fillStyle = "rgba(0,0,0,.14)"; x.fillRect(0, 0, cw, ch);
  }
  x.setTransform(k, 0, 0, k, 0, 0); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  if (S.fit !== "crop") { x.save(); x.shadowColor = "rgba(0,0,0,.22)"; x.shadowBlur = Math.max(W, H) * 0.02; x.shadowOffsetY = Math.max(W, H) * 0.006; }
  x.drawImage(src, P.x, P.y, P.dw, P.dh); if (S.fit !== "crop") x.restore();
  if (preview && S.safe && sz.safe) overlay(x, sz, k);
}
function overlay(x, sz, k) {
  const W = sz.w, H = sz.h, fs = 10.5 / (k / devicePixelRatio);
  x.save(); x.fillStyle = "rgba(255,59,48,.22)"; x.strokeStyle = "rgba(255,59,48,.9)"; x.lineWidth = 1.2 / (k / devicePixelRatio); x.setLineDash([4 / (k / devicePixelRatio), 3 / (k / devicePixelRatio)]);
  x.font = `600 ${fs}px system-ui, sans-serif`; x.textBaseline = "top";
  const label = (t, lx, ly) => { if (!t) return; const w = x.measureText(t).width + fs; lx = Math.max(fs / 2, Math.min(W - w - fs / 2, lx)); ly = Math.max(fs / 2, Math.min(H - fs * 2.1, ly)); x.save(); x.setLineDash([]); x.fillStyle = "rgba(0,0,0,.62)"; x.fillRect(lx, ly, w, fs * 1.6); x.fillStyle = "#fff"; x.fillText(t, lx + fs / 2, ly + fs * 0.3); x.restore(); };
  for (const z of sz.safe) {
    if (z.r) { const [a, b, c, d] = z.r; x.fillRect(a * W, b * H, c * W, d * H); x.strokeRect(a * W, b * H, c * W, d * H); label(z.t, a * W + fs / 2, b * H + fs / 2); }
    if (z.out) { const [a, b, c, d] = z.out; x.beginPath(); x.rect(0, 0, W, H); x.rect(a * W, b * H, c * W, d * H); x.fill("evenodd"); x.strokeRect(a * W, b * H, c * W, d * H); label(z.t, a * W + fs / 2, b * H + fs / 2); }
    if (z.c) { const [cx, cy, r] = z.c; x.beginPath(); x.arc(cx * W, cy * H, r * W, 0, 7); x.fill(); x.stroke(); label(z.t, cx * W - r * W, cy * H - r * W - fs * 2); }
  }
  x.restore();
}

// ================================================================== cards
const fmtSize = (sz) => `${sz.w} × ${sz.h}`;
function renderCards() {
  const list = chosen(), f = cur;
  $("#count").textContent = `${list.length} size${list.length === 1 ? "" : "s"}`; $("#zipBtn").disabled = !list.length || !FILES.length;
  $("#cards").innerHTML = list.length ? list.map((sz) => `<figure class="srcard" data-id="${sz.id}"><div class="srbox"><span class="srwarn" hidden></span><canvas tabindex="0" aria-label="${sz.p} ${sz.n}, ${fmtSize(sz)}. Drag or use the arrow keys to reframe, plus and minus to zoom."></canvas></div>
    <figcaption><span class="srname"><b>${sz.n}</b><small>${sz.p} · ${sz.w}×${sz.h}</small></span>
    <span class="sract"><button class="icon-btn" data-a="out" aria-label="Zoom out ${sz.n}">−</button><button class="icon-btn" data-a="in" aria-label="Zoom in ${sz.n}">+</button><button class="icon-btn" data-a="reset" aria-label="Reset ${sz.n}" hidden>↺</button><button class="icon-btn" data-a="dl" aria-label="Download ${sz.p} ${sz.n}">↓</button></span></figcaption></figure>`).join("")
    : `<p class="help">Pick sizes in the panel.</p>`;
  if (f) drawCards();
}
let rafId = 0; const redraw = () => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(drawCards); };
function drawCards() {
  const f = cur; if (!f) return; const dpr = devicePixelRatio || 1;
  for (const card of $$("#cards .srcard")) {
    const sz = all().find((s) => s.id === card.dataset.id); if (!sz) continue;
    const box = card.querySelector(".srbox"), cv = card.querySelector("canvas"), BW = box.clientWidth - 16, BH = box.clientHeight - 16, ar = sz.w / sz.h;
    const cw = Math.min(BW, BH * ar), ch = cw / ar; cv.style.width = cw + "px"; cv.style.height = ch + "px";
    const pw = Math.max(1, Math.round(cw * dpr)), ph = Math.max(1, Math.round(ch * dpr)); if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    render(cv.getContext("2d"), f, sz, f.prev, pw / sz.w, true);
    const P = place(f, sz), w = card.querySelector(".srwarn"), up = P.up;
    w.hidden = up < 1.15; if (up >= 1.15) w.innerHTML = `<a href="/upscale" title="This photo is smaller than the size, so it’s enlarged ${up.toFixed(1)}×. The Image Upscaler can add real detail first.">Enlarged ${up.toFixed(1)}×</a>`;
    card.querySelector('[data-a="reset"]').hidden = !f.ov[sz.id]; card.classList.toggle("edited", !!f.ov[sz.id]);
  }
}
const sizeOf = (el) => all().find((s) => s.id === el.closest(".srcard")?.dataset.id);
function nudge(sz, dx, dy, dz = 1) {   // dx, dy in target pixels; dz: zoom factor
  const f = cur, P = place(f, sz), o = f.ov[sz.id] || {}, z = Math.max(1, Math.min(6, (o.z || 1) * dz));
  const fx = (sz.w / 2 - P.x) / P.dw, fy = (sz.h / 2 - P.y) / P.dh;
  f.ov[sz.id] = { fx: Math.max(0, Math.min(1, fx - dx / P.dw)), fy: Math.max(0, Math.min(1, fy - dy / P.dh)), z }; redraw();
}
{ const cards = $("#cards"); let drag = null;
  cards.addEventListener("pointerdown", (e) => { const cv = e.target.closest("canvas"); if (!cv || !cur) return; const sz = sizeOf(cv); drag = { sz, x: e.clientX, y: e.clientY, k: sz.w / cv.clientWidth }; cv.setPointerCapture(e.pointerId); cv.focus({ preventScroll: true }); });
  cards.addEventListener("pointermove", (e) => { if (!drag) return; const dx = (e.clientX - drag.x) * drag.k, dy = (e.clientY - drag.y) * drag.k; drag.x = e.clientX; drag.y = e.clientY; nudge(drag.sz, dx, dy); });
  const end = () => (drag = null); cards.addEventListener("pointerup", end); cards.addEventListener("pointercancel", end);
  cards.addEventListener("dblclick", (e) => { const sz = e.target.closest("canvas") && sizeOf(e.target); if (sz && cur) { delete cur.ov[sz.id]; redraw(); } });
  cards.addEventListener("wheel", (e) => { const cv = e.target.closest("canvas"); if (!cv || !cur || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); nudge(sizeOf(cv), 0, 0, e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
  cards.addEventListener("click", async (e) => { const b = e.target.closest("[data-a]"); if (!b || !cur) return; const sz = sizeOf(b);
    if (b.dataset.a === "in") nudge(sz, 0, 0, 1.2); else if (b.dataset.a === "out") nudge(sz, 0, 0, 1 / 1.2);
    else if (b.dataset.a === "reset") { delete cur.ov[sz.id]; redraw(); } else if (b.dataset.a === "dl") download(await exportOne(cur, sz), fileName(cur, sz)); });
  cards.addEventListener("keydown", (e) => { const cv = e.target.closest("canvas"); if (!cv || !cur) return; const sz = sizeOf(cv), st = (e.shiftKey ? 0.1 : 0.02) * Math.max(sz.w, sz.h);
    const m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (m) { e.preventDefault(); e.stopPropagation(); nudge(sz, -m[0], -m[1]); }
    else if (e.key === "+" || e.key === "=") { e.stopPropagation(); nudge(sz, 0, 0, 1.2); } else if (e.key === "-" || e.key === "_") { e.stopPropagation(); nudge(sz, 0, 0, 1 / 1.2); }
    else if (e.key === "0" || e.key === "Backspace") { e.stopPropagation(); delete cur.ov[sz.id]; redraw(); } });
  new ResizeObserver(() => redraw()).observe(cards); }

// ================================================================== export
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const base = (f) => slug(f.name.replace(/\.[^.]+$/, "")) || "image";
const fileName = (f, sz) => `${base(f)}-${slug(sz.p)}-${slug(sz.n)}-${sz.w}x${sz.h}.${S.fmt}`;
async function exportOne(f, sz) { const c = canvas(sz.w, sz.h); render(c.getContext("2d"), f, sz, f.src, 1); return canvasBlob(c, MIME[S.fmt], S.q / 100); }
$("#zipBtn").addEventListener("click", async () => {
  const list = chosen(); if (!list.length || !FILES.length) return; const btn = $("#zipBtn"), t = btn.textContent; btn.disabled = true; const files = [], multi = FILES.length > 1; let n = 0;
  for (const f of FILES) for (const sz of list) { btn.textContent = `Exporting ${++n} / ${FILES.length * list.length}…`; await new Promise((r) => setTimeout(r));
    files.push({ name: (multi ? base(f) + "/" : "") + fileName(f, sz).replace(base(f) + "-", multi ? "" : base(f) + "-"), data: new Uint8Array(await (await exportOne(f, sz)).arrayBuffer()) }); }
  download(makeZip(files), `${multi ? "social" : base(FILES[0])}-sizes.zip`); btn.textContent = t; btn.disabled = false; toast(`${files.length} images exported`);
});

// ================================================================== panel
function renderPresets() {
  const groups = {}; for (const s of all()) (groups[s.p] ||= []).push(s);
  $("#presets").innerHTML = Object.entries(groups).map(([p, l]) => `<div class="srgroup"><h3>${p}</h3><div class="srchips">${l.map((s) => `<button class="srchip" data-id="${s.id}" aria-pressed="${S.sel.includes(s.id)}">${s.n}<small>${s.w}×${s.h}</small>${s.p === "Custom" ? `<span class="x" data-del="${s.id}" role="button" aria-label="Delete ${s.n}">✕</span>` : ""}</button>`).join("")}</div></div>`).join("");
}
$("#presets").addEventListener("click", (e) => { const del = e.target.closest("[data-del]"); if (del) { S.custom = S.custom.filter((c) => c.id !== del.dataset.del); S.sel = S.sel.filter((i) => i !== del.dataset.del); save(); renderPresets(); renderCards(); return; }
  const b = e.target.closest(".srchip"); if (!b) return; const id = b.dataset.id; S.sel = S.sel.includes(id) ? S.sel.filter((i) => i !== id) : all().map((s) => s.id).filter((i) => i === id || S.sel.includes(i)); save(); renderPresets(); renderCards(); });
$("#selPop").addEventListener("click", () => { S.sel = SIZES.filter((s) => s.pop).map((s) => s.id); save(); renderPresets(); renderCards(); });
$("#selAll").addEventListener("click", () => { S.sel = all().map((s) => s.id); save(); renderPresets(); renderCards(); });
$("#selNone").addEventListener("click", () => { S.sel = []; save(); renderPresets(); renderCards(); });
$("#cadd").addEventListener("click", () => { const w = Math.round(+$("#cw").value), h = Math.round(+$("#ch").value);
  if (!(w >= 16 && h >= 16 && w <= 8192 && h <= 8192)) return toast("Use a width and height from 16 to 8192 px");
  const id = `c-${w}x${h}`; if (!S.custom.some((c) => c.id === id)) S.custom.push({ id, n: ($("#cname").value.trim() || `${w} × ${h}`).slice(0, 40), w, h });
  if (!S.sel.includes(id)) S.sel.push(id); $("#cname").value = ""; save(); renderPresets(); renderCards(); });

$$("#fits button").forEach((b) => b.addEventListener("click", () => { S.fit = b.dataset.v; save(); sync(); redraw(); }));
$$("#focusModes button").forEach((b) => b.addEventListener("click", () => { S.focus = b.dataset.v; save(); sync(); redraw(); }));
$("#pad").addEventListener("input", (e) => { S.pad = +e.target.value; $("#padV").textContent = S.pad + "%"; save(); redraw(); });
$("#bgCol").addEventListener("input", (e) => { S.bg = e.target.value; save(); sync(); redraw(); });
$("#safe").addEventListener("change", (e) => { S.safe = e.target.checked; save(); redraw(); });
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); sync(); redraw(); });
$("#q").addEventListener("input", (e) => { S.q = +e.target.value; $("#qV").textContent = S.q; save(); });
$("#resetAll").addEventListener("click", () => { if (cur) { cur.ov = {}; redraw(); toast("Every size is back to its automatic framing"); } });
let SW = ["auto", "#ffffff", "#000000", "#f2f2f7", "#1c1c1e"];
function sync() {
  $$("#fits button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.fit))); $$("#focusModes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.focus)));
  $("#padRow").hidden = $("#colRow").hidden = S.fit === "crop"; $("#colRow").hidden = S.fit !== "colour";
  $("#swatches").innerHTML = SW.map((c) => `<button class="swatch${c === "auto" ? " auto" : ""}" data-c="${c}" aria-pressed="${S.bg === c}" aria-label="${c === "auto" ? "Match the photo’s edges" : c}" style="background:${c === "auto" ? (cur ? cur.edge : "conic-gradient(#f66,#fd6,#6d8,#6af,#c7f,#f66)") : c}">${c === "auto" ? "A" : ""}</button>`).join("");
  $("#pad").value = String(S.pad); $("#padV").textContent = S.pad + "%"; $("#safe").checked = S.safe; $("#fmt").value = S.fmt; $("#q").value = String(S.q); $("#qV").textContent = S.q; $("#qRow").hidden = S.fmt === "png";
  if (/^#[0-9a-f]{6}$/i.test(S.bg)) $("#bgCol").value = S.bg;
  $("#pointHelp").textContent = S.focus === "point" ? "Click the photo to set the point every size centres on." : "Each size is cropped around the busiest, most colourful part of the photo, with faces and skin weighted up.";
  showPoint();
}
$("#swatches").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (!b) return; S.bg = b.dataset.c; save(); sync(); redraw(); });
(async () => { const b = await sget("brand").catch(() => null); const pal = ((b && b.palette) || []).filter((h) => /^#[0-9a-f]{6}$/i.test(h)).map((h) => h.toLowerCase());
  SW = [...new Set([...SW, ...pal])].slice(0, 12); sync(); })();

// focus point on the source thumbnail
function showPoint() {
  const f = cur, dot = $("#focusDot"); $("#srcFig").hidden = !f; if (!f) return; const img = $("#srcImg"); if (img.dataset.id !== String(f.id)) { img.src = f.url; img.dataset.id = f.id; }
  dot.hidden = S.focus !== "point"; dot.style.left = f.pt.x * 100 + "%"; dot.style.top = f.pt.y * 100 + "%";
}
$("#srcFig").addEventListener("click", (e) => { if (!cur) return; const r = $("#srcImg").getBoundingClientRect(); cur.pt = { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  if (S.focus !== "point") S.focus = "point"; save(); sync(); redraw(); });

// ================================================================== list + input
function renderList() {
  $("#empty").hidden = !!FILES.length; $("#work").hidden = !FILES.length; $("#files").hidden = FILES.length < 2;
  $("#flist").innerHTML = FILES.map((f) => `<li data-id="${f.id}"${f === cur ? ' aria-current="true"' : ""}><img alt="" src="${f.url}"><span class="nm">${f.name.replace(/[<&"]/g, "")}</span><span class="sz">${f.W} × ${f.H}</span><button class="icon-btn" data-rm aria-label="Remove ${f.name.replace(/[<&"]/g, "")}">✕</button></li>`).join("");
  $("#total").textContent = FILES.length > 1 ? `${FILES.length} images · the ZIP has every size of each` : "";
}
$("#flist").addEventListener("click", (e) => { const li = e.target.closest("li"); const f = li && FILES.find((x) => x.id === +li.dataset.id); if (!f) return;
  if (e.target.closest("[data-rm]")) { FILES = FILES.filter((x) => x !== f); URL.revokeObjectURL(f.url); if (cur === f) cur = FILES[FILES.length - 1] || null; }
  else cur = f; renderList(); show(); });
function show() { renderList(); if (!cur) return; $("#dims").textContent = `${cur.name} · ${cur.W} × ${cur.H}`; sync(); renderCards(); }
const readFiles = async (list) => { for (const f of list) await add(f); };
$("#drop").addEventListener("click", () => $("#fileIn").click()); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fileIn").click(); } });
$("#openBtn").addEventListener("click", () => $("#fileIn").click()); $("#addMore").addEventListener("click", () => $("#fileIn").click());
$("#fileIn").addEventListener("change", async (e) => { await readFiles([...e.target.files]); e.target.value = ""; });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", async (e) => { const fs = [...(e.dataTransfer?.files || [])]; document.body.classList.remove("svg-over"); if (!fs.length) return; e.preventDefault(); await readFiles(fs); });
addEventListener("paste", async (e) => { if (e.target.closest?.("input,textarea")) return; const fs = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); await readFiles(fs.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-${i + 1}.png`, { type: f.type }))); } });
$("#sample").addEventListener("click", async () => { const b = await (await fetch("/portrait.webp")).blob(); await add(new File([b], "portrait.webp", { type: "image/webp" })); });
$("#clearAll").addEventListener("click", () => { for (const f of FILES) URL.revokeObjectURL(f.url); FILES = []; cur = null; show(); });

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea,canvas") || e.metaKey || e.ctrlKey || e.altKey || $(".sheet-ovl")) return;
  if (e.key === "o" || e.key === "O") $("#fileIn").click();
  else if ((e.key === "s" || e.key === "S") && FILES.length) { S.safe = !S.safe; save(); sync(); redraw(); toast(S.safe ? "Safe zones on" : "Safe zones off"); }
  else if ((e.key === "d" || e.key === "D") && FILES.length) $("#zipBtn").click();
});
shortcut("O", "Open images"); shortcut("⌘V", "Paste an image"); shortcut("S", "Show or hide safe zones"); shortcut("D", "Download every size (ZIP)"); shortcut("Arrows + −  0", "Reframe, zoom or reset the focused size");
command({ t: "Social sizes: select the popular set", i: "▦", k: "social sizes popular instagram youtube linkedin x twitter", run: () => $("#selPop").click() });
command({ t: "Social sizes: select every size", i: "▦", k: "social sizes all every platform", run: () => $("#selAll").click() });

renderPresets(); sync(); renderList(); renderCards();
