// Background Remover — eternldraft. On-device AI cut-outs: U²-Net-p (objects) and MODNet (people) run through
// ONNX Runtime Web (all vendored). Refine edges, paint keep / erase, then place on a new background with shadow,
// sticker outline and social crops. Export PNG / WebP / JPG, the mask, or a ZIP of a whole batch.
import { makeZip, canvasBlob } from "/assets/kit/export.js";
import { get as sget } from "/assets/kit/store.js";
const { $, $$, toast, copy, download, command, shortcut } = window.ED;

const KEY = "ed-bg-v1", WORK = 2560;
const DEF = { model: "u2netp", feather: 1, shift: 0, hard: 60, clean: true, specks: true, bgType: "none", bgCol: "#ffffff", grad: 0, bgBlur: 24,
  shadow: "none", shOp: 35, outline: false, outW: 18, outCol: "#ffffff", crop: "original", pad: 8, fmt: "png", bsize: 40 };
let S = { ...DEF }; try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const GRADS = [["#e0eafc", "#cfdef3"], ["#fbc2eb", "#a6c1ee"], ["#fddb92", "#d1fdff"], ["#0f2027", "#2c5364"], ["#ff9a9e", "#fecfef"], ["#a1ffce", "#faffd1"], ["#30cfd0", "#330867"], ["#f6d365", "#fda085"]];
const MODELS = { u2netp: "Anything", modnet: "People" };

// ================================================================== AI runtime (lazy: ~15 MB runtime + 5–7 MB model, cached after first use)
let ortP = null; const sessions = {};
const ort = () => (ortP ??= import("/vendor/onnxruntime/ort.wasm.min.mjs").then((m) => { m.env.wasm.numThreads = 1; m.env.wasm.wasmPaths = "/vendor/onnxruntime/"; return m; }).catch((e) => { ortP = null; throw e; }));
const session = (m) => (sessions[m] ??= ort().then((o) => o.InferenceSession.create(`/vendor/models/${m}.onnx`, { executionProviders: ["wasm"] })).catch((e) => { delete sessions[m]; throw e; }));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctx2 = (c) => c.getContext("2d", { willReadFrequently: true });

async function segment(bmp, model) {
  const o = await ort(), s = await session(model);
  let W, H, mean, std;
  if (model === "u2netp") { W = H = 320; mean = [0.485, 0.456, 0.406]; std = [0.229, 0.224, 0.225]; }
  else {
    let k = 512 / Math.min(bmp.width, bmp.height), w = bmp.width * k, h = bmp.height * k; const cap = 1024 / Math.max(w, h); if (cap < 1) { w *= cap; h *= cap; }
    W = Math.max(32, Math.round(w / 32) * 32); H = Math.max(32, Math.round(h / 32) * 32); mean = [0.5, 0.5, 0.5]; std = [0.5, 0.5, 0.5];
  }
  const c = canvas(W, H), x = ctx2(c); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.drawImage(bmp, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data, N = W * H, t = new Float32Array(3 * N);
  for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) t[k * N + i] = (px[i * 4 + k] / 255 - mean[k]) / std[k];
  const res = await s.run({ [s.inputNames[0]]: new o.Tensor("float32", t, [1, 3, H, W]) });
  const d = Float32Array.from(res[s.outputNames[0]].data);
  if (model === "u2netp") { let lo = Infinity, hi = -Infinity; for (const v of d) { if (v < lo) lo = v; if (v > hi) hi = v; } const r = hi - lo || 1; for (let i = 0; i < d.length; i++) d[i] = (d[i] - lo) / r; }
  return { w: W, h: H, data: d };
}

// ================================================================== pixel helpers
// separable box blur, 3 passes ≈ gaussian. a: Uint8ClampedArray|Float32Array, in place on a Float32 copy
function blur(src, w, h, r) {
  r = Math.round(r); const out = Float32Array.from(src); if (r < 1) return out;
  const tmp = new Float32Array(out.length), line = new Float32Array(Math.max(w, h));
  const pass = (a, b, n, len, stride, step) => {
    for (let j = 0; j < n; j++) {
      const base = j * stride; for (let i = 0; i < len; i++) line[i] = a[base + i * step];
      let acc = 0; const win = 2 * r + 1;
      for (let i = -r; i <= r; i++) acc += line[Math.min(len - 1, Math.max(0, i))];
      for (let i = 0; i < len; i++) { b[base + i * step] = acc / win; acc += line[Math.min(len - 1, i + r + 1)] - line[Math.max(0, i - r)]; }
    }
  };
  for (let p = 0; p < 3; p++) { pass(out, tmp, h, w, w, 1); pass(tmp, out, w, h, 1, w); }
  return out;
}
// drop small islands that aren't connected to the main subject (anything under 1.5% of the largest piece)
function despeckle(a, w, h) {
  const N = w * h, lab = new Int32Array(N), sizes = [0], stack = new Int32Array(N); let n = 0;
  for (let i = 0; i < N; i++) {
    if (a[i] < 24 || lab[i]) continue;
    const id = ++n; let sp = 0, size = 0; stack[sp++] = i; lab[i] = id;
    while (sp) { const p = stack[--sp]; size++; const x = p % w;
      if (x > 0 && !lab[p - 1] && a[p - 1] >= 24) { lab[p - 1] = id; stack[sp++] = p - 1; }
      if (x < w - 1 && !lab[p + 1] && a[p + 1] >= 24) { lab[p + 1] = id; stack[sp++] = p + 1; }
      if (p >= w && !lab[p - w] && a[p - w] >= 24) { lab[p - w] = id; stack[sp++] = p - w; }
      if (p < N - w && !lab[p + w] && a[p + w] >= 24) { lab[p + w] = id; stack[sp++] = p + w; } }
    sizes.push(size);
  }
  if (n < 2) return;
  const big = Math.max(...sizes) * 0.015;
  for (let i = 0; i < N; i++) { const l = lab[i]; if (l && sizes[l] < big) a[i] = 0; else if (!l && a[i]) { /* faint fringe: keep only next to a kept piece */ const L = lab[i - 1] || lab[i + 1] || lab[i - w] || lab[i + w]; if (!L || sizes[L] < big) a[i] = 0; } }
}
const smooth = (lo, hi, v) => (v <= lo ? 0 : v >= hi ? 1 : ((v - lo) / (hi - lo)) ** 2 * (3 - 2 * (v - lo) / (hi - lo)));

// ================================================================== files
/** { id, name, bmp, W, H, raw, model, base(Uint8), ref(Uint8), col(Uint8 rgb), kc, ec, strokes, cut, bbox, sig, err, busy } */
let FILES = [], cur = null, seq = 0, queue = Promise.resolve();
const fileName = (f, ext) => f.name.replace(/\.[a-z0-9]+$/i, "") + "-cutout." + ext;

async function addFile(file, name = file.name) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { return toast(`${name} isn’t an image this browser can open`); }
  const k = Math.min(1, WORK / Math.max(bmp.width, bmp.height)), W = Math.round(bmp.width * k), H = Math.round(bmp.height * k);
  if (k < 1) { const c = canvas(W, H); c.getContext("2d").drawImage(bmp, 0, 0, W, H); bmp.close?.(); bmp = await createImageBitmap(c); }
  const f = { id: ++seq, name, bmp, W, H, strokes: [], kc: canvas(W, H), ec: canvas(W, H) };
  FILES.push(f); if (!cur) cur = f; renderList(); showWork();
  enqueue(f); return f;
}
function enqueue(f) { f.busy = true; renderList(); queue = queue.then(() => runModel(f)).catch(() => {}); return queue; }
async function runModel(f) {
  if (!FILES.includes(f)) return;
  f.busy = true; f.err = null; if (f === cur) status(sessions[S.model] ? "Finding the subject…" : "Loading the on-device AI (first time only)…"); renderList();
  try {
    const raw = await segment(f.bmp, S.model);
    const rc = canvas(raw.w, raw.h), rx = ctx2(rc), id = rx.createImageData(raw.w, raw.h);
    for (let i = 0; i < raw.data.length; i++) { id.data[i * 4 + 3] = Math.round(raw.data[i] * 255); }
    rx.putImageData(id, 0, 0);
    const up = canvas(f.W, f.H), ux = ctx2(up); ux.imageSmoothingQuality = "high"; ux.drawImage(rc, 0, 0, f.W, f.H);
    const a = ux.getImageData(0, 0, f.W, f.H).data, base = new Uint8ClampedArray(f.W * f.H); for (let i = 0; i < base.length; i++) base[i] = a[i * 4 + 3];
    f.base = base; f.model = S.model; f.sig = null;
  } catch (e) { console.warn(e); f.err = "Couldn’t run the AI here — try another browser"; }
  f.busy = false; renderList(); if (f === cur) { status(""); paint(); }
}

// settings-dependent refinement (cached by signature)
const refSig = () => [S.feather, S.shift, S.hard, S.clean, S.specks].join();
function refine(f) {
  if (!f.base || f.sig === refSig()) return;
  const { W, H } = f, N = W * H; let a = f.base;
  const width = Math.max(0.04, 1 - S.hard / 100 * 0.94);
  let center = 0.5, src = a;
  if (S.shift) { src = blur(a, W, H, Math.abs(S.shift)); center = S.shift > 0 ? 0.18 : 0.82; }
  const lo = Math.max(0, center - width / 2) * 255, hi = Math.min(1, center + width / 2) * 255 + 0.001;
  let r = new Float32Array(N); for (let i = 0; i < N; i++) r[i] = smooth(lo, hi, src[i]) * 255;
  if (S.feather > 0) r = blur(r, W, H, S.feather);
  const ref = new Uint8ClampedArray(N); for (let i = 0; i < N; i++) ref[i] = r[i];
  if (S.specks) despeckle(ref, W, H);
  // clean edge colours: semi-transparent pixels take the colour of the nearby solid subject, not the old background
  const c = canvas(W, H), x = ctx2(c); x.drawImage(f.bmp, 0, 0); const px = x.getImageData(0, 0, W, H).data, col = new Uint8ClampedArray(N * 3);
  for (let i = 0; i < N; i++) { col[i * 3] = px[i * 4]; col[i * 3 + 1] = px[i * 4 + 1]; col[i * 3 + 2] = px[i * 4 + 2]; }
  if (S.clean) {
    const solid = new Float32Array(N); for (let i = 0; i < N; i++) solid[i] = ref[i] > 235 ? 1 : 0;
    const R = Math.max(3, Math.round(Math.max(W, H) / 300)), ws = blur(solid, W, H, R), ch = [0, 1, 2].map((k) => { const p = new Float32Array(N); for (let i = 0; i < N; i++) p[i] = solid[i] * px[i * 4 + k]; return blur(p, W, H, R); });
    for (let i = 0; i < N; i++) if (ref[i] > 0 && ref[i] <= 235 && ws[i] > 0.02) { const t = 1 - ref[i] / 255; for (let k = 0; k < 3; k++) col[i * 3 + k] = col[i * 3 + k] * (1 - t) + (ch[k][i] / ws[i]) * t; }
  }
  f.ref = ref; f.col = col; f.sig = refSig(); f.cut = null;
}
// combine with keep / erase strokes → cut-out canvas, bbox
function compose(f) {
  refine(f); if (!f.ref) return null;
  if (f.cut) return f.cut;
  const { W, H } = f, N = W * H, keep = ctx2(f.kc).getImageData(0, 0, W, H).data, er = ctx2(f.ec).getImageData(0, 0, W, H).data;
  const c = canvas(W, H), x = ctx2(c), id = x.createImageData(W, H), d = id.data, alpha = new Uint8ClampedArray(N);
  const src = f.srcA ??= (() => { const t = canvas(W, H), tx = ctx2(t); tx.drawImage(f.bmp, 0, 0); const p = tx.getImageData(0, 0, W, H).data, a = new Uint8ClampedArray(N); for (let i = 0; i < N; i++) a[i] = p[i * 4 + 3]; return a; })();
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    let a = Math.max(f.ref[i], keep[i * 4 + 3]); a = (a * (255 - er[i * 4 + 3]) / 255) * src[i] / 255; alpha[i] = a;
    d[i * 4] = f.col[i * 3]; d[i * 4 + 1] = f.col[i * 3 + 1]; d[i * 4 + 2] = f.col[i * 3 + 2]; d[i * 4 + 3] = a;
    if (a > 24) { const xx = i % W, yy = (i / W) | 0; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
  }
  // kept strokes outside the AI mask use the photo's own colours
  if (f.strokes.some((s) => s.mode === "keep")) { const t = canvas(W, H), tx = ctx2(t); tx.drawImage(f.bmp, 0, 0); const p = tx.getImageData(0, 0, W, H).data; for (let i = 0; i < N; i++) if (keep[i * 4 + 3] > f.ref[i]) { d[i * 4] = p[i * 4]; d[i * 4 + 1] = p[i * 4 + 1]; d[i * 4 + 2] = p[i * 4 + 2]; } }
  x.putImageData(id, 0, 0);
  f.cut = c; f.alpha = alpha; f.bbox = x1 < 0 ? { x: 0, y: 0, w: W, h: H, empty: true } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; f.stk = null;
  return c;
}
const invalidate = (f) => { if (f) { f.cut = null; f.stk = null; } };

// ================================================================== layout + render
const CROPS = { original: null, subject: 0, "1:1": 1, "4:5": 4 / 5, "9:16": 9 / 16, "16:9": 16 / 9 };
function layout(f) {
  const { W, H } = f, bb = f.bbox && !f.bbox.empty ? f.bbox : { x: 0, y: 0, w: W, h: H };
  if (S.crop === "original") return { ow: W, oh: H, ox: 0, oy: 0, bb };
  const pad = (S.pad / 100) * Math.max(bb.w, bb.h), cw = bb.w + 2 * pad, ch = bb.h + 2 * pad, r = CROPS[S.crop];
  let ow = cw, oh = ch; if (r) { if (cw / ch > r) oh = cw / r; else ow = ch * r; }
  let ox = (ow - bb.w) / 2 - bb.x, oy = (oh - bb.h) / 2 - bb.y;
  if (bb.y + bb.h >= H - 2) oy = oh - (bb.y + bb.h); // subject cut off by the photo's bottom edge stays on the bottom edge
  return { ow, oh, ox, oy, bb };
}
function sticker(f) {
  if (f.stk && f.stkSig === S.outW + S.outCol) return f.stk;
  const { W, H } = f, P = Math.ceil(S.outW * 1.5) + 2, w = W + 2 * P, h = H + 2 * P, a = new Float32Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[(y + P) * w + x + P] = f.alpha[y * W + x];
  const b = blur(a, w, h, S.outW / 1.6), c = canvas(w, h), x = ctx2(c), id = x.createImageData(w, h), [r, g, bl] = hexRgb(S.outCol);
  for (let i = 0; i < w * h; i++) { id.data[i * 4] = r; id.data[i * 4 + 1] = g; id.data[i * 4 + 2] = bl; id.data[i * 4 + 3] = smooth(8, 40, b[i]) * 255; }
  x.putImageData(id, 0, 0); f.stk = { c, P }; f.stkSig = S.outW + S.outCol; return f.stk;
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
let bgImage = null;
const CAN_FILTER = (() => { try { const x = document.createElement("canvas").getContext("2d"); x.filter = "blur(2px)"; return x.filter === "blur(2px)"; } catch { return false; } })();
function cover(x, img, w, h) { const k = Math.max(w / img.width, h / img.height); x.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k); }

/** draw f into canvas c, longest side ≤ max. view: result | mask | original. opaque: fill when no background */
function render(f, c, max, view = "result", opaque = null) {
  const cut = compose(f); const L = layout(f), s = Math.min(1, max / Math.max(L.ow, L.oh));
  c.width = Math.max(1, Math.round(L.ow * s)); c.height = Math.max(1, Math.round(L.oh * s));
  const x = c.getContext("2d"); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high";
  if (view === "original" || !cut) { x.setTransform(s, 0, 0, s, 0, 0); x.drawImage(f.bmp, L.ox, L.oy); return { s, L }; }
  if (view === "mask") { x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.setTransform(s, 0, 0, s, 0, 0); x.drawImage(maskCanvas(f), L.ox, L.oy); return { s, L }; }
  const bg = S.bgType;
  if (bg === "colour") { x.fillStyle = S.bgCol; x.fillRect(0, 0, c.width, c.height); }
  else if (bg === "gradient") { const [a, b] = GRADS[S.grad] || GRADS[0], g = x.createLinearGradient(0, 0, c.width, c.height); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); }
  else if (bg === "blur") {
    // portrait mode: the blurred photo sits exactly behind the sharp subject; beyond the photo, a featureless wash of its colours
    const wash = canvas(4, 4); cover(wash.getContext("2d"), f.bmp, 4, 4); x.drawImage(wash, 0, 0, c.width, c.height);
    const r = (S.bgBlur / 1000) * Math.max(c.width, c.height);
    if (CAN_FILTER) { x.save(); x.filter = `blur(${r.toFixed(1)}px)`; x.drawImage(f.bmp, L.ox * s, L.oy * s, f.W * s, f.H * s); x.restore(); }
    else { const k = Math.max(2, r / 1.5), t = canvas((f.W * s) / k, (f.H * s) / k); t.getContext("2d").drawImage(f.bmp, 0, 0, t.width, t.height); x.drawImage(t, L.ox * s, L.oy * s, f.W * s, f.H * s); }
    x.fillStyle = "rgba(0,0,0,.06)"; x.fillRect(0, 0, c.width, c.height);
  }
  else if (bg === "image" && bgImage) cover(x, bgImage, c.width, c.height);
  else if (opaque) { x.fillStyle = opaque; x.fillRect(0, 0, c.width, c.height); }
  x.setTransform(s, 0, 0, s, 0, 0);
  const bb = f.bbox;
  if (S.shadow === "contact" && !bb.empty) {
    const cx = L.ox + bb.x + bb.w / 2, cy = L.oy + bb.y + bb.h, rx = bb.w * 0.46, ry = Math.max(4, bb.w * 0.07);
    x.save(); x.translate(cx, cy); x.scale(1, ry / rx); const g = x.createRadialGradient(0, 0, 0, 0, 0, rx); g.addColorStop(0, `rgba(0,0,0,${S.shOp / 100})`); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill(); x.restore();
  }
  if (S.outline) { const { c: sc, P } = sticker(f); x.drawImage(sc, L.ox - P, L.oy - P); }
  if (S.shadow === "soft") { const m = Math.max(bb.w, bb.h); x.save(); x.shadowColor = `rgba(0,0,0,${S.shOp / 100})`; x.shadowBlur = m * 0.05 * s; x.shadowOffsetY = m * 0.025 * s; x.drawImage(S.outline ? sticker(f).c : cut, S.outline ? L.ox - sticker(f).P : L.ox, S.outline ? L.oy - sticker(f).P : L.oy); x.restore(); if (S.outline) { const { c: sc, P } = sticker(f); x.drawImage(sc, L.ox - P, L.oy - P); } }
  x.drawImage(cut, L.ox, L.oy);
  return { s, L };
}
function maskCanvas(f) { const { W, H } = f, c = canvas(W, H), x = ctx2(c), id = x.createImageData(W, H); for (let i = 0; i < W * H; i++) { const v = f.alpha[i]; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; } x.putImageData(id, 0, 0); return c; }

// ================================================================== preview + brush
let view = "result", brush = "off", drawn = null, raf = 0;
const VIEW = $("#view");
function paint() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    if (!cur) return;
    const box = $("#viewBox").getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    drawn = render(cur, VIEW, Math.max(box.width, 320) * dpr, view);
    const dim = $("#dims"); const L = drawn.L; dim.textContent = `${Math.round(L.ow)} × ${Math.round(L.oh)} px`;
    $("#check").textContent = cur.err || (cur.busy ? "Working…" : cur.bbox?.empty ? "No clear subject found — paint it in with Keep" : `${MODELS[cur.model] || ""} model`);
    renderThumb(cur);
  });
}
function toImage(e) { const r = VIEW.getBoundingClientRect(), k = VIEW.width / r.width; return { x: ((e.clientX - r.left) * k) / drawn.s - drawn.L.ox, y: ((e.clientY - r.top) * k) / drawn.s - drawn.L.oy, k }; }
let stroke = null;
VIEW.addEventListener("pointerdown", (e) => {
  if (brush === "off" || !cur?.base || view === "original") return;
  VIEW.setPointerCapture(e.pointerId); const p = toImage(e), size = (S.bsize * p.k) / drawn.s;
  stroke = { mode: brush, size, pts: [[p.x, p.y]] }; cur.strokes.push(stroke); line(cur, stroke, 0); invalidate(cur); paint(); syncUndo();
});
VIEW.addEventListener("pointermove", (e) => {
  moveCursor(e);
  if (!stroke) return; const p = toImage(e); stroke.pts.push([p.x, p.y]); line(cur, stroke, stroke.pts.length - 2); invalidate(cur); paint();
});
const end = () => { if (stroke) { stroke = null; renderList(); } };
VIEW.addEventListener("pointerup", end); VIEW.addEventListener("pointercancel", end);
VIEW.addEventListener("pointerleave", () => ($("#cursor").hidden = true));
function moveCursor(e) {
  const cu = $("#cursor"); if (brush === "off" || view === "original") return (cu.hidden = true);
  const r = VIEW.getBoundingClientRect(), b = $("#viewBox").getBoundingClientRect(); cu.hidden = false;
  cu.style.width = cu.style.height = S.bsize + "px"; cu.style.left = e.clientX - b.left + "px"; cu.style.top = e.clientY - b.top + "px"; cu.dataset.mode = brush; void r;
}
function line(f, s, from) {
  const x = (s.mode === "keep" ? f.kc : f.ec).getContext("2d"); const other = (s.mode === "keep" ? f.ec : f.kc).getContext("2d");
  for (const [cx, mode] of [[x, "source-over"], [other, "destination-out"]]) {
    cx.save(); cx.globalCompositeOperation = mode; cx.strokeStyle = cx.fillStyle = "#fff"; cx.lineWidth = s.size; cx.lineCap = cx.lineJoin = "round";
    const p = s.pts; cx.beginPath(); cx.moveTo(p[from][0], p[from][1]); for (let i = from + 1; i < p.length; i++) cx.lineTo(p[i][0], p[i][1]); if (p.length === 1) { cx.arc(p[0][0], p[0][1], s.size / 2, 0, Math.PI * 2); cx.fill(); } else cx.stroke(); cx.restore();
  }
}
function replay(f) { for (const c of [f.kc, f.ec]) c.getContext("2d").clearRect(0, 0, f.W, f.H); for (const s of f.strokes) line(f, s, 0); invalidate(f); }
function undo() { if (!cur?.strokes.length) return; cur.strokes.pop(); replay(cur); paint(); syncUndo(); }
function resetEdits() { if (!cur) return; cur.strokes = []; replay(cur); paint(); syncUndo(); toast("Brush edits cleared"); }
const syncUndo = () => { $("#undo").disabled = !cur?.strokes.length; $("#resetEdits").disabled = !cur?.strokes.length; };
function setBrush(m) { brush = m; $$("#brushes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === brush))); VIEW.classList.toggle("painting", brush !== "off"); if (brush !== "off" && view === "original") setView("result"); }
function setView(v) { view = v; $$("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === view))); paint(); }

// ================================================================== UI
function status(t) { $("#busy").hidden = !t; $("#busyT").textContent = t; }
function showWork() { const has = FILES.length > 0; $("#empty").hidden = has; $("#work").hidden = !has; $("#batch").hidden = FILES.length < 2; }
function renderThumb(f) { const li = $(`#flist li[data-id="${f.id}"] img`); if (!li || f.busy) return; const t = canvas(1, 1); render(f, t, 96); li.src = t.toDataURL(); }
function renderList() {
  showWork();
  $("#flist").innerHTML = FILES.map((f) => `<li data-id="${f.id}" aria-current="${f === cur}" tabindex="0"><img alt=""><span class="nm">${f.name.replace(/</g, "&lt;")}</span><span class="sz">${f.err ? "Error" : f.busy ? "Working…" : `${f.W} × ${f.H}${f.strokes.length ? " · edited" : ""}`}</span><button class="icon-btn" data-rm="${f.id}" aria-label="Remove ${f.name.replace(/"/g, "")}">✕</button></li>`).join("");
  for (const f of FILES) if (!f.busy && f.base) renderThumb(f);
  $("#total").textContent = `${FILES.length} image${FILES.length === 1 ? "" : "s"}`;
  syncUndo();
}
$("#flist").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-rm]"); if (rm) { const id = +rm.dataset.rm, i = FILES.findIndex((f) => f.id === id); FILES.splice(i, 1); if (cur?.id === id) cur = FILES[Math.max(0, i - 1)] || null; renderList(); if (cur) paint(); return; }
  const li = e.target.closest("li"); if (li) { cur = FILES.find((f) => f.id === +li.dataset.id); renderList(); paint(); if (cur.busy) status("Finding the subject…"); else status(""); }
});
$("#flist").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("li")) e.target.click(); });
$("#clearAll").addEventListener("click", () => { FILES = []; cur = null; renderList(); status(""); });

async function readFiles(list) { const imgs = [...list].filter((f) => /^image\//.test(f.type) || /\.(png|jpe?g|webp|avif|gif|bmp|heic)$/i.test(f.name)); if (!imgs.length) return toast("Drop a photo — JPG, PNG, WebP or AVIF"); let first = null; for (const f of imgs) { const r = await addFile(f); first ??= r; } if (first) { cur = first; renderList(); paint(); } }
$("#fileIn").addEventListener("change", (e) => { readFiles(e.target.files); e.target.value = ""; });
for (const id of ["#openBtn", "#addMore"]) $(id).addEventListener("click", () => $("#fileIn").click());
$("#drop").addEventListener("click", () => $("#fileIn").click()); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fileIn").click(); } });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", (e) => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); document.body.classList.remove("svg-over"); if (e.target.closest?.("#bgImgDrop")) return; readFiles(e.dataTransfer.files); });
addEventListener("paste", (e) => { if (e.target.matches?.("input,textarea")) return; const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); readFiles(fs); } });
$("#sample").addEventListener("click", async () => { const b = await (await fetch("/portrait.webp")).blob(); if (S.model !== "modnet") { S.model = "modnet"; save(); sync(); } const f = await addFile(new File([b], "portrait.webp", { type: "image/webp" })); cur = f; renderList(); paint(); });

// settings controls
const segs = { models: "model", bgTypes: "bgType", shadows: "shadow", crops: "crop", views: null, brushes: null };
$("#models").innerHTML = Object.entries(MODELS).map(([k, v]) => `<button data-v="${k}">${v}</button>`).join("");
$("#crops").innerHTML = Object.keys(CROPS).map((k) => `<button data-v="${k}">${k === "original" ? "Original" : k === "subject" ? "Fit" : k}</button>`).join("");
$("#grads").innerHTML = GRADS.map(([a, b], i) => `<button data-g="${i}" aria-label="Gradient ${i + 1}" style="background:linear-gradient(135deg,${a},${b})"></button>`).join("");
for (const [id, k] of Object.entries(segs)) if (k) $$(`#${id} button`).forEach((b) => b.addEventListener("click", () => { const was = S[k]; S[k] = b.dataset.v; save(); sync(); if (k === "model" && was !== S[k]) { for (const f of FILES) enqueue(f); } else paint(); }));
$$("#views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.v)));
$$("#brushes button").forEach((b) => b.addEventListener("click", () => setBrush(b.dataset.v)));
const RANGES = { feather: "px", shift: "px", hard: "%", bgBlur: "", shOp: "%", outW: "px", pad: "%", bsize: "px" };
for (const k of Object.keys(RANGES)) $("#" + k).addEventListener("input", (e) => { S[k] = +e.target.value; save(); syncOut(); if (["feather", "shift", "hard"].includes(k)) FILES.forEach((f) => (f.sig = null)); if (k === "outW") FILES.forEach((f) => (f.stk = null)); paintSoon(); });
let pT = 0; const paintSoon = () => { clearTimeout(pT); pT = setTimeout(paint, 60); };
for (const k of ["clean", "specks"]) $("#" + k).addEventListener("change", (e) => { S[k] = e.target.checked; save(); FILES.forEach((f) => (f.sig = null)); paint(); });
$("#outline").addEventListener("change", (e) => { S.outline = e.target.checked; save(); sync(); paint(); });
$("#outCol").addEventListener("input", (e) => { S.outCol = e.target.value; save(); paintSoon(); });
$("#bgCol").addEventListener("input", (e) => { S.bgCol = e.target.value; S.bgType = "colour"; save(); sync(); paintSoon(); });
$("#swatches").addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (!b) return; S.bgCol = b.dataset.c; S.bgType = "colour"; save(); sync(); paint(); });
$("#grads").addEventListener("click", (e) => { const b = e.target.closest("[data-g]"); if (!b) return; S.grad = +b.dataset.g; S.bgType = "gradient"; save(); sync(); paint(); });
$("#bgImgBtn").addEventListener("click", () => $("#bgImgIn").click());
$("#bgImgIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { bgImage = await createImageBitmap(f); S.bgType = "image"; save(); sync(); paint(); } catch { toast("That background image couldn’t be opened"); } });
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); syncOut(); });
$("#undo").addEventListener("click", undo); $("#resetEdits").addEventListener("click", resetEdits);

function syncOut() {
  for (const [k, u] of Object.entries(RANGES)) { const el = $("#" + k); el.value = S[k]; const o = $("#" + k + "V"); if (o) o.textContent = (k === "shift" && S[k] > 0 ? "+" : "") + S[k] + u; el.style.setProperty("--p", ((S[k] - el.min) / (el.max - el.min)) * 100 + "%"); }
  $("#dlBtn").textContent = `Download ${S.fmt.toUpperCase()}`;
}
function sync() {
  for (const [id, k] of Object.entries(segs)) if (k) $$(`#${id} button`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S[k])));
  $$("#swatches [data-c]").forEach((b) => b.setAttribute("aria-pressed", String(S.bgType === "colour" && b.dataset.c.toLowerCase() === S.bgCol.toLowerCase())));
  $$("#grads [data-g]").forEach((b) => b.setAttribute("aria-pressed", String(S.bgType === "gradient" && +b.dataset.g === S.grad)));
  $("#bgCol").value = S.bgCol; $("#outCol").value = S.outCol; $("#clean").checked = S.clean; $("#specks").checked = S.specks; $("#outline").checked = S.outline; $("#fmt").value = S.fmt;
  $("#bgColRow").hidden = S.bgType !== "colour"; $("#gradRow").hidden = S.bgType !== "gradient"; $("#blurRow").hidden = S.bgType !== "blur"; $("#imgRow").hidden = S.bgType !== "image";
  $("#shRow").hidden = S.shadow === "none"; $("#outRow").hidden = !S.outline; $("#padRow").hidden = S.crop === "original";
  $("#modelNote").textContent = S.model === "modnet" ? "Tuned for people: portraits, selfies and hair." : "Products, pets, objects, logos and people.";
  syncOut();
}
(async () => { const b = await sget("brand").catch(() => null); const pal = [...new Set(["#ffffff", "#000000", "#f2f2f7", "#1c1c1e", ...((b && b.palette) || []).filter((h) => /^#[0-9a-f]{6}$/i.test(h))])].slice(0, 10); $("#swatches").innerHTML = pal.map((c) => `<button data-c="${c}" aria-label="Background ${c}" style="background:${c}"></button>`).join(""); sync(); })();

// ================================================================== export
async function ensure(f) { if (f.busy || !f.base) { await queue; } compose(f); }
async function blobOf(f, type = S.fmt) {
  await ensure(f); if (!f.base) throw new Error("not ready");
  const mime = { png: "image/png", webp: "image/webp", jpg: "image/jpeg" }[type], c = canvas(1, 1);
  render(f, c, 4096, "result", type === "jpg" ? "#ffffff" : null); return canvasBlob(c, mime, 0.92);
}
$("#dlBtn").addEventListener("click", async () => { if (!cur) return; try { download(await blobOf(cur), fileName(cur, S.fmt)); } catch { toast("Still working — try again in a moment"); } });
$("#maskBtn").addEventListener("click", async () => { if (!cur) return; await ensure(cur); if (!cur.alpha) return; download(await canvasBlob(maskCanvas(cur), "image/png"), cur.name.replace(/\.[a-z0-9]+$/i, "") + "-mask.png"); });
async function copyImg() { if (!cur) return; try { const b = await blobOf(cur, "png"); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); toast("Cut-out copied — paste it anywhere"); } catch { toast("Your browser blocked image copying — use Download instead"); } }
$("#copyBtn").addEventListener("click", copyImg);
$("#zipBtn").addEventListener("click", async () => {
  if (!FILES.length) return; toast("Building your ZIP…"); const out = [], used = {};
  for (const f of FILES) { try { let n = fileName(f, S.fmt); used[n] = (used[n] || 0) + 1; if (used[n] > 1) n = n.replace(/(\.\w+)$/, `-${used[n]}$1`); out.push({ name: n, data: new Uint8Array(await (await blobOf(f)).arrayBuffer()) }); } catch {} }
  const z = makeZip(out); download(z instanceof Blob ? z : new Blob([z], { type: "application/zip" }), "cutouts.zip");
});

// keyboard
addEventListener("keydown", (e) => {
  if (e.target.matches?.("input,textarea,select") || e.altKey) return;
  const k = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); return undo(); }
  if (e.metaKey || e.ctrlKey) return;
  if (k === "o") $("#fileIn").click(); else if (k === "c") copyImg(); else if (k === "p") $("#dlBtn").click();
  else if (k === "k") setBrush(brush === "keep" ? "off" : "keep"); else if (k === "e") setBrush(brush === "erase" ? "off" : "erase"); else if (k === "escape") setBrush("off");
  else if (k === "m") setView(view === "mask" ? "result" : "mask");
  else if (k === "[" || k === "]") { S.bsize = Math.max(4, Math.min(300, S.bsize + (k === "]" ? 6 : -6))); save(); syncOut(); }
  else if ((k === "arrowdown" || k === "arrowup") && FILES.length > 1) { e.preventDefault(); const i = FILES.indexOf(cur), j = Math.max(0, Math.min(FILES.length - 1, i + (k === "arrowdown" ? 1 : -1))); cur = FILES[j]; renderList(); paint(); }
  else return;
});
shortcut("O", "Open photos"); shortcut("K / E", "Paint keep / erase"); shortcut("[ ]", "Brush size"); shortcut("⌘Z", "Undo a brush stroke"); shortcut("M", "Show the mask"); shortcut("C", "Copy the cut-out"); shortcut("P", "Download");
command({ t: "Remove background from clipboard image", i: "✂︎", k: "remove background cutout clipboard paste", run: async () => { try { const items = await navigator.clipboard.read(); for (const it of items) { const t = it.types.find((x) => x.startsWith("image/")); if (t) return readFiles([new File([await it.getType(t)], "pasted." + t.split("/")[1], { type: t })]); } toast("No image on the clipboard"); } catch { toast("Paste with ⌘V / Ctrl V instead"); } } });
addEventListener("resize", () => cur && paint());

sync(); renderList(); setView("result"); setBrush("off");
// start downloading the AI on the first sign of use, not on every visit (it is ~20 MB, cached afterwards)
const warm = () => { ort().then(() => session(S.model)).catch(() => {}); for (const ev of ["pointerdown", "dragenter", "keydown"]) removeEventListener(ev, warm, true); };
for (const ev of ["pointerdown", "dragenter", "keydown"]) addEventListener(ev, warm, true);
