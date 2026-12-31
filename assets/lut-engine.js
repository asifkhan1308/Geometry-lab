// LUT engine — eternldraft. One colour pipeline, evaluated per colour and baked into a 3D LUT: the preview samples that
// LUT on the GPU, so what you see is exactly what the exported .cube does. Pure functions, no DOM.

// ------------------------------------------------------------------ colour spaces
const toLin = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const toSrgbS = (v) => (v < 0 ? -toSrgb(-v) : toSrgb(v));
export function linToOklab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function oklabToLin(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
export const srgbToOklab = (r, g, b) => linToOklab(toLin(r), toLin(g), toLin(b));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hueRGB = (deg) => { const h = (((deg % 360) + 360) % 360) / 60, x = 1 - Math.abs((h % 2) - 1); const [r, g, b] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x]; return [r, g, b]; };

// ------------------------------------------------------------------ parameters
export const BANDS = [["Red", 25], ["Orange", 55], ["Yellow", 100], ["Green", 140], ["Aqua", 195], ["Blue", 255], ["Purple", 300], ["Magenta", 340]];
const ID_CURVE = () => [[0, 0], [1, 1]];
export const defaults = () => ({
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, fade: 0,
  temp: 0, tint: 0, vibrance: 0, saturation: 0, mono: 0,
  lift: { x: 0, y: 0, l: 0 }, gamma: { x: 0, y: 0, l: 0 }, gain: { x: 0, y: 0, l: 0 },
  curves: { m: ID_CURVE(), r: ID_CURVE(), g: ID_CURVE(), b: ID_CURVE() },
  mixer: BANDS.map(() => ({ h: 0, s: 0, l: 0 })),
  strength: 100,
});
export function normalise(p) {
  const d = defaults(), o = { ...d, ...(p || {}) };
  for (const k of ["lift", "gamma", "gain"]) o[k] = { ...d[k], ...(o[k] || {}) };
  o.curves = { ...d.curves, ...(o.curves || {}) }; for (const k of "mrgb") if (!Array.isArray(o.curves[k]) || o.curves[k].length < 2) o.curves[k] = ID_CURVE();
  o.mixer = d.mixer.map((b, i) => ({ ...b, ...((o.mixer || [])[i] || {}) }));
  return o;
}

// ------------------------------------------------------------------ curves: monotone cubic (Fritsch–Carlson) → 1024-entry table
export function curveTable(pts, N = 1024) {
  const p = [...pts].map(([x, y]) => [clamp01(x), clamp01(y)]).sort((a, b) => a[0] - b[0]); const t = new Float32Array(N);
  if (p.length === 2 && p[0][0] === 0 && p[0][1] === 0 && p[1][0] === 1 && p[1][1] === 1) { for (let i = 0; i < N; i++) t[i] = i / (N - 1); return t; }
  const n = p.length, dx = [], dy = [], m = []; for (let i = 0; i < n - 1; i++) { dx.push(Math.max(1e-6, p[i + 1][0] - p[i][0])); dy.push((p[i + 1][1] - p[i][1]) / dx[i]); }
  m.push(dy[0]); for (let i = 1; i < n - 1; i++) m.push(dy[i - 1] * dy[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / dy[i - 1] + (dx[i] + 2 * dx[i - 1]) / dy[i])); m.push(dy[n - 2]);
  for (let i = 0; i < N; i++) {
    const x = i / (N - 1); if (x <= p[0][0]) { t[i] = p[0][1]; continue; } if (x >= p[n - 1][0]) { t[i] = p[n - 1][1]; continue; }
    let k = 0; while (k < n - 2 && x > p[k + 1][0]) k++;
    const h = dx[k], s = (x - p[k][0]) / h, s2 = s * s, s3 = s2 * s;
    t[i] = clamp01((2 * s3 - 3 * s2 + 1) * p[k][1] + (s3 - 2 * s2 + s) * h * m[k] + (-2 * s3 + 3 * s2) * p[k + 1][1] + (s3 - s2) * h * m[k + 1]);
  }
  return t;
}
const look = (t, v) => { v = clamp01(v) * (t.length - 1); const i = Math.floor(v), f = v - i; return i >= t.length - 1 ? t[t.length - 1] : t[i] + (t[i + 1] - t[i]) * f; };

// ------------------------------------------------------------------ 3D LUT sampling (trilinear; data r fastest, then g, then b)
export function sampleLUT(L, r, g, b) {
  const N = L.size, d = L.data, lo = L.min || [0, 0, 0], hi = L.max || [1, 1, 1], out = [0, 0, 0];
  if (L.kind === "1d") { for (let c = 0; c < 3; c++) { const v = clamp01(([r, g, b][c] - lo[c]) / (hi[c] - lo[c])) * (N - 1), i = Math.min(N - 2, Math.floor(v)), f = v - i; out[c] = d[i * 3 + c] * (1 - f) + d[(i + 1) * 3 + c] * f; } return out; }
  const fx = clamp01((r - lo[0]) / (hi[0] - lo[0])) * (N - 1), fy = clamp01((g - lo[1]) / (hi[1] - lo[1])) * (N - 1), fz = clamp01((b - lo[2]) / (hi[2] - lo[2])) * (N - 1);
  const x0 = Math.min(N - 2, Math.floor(fx)), y0 = Math.min(N - 2, Math.floor(fy)), z0 = Math.min(N - 2, Math.floor(fz)), tx = fx - x0, ty = fy - y0, tz = fz - z0;
  for (let c = 0; c < 3; c++) {
    const at = (x, y, z) => d[((z * N + y) * N + x) * 3 + c];
    const c00 = at(x0, y0, z0) * (1 - tx) + at(x0 + 1, y0, z0) * tx, c10 = at(x0, y0 + 1, z0) * (1 - tx) + at(x0 + 1, y0 + 1, z0) * tx;
    const c01 = at(x0, y0, z0 + 1) * (1 - tx) + at(x0 + 1, y0, z0 + 1) * tx, c11 = at(x0, y0 + 1, z0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1, z0 + 1) * tx;
    out[c] = (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  }
  return out;
}

// ------------------------------------------------------------------ the pipeline
// ctx: { input: { lut, amt }, match: { ms, ss, mr, sr, amt } } — stages that aren't part of the look itself
export function compile(p, ctx = {}) {
  p = normalise(p);
  const ev = Math.pow(2, p.exposure), t = p.temp / 100, ti = p.tint / 100;
  let wr = 1 + 0.3 * t, wg = 1 - 0.22 * ti, wb = 1 - 0.3 * t; const wl = 0.2126 * wr + 0.7152 * wg + 0.0722 * wb; wr /= wl; wg /= wl; wb /= wl;
  const maxIn = ev * Math.max(wr, wg, wb), rollK = 1 - Math.exp(-(Math.max(0.8001, maxIn) - 0.8) / 0.2);
  const kx = Math.pow(2, (p.contrast / 100) * 1.25), PIV = 0.45;
  const H = p.highlights / 100, Sh = p.shadows / 100, Wh = p.whites / 100, Bl = p.blacks / 100, F = p.fade / 100;
  const wheel = (w, k) => { const s = Math.min(1, Math.hypot(w.x, w.y)); if (!s) return [w.l / 100 * k, w.l / 100 * k, w.l / 100 * k];
    const c = hueRGB((Math.atan2(w.y, w.x) * 180) / Math.PI), y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v) => (v - y) * s * k * 0.9 + (w.l / 100) * k); };
  const LI = wheel(p.lift, 0.18), GA = wheel(p.gamma, 0.55), GN = wheel(p.gain, 0.45), gx = GA.map((v) => Math.pow(2, -v));
  const cm = curveTable(p.curves.m), cr = curveTable(p.curves.r), cg = curveTable(p.curves.g), cb = curveTable(p.curves.b);
  const idC = (k) => p.curves[k].length === 2 && p.curves[k][0][0] === 0 && p.curves[k][0][1] === 0 && p.curves[k][1][0] === 1 && p.curves[k][1][1] === 1;
  const anyCurve = !(idC("m") && idC("r") && idC("g") && idC("b"));
  const mix = p.mixer.map((b, i) => ({ c: BANDS[i][1], h: b.h, s: b.s / 100, l: b.l / 100 })), anyMix = mix.some((b) => b.h || b.s || b.l);
  const sat = 1 + p.saturation / 100, vib = p.vibrance / 100, mono = p.mono / 100, anyLab = anyMix || sat !== 1 || vib;
  const st = p.strength / 100, inp = ctx.input && ctx.input.lut && ctx.input.amt > 0 ? ctx.input : null, mt = ctx.match && ctx.match.amt > 0 ? ctx.match : null;
  const tone = (v, Y, adj) => {
    if (v > PIV || v < PIV) { const x = clamp01(v); v = x < PIV ? PIV * Math.pow(x / PIV, kx) : 1 - (1 - PIV) * Math.pow((1 - x) / (1 - PIV), kx); }
    return v + adj * (adj > 0 ? 1 - v : v);
  };
  return function grade(r, g, b) {
    const r0 = r, g0 = g, b0 = b;
    if (inp) { const o = sampleLUT(inp.lut, r, g, b); r += (o[0] - r) * inp.amt; g += (o[1] - g) * inp.amt; b += (o[2] - b) * inp.amt; }
    if (mt) { const [L, A, B] = srgbToOklab(clamp01(r), clamp01(g), clamp01(b)), q = [L, A, B].map((v, i) => (v - mt.ms[i]) * (mt.sr[i] / Math.max(1e-4, mt.ss[i])) + mt.mr[i]);
      const o = oklabToLin(L + (q[0] - L) * mt.amt, A + (q[1] - A) * mt.amt, B + (q[2] - B) * mt.amt); r = toSrgbS(o[0]); g = toSrgbS(o[1]); b = toSrgbS(o[2]); }
    // exposure and white balance in linear light
    let lr = toLin(clamp01(r)) * ev * wr, lg = toLin(clamp01(g)) * ev * wg, lb = toLin(clamp01(b)) * ev * wb;
    const roll = (v) => (maxIn <= 1.0001 || v <= 0.8 ? v : 0.8 + (0.2 * (1 - Math.exp(-(v - 0.8) / 0.2))) / rollK);          // soft shoulder, only when exposure pushes past white
    r = toSrgb(roll(lr)); g = toSrgb(roll(lg)); b = toSrgb(roll(lb));
    // tone: contrast per channel, regional adjustments on luma masks
    const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const adj = H * 0.45 * smooth(0.45, 1, Y) + Sh * 0.5 * (1 - smooth(0, 0.55, Y)) + Wh * 0.35 * smooth(0.7, 1.02, Y) + Bl * 0.3 * (1 - smooth(-0.02, 0.28, Y));
    r = tone(r, Y, adj); g = tone(g, Y, adj); b = tone(b, Y, adj);
    if (mono) { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; r += (y - r) * mono; g += (y - g) * mono; b += (y - b) * mono; }       // before the wheels, so they can tint B&W
    // lift / gamma / gain
    r = Math.pow(Math.max(0, (r + LI[0] * (1 - r)) * (1 + GN[0])), gx[0]); g = Math.pow(Math.max(0, (g + LI[1] * (1 - g)) * (1 + GN[1])), gx[1]); b = Math.pow(Math.max(0, (b + LI[2] * (1 - b)) * (1 + GN[2])), gx[2]);
    // curves
    if (anyCurve) { r = look(cr, look(cm, r)); g = look(cg, look(cm, g)); b = look(cb, look(cm, b)); }
    // colour: mixer, vibrance, saturation, mono in OKLCh
    if (anyLab) {
      let [L, A, B] = linToOklab(toLin(clamp01(r)), toLin(clamp01(g)), toLin(clamp01(b))); let C = Math.hypot(A, B), h = (Math.atan2(B, A) * 180) / Math.PI;
      if (anyMix && C > 1e-4) { let dh = 0, ds = 0, dl = 0; const cw = Math.min(1, C / 0.08);
        for (const m of mix) { let d = Math.abs(((h - m.c + 540) % 360) - 180); const w = d < 50 ? 0.5 + 0.5 * Math.cos((d / 50) * Math.PI) : 0; if (!w) continue; dh += w * m.h; ds += w * m.s; dl += w * m.l; }
        h += dh * 0.3; C *= Math.max(0, 1 + ds); L += dl * 0.12 * cw; }
      if (vib) C *= 1 + vib * (1 - Math.min(1, C / 0.2)) * (vib > 0 ? 0.9 : 1);
      C *= sat;
      const hr = (h * Math.PI) / 180; A = C * Math.cos(hr); B = C * Math.sin(hr);
      let o = oklabToLin(L, A, B);
      if (o[0] < -1e-4 || o[1] < -1e-4 || o[2] < -1e-4 || o[0] > 1.0001 || o[1] > 1.0001 || o[2] > 1.0001) {      // pull chroma back into gamut
        let lo = 0, hi = 1; for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2, q = oklabToLin(L, A * m, B * m); if (q.every((v) => v >= 0 && v <= 1)) lo = m; else hi = m; } o = oklabToLin(L, A * lo, B * lo); }
      r = toSrgb(clamp01(o[0])); g = toSrgb(clamp01(o[1])); b = toSrgb(clamp01(o[2]));
    }
    if (F) { const k = 0.11 * F, s = 1 - 0.16 * F; r = k + r * s; g = k + g * s; b = k + b * s; }
    if (st !== 1) { r = r0 + (r - r0) * st; g = g0 + (g - g0) * st; b = b0 + (b - b0) * st; }
    return [clamp01(r), clamp01(g), clamp01(b)];
  };
}
export function bake(p, N = 33, ctx = {}) {
  const f = compile(p, ctx), d = new Float32Array(N * N * N * 3); let i = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = f(x / (N - 1), y / (N - 1), z / (N - 1)); d[i++] = o[0]; d[i++] = o[1]; d[i++] = o[2]; }
  return { size: N, data: d, kind: "3d" };
}

// ------------------------------------------------------------------ file formats
export function parseCube(text) {
  let size = 0, kind = "3d", min = [0, 0, 0], max = [1, 1, 1], title = ""; const vals = [];
  for (let line of text.split(/\r?\n/)) {
    line = line.trim(); if (!line || line[0] === "#") continue;
    const k = line.split(/\s+/);
    if (k[0] === "TITLE") { title = line.slice(5).trim().replace(/^"|"$/g, ""); continue; }
    if (k[0] === "LUT_3D_SIZE") { size = +k[1]; kind = "3d"; continue; }
    if (k[0] === "LUT_1D_SIZE") { size = +k[1]; kind = "1d"; continue; }
    if (k[0] === "DOMAIN_MIN") { min = k.slice(1, 4).map(Number); continue; }
    if (k[0] === "DOMAIN_MAX") { max = k.slice(1, 4).map(Number); continue; }
    if (/^LUT_|^DOMAIN_|^LUT_1D_INPUT_RANGE|^LUT_3D_INPUT_RANGE/.test(k[0])) { if (/INPUT_RANGE/.test(k[0])) { min = [+k[1], +k[1], +k[1]]; max = [+k[2], +k[2], +k[2]]; } continue; }
    if (k.length >= 3 && /^[-+.\deE]+$/.test(k[0])) vals.push(+k[0], +k[1], +k[2]);
  }
  const need = kind === "3d" ? size ** 3 * 3 : size * 3;
  if (!size || size < 2 || size > 256 || vals.length < need) throw new Error(size ? `expected ${need / 3} entries, found ${vals.length / 3}` : "no LUT_3D_SIZE or LUT_1D_SIZE line");
  return { size, kind, min, max, title, data: Float32Array.from(vals.slice(0, need)) };
}
export function writeCube(L, title = "eternldraft look") {
  const N = L.size, d = L.data, out = [`TITLE "${title.replace(/"/g, "'")}"`, `# Made with eternldraft LUT Studio`, `LUT_3D_SIZE ${N}`, `DOMAIN_MIN 0.0 0.0 0.0`, `DOMAIN_MAX 1.0 1.0 1.0`, ""];
  const f = (v) => v.toFixed(6);
  for (let i = 0; i < d.length; i += 3) out.push(`${f(d[i])} ${f(d[i + 1])} ${f(d[i + 2])}`);
  return out.join("\n") + "\n";
}
// Hald CLUT level 8: a 512 × 512 image holding a 64³ cube (r fastest), for GIMP, ImageMagick, ffmpeg haldclut, darktable
export function haldPixels(f, level = 8) {
  const N = level * level, W = level * level * level, px = new Uint8ClampedArray(W * W * 4); let i = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) { const o = f(r / (N - 1), g / (N - 1), b / (N - 1)); px[i++] = Math.round(o[0] * 255); px[i++] = Math.round(o[1] * 255); px[i++] = Math.round(o[2] * 255); px[i++] = 255; }
  return { width: W, height: W, data: px };
}
export function parseHald(img) {         // { width, height, data } → LUT (a Hald image is a square of side level³)
  const W = img.width, level = Math.round(Math.cbrt(W)); if (level ** 3 !== W || img.height !== W) throw new Error("not a Hald CLUT image");
  const N = level * level, d = new Float32Array(N * N * N * 3); for (let i = 0; i < N * N * N; i++) { d[i * 3] = img.data[i * 4] / 255; d[i * 3 + 1] = img.data[i * 4 + 1] / 255; d[i * 3 + 2] = img.data[i * 4 + 2] / 255; }
  return { size: N, kind: "3d", data: d, min: [0, 0, 0], max: [1, 1, 1] };
}
// mean and spread of an image's colours in OKLab, for Match
export function labStats(data, step = 1) {
  const s = [0, 0, 0], q = [0, 0, 0]; let n = 0;
  for (let i = 0; i < data.length; i += 4 * step) { if (data[i + 3] < 128) continue; const v = srgbToOklab(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255); for (let c = 0; c < 3; c++) { s[c] += v[c]; q[c] += v[c] * v[c]; } n++; }
  if (!n) return null; const m = s.map((v) => v / n); return { m, s: q.map((v, c) => Math.sqrt(Math.max(1e-8, v / n - m[c] * m[c]))) };
}

// ------------------------------------------------------------------ built-in looks
const W = (x, y, l = 0) => ({ x, y, l }), ang = (deg, s, l = 0) => W(Math.cos((deg * Math.PI) / 180) * s, Math.sin((deg * Math.PI) / 180) * s, l);
const C = (...p) => p;
export const LOOKS = [
  ["Teal & Orange", { contrast: 20, saturation: 8, lift: ang(195, 0.5), gamma: ang(200, 0.16), gain: ang(35, 0.24), mixer: Object.assign(Array(8).fill(null).map(() => ({ h: 0, s: 0, l: 0 })), { 4: { h: 15, s: 20, l: -5 }, 5: { h: -25, s: 10, l: -5 }, 1: { h: 0, s: 15, l: 0 } }) }],
  ["Warm Film", { contrast: 10, fade: 22, temp: 18, saturation: -8, lift: ang(40, 0.18), gain: ang(50, 0.08), curves: { m: C([0, 0], [0.25, 0.22], [0.75, 0.8], [1, 1]) } }],
  ["Cool Cinema", { contrast: 22, temp: -16, saturation: -10, highlights: -15, lift: ang(215, 0.28), gain: ang(195, 0.06) }],
  ["Bleach Bypass", { contrast: 40, saturation: -55, highlights: -10, blacks: -12, gamma: W(0, 0, -6) }],
  ["Noir", { mono: 100, contrast: 45, blacks: -18, whites: 10, curves: { m: C([0, 0], [0.22, 0.12], [0.7, 0.82], [1, 1]) } }],
  ["Silver B&W", { mono: 100, contrast: 12, fade: 18, highlights: -12, shadows: 14 }],
  ["Matte Fade", { fade: 55, contrast: -8, saturation: -14, lift: ang(230, 0.1), curves: { m: C([0, 0.08], [0.5, 0.52], [1, 0.95]) } }],
  ["Golden Hour", { temp: 32, tint: 6, exposure: 0.1, highlights: -12, vibrance: 22, gain: ang(40, 0.18), lift: ang(20, 0.1) }],
  ["Moody Green", { contrast: 16, temp: -6, tint: -12, saturation: -18, shadows: -10, lift: ang(150, 0.26), gain: ang(60, 0.08), mixer: Object.assign(Array(8).fill(null).map(() => ({ h: 0, s: 0, l: 0 })), { 3: { h: -10, s: -20, l: -12 }, 2: { h: -12, s: -15, l: 0 } }) }],
  ["Cross Process", { contrast: 24, saturation: 14, curves: { m: C([0, 0], [1, 1]), r: C([0, 0], [0.25, 0.2], [0.75, 0.85], [1, 1]), g: C([0, 0.02], [0.5, 0.55], [1, 0.98]), b: C([0, 0.12], [0.5, 0.45], [1, 0.86]) } }],
  ["Vintage 70s", { fade: 28, temp: 24, tint: 8, saturation: -16, contrast: 6, lift: ang(30, 0.2), gain: ang(55, 0.12), mixer: Object.assign(Array(8).fill(null).map(() => ({ h: 0, s: 0, l: 0 })), { 5: { h: 20, s: -40, l: 0 }, 3: { h: -25, s: -10, l: 0 } }) }],
  ["Pastel Soft", { fade: 30, contrast: -20, exposure: 0.15, saturation: -22, highlights: -10, lift: ang(300, 0.12), gain: ang(330, 0.06) }],
  ["Arctic", { temp: -34, saturation: -30, exposure: 0.08, contrast: 8, lift: ang(205, 0.22), gain: ang(200, 0.1) }],
  ["Neon Night", { contrast: 26, saturation: 22, temp: -10, tint: 18, blacks: -14, lift: ang(260, 0.34), gain: ang(320, 0.14), mixer: Object.assign(Array(8).fill(null).map(() => ({ h: 0, s: 0, l: 0 })), { 6: { h: 0, s: 30, l: 8 }, 7: { h: 0, s: 30, l: 6 } }) }],
  ["Day for Night", { exposure: -1.1, temp: -55, saturation: -40, contrast: 22, highlights: -30, lift: ang(225, 0.4), gamma: ang(220, 0.35) }],
  ["Sepia", { mono: 100, contrast: 10, fade: 12, lift: ang(30, 0.28), gain: ang(40, 0.22) }],
  ["Punchy", { contrast: 26, vibrance: 34, shadows: 12, highlights: -14, whites: 8, blacks: -8 }],
  ["Desert", { temp: 24, tint: 10, contrast: 14, saturation: -12, lift: ang(25, 0.16), mixer: Object.assign(Array(8).fill(null).map(() => ({ h: 0, s: 0, l: 0 })), { 5: { h: -20, s: -45, l: 10 }, 3: { h: -35, s: -40, l: 0 }, 1: { h: 0, s: 20, l: 0 } }) }],
].map(([name, p]) => [name, normalise({ ...p, mixer: p.mixer ? Array.from(p.mixer, (m) => m || { h: 0, s: 0, l: 0 }) : undefined })]);
