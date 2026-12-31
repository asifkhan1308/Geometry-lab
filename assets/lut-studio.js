// LUT Studio — eternldraft. Grade a photo or video and export the look as a 3D LUT. Every control feeds one pipeline
// (lut-engine.js) that is baked into a LUT; the WebGL preview samples that LUT, so the preview is the export.
import * as E from "/assets/lut-engine.js";
import * as X from "/assets/kit/export.js";
const { $, $$, toast, download, command, shortcut } = window.ED;

// ================================================================== state
const KEY = "ed-lut-v1";
let P = E.defaults(), LOOK = "", FIN = { vignette: 0, grain: 0 }, EXP = { size: 33, fmt: "cube", img: "jpg", vfmt: "mp4" }, MINE = [];
try { const o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (o.P) P = E.normalise(o.P); LOOK = o.LOOK || ""; FIN = { ...FIN, ...(o.FIN || {}) }; EXP = { ...EXP, ...(o.EXP || {}) }; MINE = (o.MINE || []).map((m) => ({ name: m.name, p: E.normalise(m.p) })); } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ P, LOOK, FIN, EXP, MINE })); } catch {} };
const CTX = { input: null, match: null };       // input: { lut, amt, name } · match: { ms, ss, mr, sr, amt, name, url }
let FILES = [], cur = null, CH = "m", BAND = 0, CMP = false, SPLIT = 0.5, HOLD = false;
const HIST = [], clone = (o) => JSON.parse(JSON.stringify(o));
const slug = (s) => (s || "look").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "look";

// ================================================================== WebGL
const cv = $("#gl"), gl = cv.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, alpha: true });
let prog, texSrc, texLut, U = {}, MAXTEX = 4096;
function initGL() {
  if (!gl) return false;
  const vs = `#version 300 es
  out vec2 v; void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const fs = `#version 300 es
  precision highp float; precision highp sampler3D;
  uniform sampler2D s; uniform sampler3D l; uniform float n, split, vig, grain, seed; uniform vec2 res; in vec2 v; out vec4 o;
  float h(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
  void main(){
    vec4 c = texture(s, vec2(v.x, 1.0 - v.y)); vec3 r = c.rgb;
    if (v.x >= split) {
      r = texture(l, r * ((n - 1.0) / n) + 0.5 / n).rgb;
      if (vig != 0.0) { vec2 d = (v - 0.5) * 2.0; d.x *= mix(1.0, res.x / res.y, 0.5); float k = smoothstep(0.45, 1.55, length(d)); r = vig > 0.0 ? r * (1.0 - vig * k) : mix(r, vec3(1.0), -vig * k * 0.6); }
      if (grain > 0.0) { vec2 q = floor(gl_FragCoord.xy / max(1.0, res.y / 1400.0)); float g = h(q + seed) + h(q * 1.37 + seed * 2.1) - 1.0; float y = dot(r, vec3(0.2126, 0.7152, 0.0722)); r += g * grain * 0.16 * (1.0 - pow(abs(y * 2.0 - 1.0), 2.0) * 0.7); }
    }
    o = vec4(clamp(r, 0.0, 1.0), c.a);
  }`;
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog); for (const k of ["s", "l", "n", "split", "vig", "grain", "seed", "res"]) U[k] = gl.getUniformLocation(prog, k);
  gl.uniform1i(U.s, 0); gl.uniform1i(U.l, 1); gl.bindVertexArray(gl.createVertexArray());
  texSrc = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texSrc);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  texLut = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, texLut);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
  MAXTEX = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)); return true;
}
let LUTN = 0;
function uploadLut(L) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, texLut); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB16F, L.size, L.size, L.size, 0, gl.RGB, gl.FLOAT, L.data); LUTN = L.size; }
function uploadSrc(source) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texSrc); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); }
function render(w, h, { split = CMP ? SPLIT : HOLD ? 2 : -1, seed = 0 } = {}) {
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h); gl.useProgram(prog);
  gl.uniform1f(U.n, LUTN); gl.uniform1f(U.split, HOLD ? 2 : split); gl.uniform1f(U.vig, FIN.vignette / 100); gl.uniform1f(U.grain, FIN.grain / 100); gl.uniform1f(U.seed, seed); gl.uniform2f(U.res, w, h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ================================================================== baking + drawing
let bakeT = 0, drawQ = false, histT = 0;
function rebake(fast) {
  uploadLut(E.bake(P, fast ? 17 : 33, CTX)); draw();
  clearTimeout(bakeT); if (fast) bakeT = setTimeout(() => rebake(false), 160);
}
function previewSize() { if (!cur) return [2, 2]; const box = $("#view"), dpr = devicePixelRatio || 1, k = Math.min(1, (box.clientWidth * dpr) / cur.w, (Math.max(240, box.clientHeight) * dpr) / cur.h, 2400 / Math.max(cur.w, cur.h)); return [Math.max(2, Math.round(cur.w * k)), Math.max(2, Math.round(cur.h * k))]; }
function draw() { if (drawQ) return; drawQ = true; requestAnimationFrame(() => { drawQ = false; if (!cur) return; const [w, h] = previewSize(); render(w, h); layoutSplit(); clearTimeout(histT); histT = setTimeout(histogram, 120); }); }
function layoutSplit() { const s = $("#split"); s.hidden = !CMP; if (!CMP) return; const r = cv.getBoundingClientRect(), b = $("#view").getBoundingClientRect(); s.style.cssText = `left:${r.left - b.left}px;top:${r.top - b.top}px;width:${r.width}px;height:${r.height}px;--x:${SPLIT * 100}%`; }
new ResizeObserver(() => draw()).observe($("#view"));

function histogram() {
  const c = $("#histo"), dpr = devicePixelRatio || 1, W = Math.round(c.clientWidth * dpr), H = Math.round(c.clientHeight * dpr); if (!W || !cur) return; c.width = W; c.height = H;
  const w = cv.width, h = cv.height, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const bins = [new Float32Array(256), new Float32Array(256), new Float32Array(256)], step = Math.max(1, Math.floor((w * h) / 120000)) * 4;
  const x0 = CMP ? Math.floor(SPLIT * w) : 0;
  for (let i = 0; i < px.length; i += step) { if (CMP && ((i / 4) % w) < x0) continue; bins[0][px[i]]++; bins[1][px[i + 1]]++; bins[2][px[i + 2]]++; }
  const mx = Math.max(...bins.map((b) => { const s = [...b].sort((p, q) => q - p); return s[3]; })) || 1, x = c.getContext("2d"); x.clearRect(0, 0, W, H); x.globalCompositeOperation = "lighter";
  ["rgba(255,59,48,.75)", "rgba(52,199,89,.75)", "rgba(10,132,255,.8)"].forEach((col, k) => { x.fillStyle = col; x.beginPath(); x.moveTo(0, H); for (let i = 0; i < 256; i++) x.lineTo((i / 255) * W, H - Math.min(1, bins[k][i] / mx) * H * 0.95); x.lineTo(W, H); x.closePath(); x.fill(); });
  x.globalCompositeOperation = "source-over";
}

// ================================================================== controls
const SL = {
  light: [["exposure", "Exposure", -3, 3, 0.05, (v) => (v > 0 ? "+" : "") + v.toFixed(2)], ["contrast", "Contrast", -100, 100, 1], ["highlights", "Highlights", -100, 100, 1], ["shadows", "Shadows", -100, 100, 1], ["whites", "Whites", -100, 100, 1], ["blacks", "Blacks", -100, 100, 1], ["fade", "Fade", 0, 100, 1]],
  colour: [["temp", "Temperature", -100, 100, 1], ["tint", "Tint", -100, 100, 1], ["vibrance", "Vibrance", -100, 100, 1], ["saturation", "Saturation", -100, 100, 1], ["mono", "Black & white", 0, 100, 1]],
};
const fmtV = (v) => (v > 0 ? "+" : "") + Math.round(v);
function slider(host, id, label, min, max, step, get, set, fmt = fmtV, cls = "") {
  const row = document.createElement("div"); row.className = "row lutrow " + cls; row.innerHTML = `<label for="${id}">${label}</label><input type="range" id="${id}" min="${min}" max="${max}" step="${step}"><output class="v" id="${id}V"></output>`; host.append(row);
  const inp = row.querySelector("input"), out = row.querySelector("output"), def = get.def ?? 0;
  const sync = () => { const v = get(); inp.value = String(v); out.textContent = fmt(+v); row.classList.toggle("on", Math.abs(v - def) > 1e-9); };
  inp.addEventListener("input", () => { set(+inp.value); out.textContent = fmt(+inp.value); row.classList.toggle("on", Math.abs(+inp.value - def) > 1e-9); });
  inp.addEventListener("pointerdown", snap); inp.addEventListener("keydown", (e) => { if (!e.repeat && /Arrow|Page|Home|End/.test(e.key)) snap(); });
  inp.addEventListener("dblclick", () => { snap(); set(def); sync(); });
  SYNC.push(sync); return inp;
}
const SYNC = [];
const touched = () => { LOOK = LOOK && !LOOK.endsWith(" (edited)") ? LOOK + " (edited)" : LOOK; markLook(); save(); rebake(true); };
for (const [g, host] of [["light", "#gLight"], ["colour", "#gColour"]]) for (const [k, label, min, max, step, fmt] of SL[g]) slider($(host), "s-" + k, label, min, max, step, () => P[k], (v) => { P[k] = v; touched(); }, fmt);
const strGet = () => P.strength; strGet.def = 100;
slider($("#strRow").parentNode, "s-strength", "Strength", 0, 100, 1, strGet, (v) => { P.strength = v; save(); rebake(true); }, (v) => Math.round(v) + "%"); $("#strRow").remove();
slider($("#gFinish"), "f-vig", "Vignette", -100, 100, 1, () => FIN.vignette, (v) => { FIN.vignette = v; save(); draw(); });
slider($("#gFinish"), "f-grain", "Grain", 0, 100, 1, () => FIN.grain, (v) => { FIN.grain = v; save(); draw(); });
// colour mixer
$("#bands").innerHTML = E.BANDS.map(([n, h], i) => `<button data-i="${i}" aria-label="${n}" title="${n}" style="--c:oklch(70% 0.17 ${h})"></button>`).join("");
$("#bands").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; BAND = +b.dataset.i; syncAll(); });
for (const [k, label, min, max] of [["h", "Hue", -100, 100], ["s", "Saturation", -100, 100], ["l", "Luminance", -100, 100]]) slider($("#gMixer"), "m-" + k, label, min, max, 1, () => P.mixer[BAND][k], (v) => { P.mixer[BAND][k] = v; const m = P.mixer[BAND]; $$("#bands button")[BAND].classList.toggle("on", !!(m.h || m.s || m.l)); touched(); });
// match / import amounts
const mAmt = () => Math.round((CTX.match?.amt ?? 0.8) * 100); mAmt.def = 80;
slider($("#matchRow"), "c-match", "Amount", 0, 100, 1, mAmt, (v) => { if (CTX.match) CTX.match.amt = v / 100; rebake(true); }, (v) => Math.round(v) + "%"); $("#matchRow").replaceWith($("#matchRow").firstElementChild);
const iAmt = () => Math.round((CTX.input?.amt ?? 1) * 100); iAmt.def = 100;
slider($("#impRow"), "c-imp", "Amount", 0, 100, 1, iAmt, (v) => { if (CTX.input) CTX.input.amt = v / 100; rebake(true); }, (v) => Math.round(v) + "%"); $("#impRow").replaceWith($("#impRow").firstElementChild);
$("#c-match").closest(".row").id = "matchRow"; $("#c-imp").closest(".row").id = "impRow";

// ------------------------------------------------------------------ colour wheels
const WHEELS = [["lift", "Shadows"], ["gamma", "Midtones"], ["gain", "Highlights"]];
$("#wheels").innerHTML = WHEELS.map(([k, n]) => `<div class="lutwheel" data-k="${k}"><div class="lwdisc" tabindex="0" role="slider" aria-label="${n} tint" aria-valuemin="0" aria-valuemax="100"><canvas width="240" height="240" aria-hidden="true"></canvas><i class="lwpuck"></i></div><b>${n}</b></div>`).join("");
for (const w of $$("#wheels .lutwheel")) {
  // hue runs counter-clockwise from red at 3 o'clock, as the grade reads it (canvas angles run clockwise, so flip y)
  const c = w.querySelector("canvas"), x = c.getContext("2d"), g = x.createConicGradient(0, 120, 120); x.translate(0, 240); x.scale(1, -1);
  for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, `hsl(${i * 30} 100% 50%)`);
  x.fillStyle = g; x.beginPath(); x.arc(120, 120, 118, 0, 7); x.fill(); const rg = x.createRadialGradient(120, 120, 0, 120, 120, 118); rg.addColorStop(0, "rgba(128,128,128,1)"); rg.addColorStop(1, "rgba(128,128,128,0)"); x.fillStyle = rg; x.fill();
  const k = w.dataset.k, disc = w.querySelector(".lwdisc"), lumGet = () => P[k].l;
  slider(w, "w-" + k, "Level", -100, 100, 1, lumGet, (v) => { P[k].l = v; touched(); }, fmtV, "lwlum");
  const setXY = (ev) => { const r = disc.getBoundingClientRect(); let dx = ((ev.clientX - r.left) / r.width) * 2 - 1, dy = -(((ev.clientY - r.top) / r.height) * 2 - 1); const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } P[k].x = dx; P[k].y = dy; syncWheel(w); touched(); };
  disc.addEventListener("pointerdown", (e) => { snap(); disc.setPointerCapture(e.pointerId); setXY(e); disc.onpointermove = setXY; });
  disc.addEventListener("pointerup", () => (disc.onpointermove = null)); disc.addEventListener("lostpointercapture", () => (disc.onpointermove = null));
  disc.addEventListener("dblclick", () => { snap(); P[k].x = P[k].y = 0; syncWheel(w); touched(); });
  disc.addEventListener("keydown", (e) => { const d = e.shiftKey ? 0.1 : 0.02, m = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key]; if (e.key === "Home" || e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); snap(); P[k].x = P[k].y = 0; syncWheel(w); touched(); return; }
    if (!m) return; e.preventDefault(); if (!e.repeat) snap(); P[k].x += m[0]; P[k].y += m[1]; const n = Math.hypot(P[k].x, P[k].y); if (n > 1) { P[k].x /= n; P[k].y /= n; } syncWheel(w); touched(); });
}
function syncWheel(w) { const k = w.dataset.k, v = P[k], puck = w.querySelector(".lwpuck"), disc = w.querySelector(".lwdisc"), s = Math.hypot(v.x, v.y), hue = Math.round(((Math.atan2(v.y, v.x) * 180) / Math.PI + 360) % 360);
  puck.style.left = 50 + v.x * 46 + "%"; puck.style.top = 50 - v.y * 46 + "%"; disc.setAttribute("aria-valuenow", String(Math.round(s * 100))); disc.setAttribute("aria-valuetext", s ? `hue ${hue}°, strength ${Math.round(s * 100)}%` : "neutral"); w.classList.toggle("on", s > 0.001 || v.l !== 0); }

// ------------------------------------------------------------------ curves
const CV = $("#curve"), cx = CV.getContext("2d"); let drag = -1;
const CCOL = { m: "#888", r: "#ff3b30", g: "#34c759", b: "#0a84ff" };
function drawCurve() {
  const W = CV.width, H = CV.height, pad = 14, iw = W - pad * 2, ih = H - pad * 2, dark = document.documentElement.dataset.theme === "dark"; cx.clearRect(0, 0, W, H);
  cx.strokeStyle = dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.1)"; cx.lineWidth = 1; for (let i = 0; i <= 4; i++) { const t = pad + (iw * i) / 4; cx.beginPath(); cx.moveTo(t, pad); cx.lineTo(t, pad + ih); cx.moveTo(pad, pad + (ih * i) / 4); cx.lineTo(pad + iw, pad + (ih * i) / 4); cx.stroke(); }
  cx.setLineDash([6, 6]); cx.beginPath(); cx.moveTo(pad, pad + ih); cx.lineTo(pad + iw, pad); cx.stroke(); cx.setLineDash([]);
  for (const k of ["r", "g", "b", "m"]) { if (k === CH) continue; const pts = P.curves[k]; if (pts.length === 2 && !pts[0][1] && pts[1][1] === 1 && !pts[0][0] && pts[1][0] === 1) continue; const t = E.curveTable(pts, 256); cx.strokeStyle = CCOL[k] + "66"; cx.lineWidth = 2; cx.beginPath(); for (let i = 0; i < 256; i++) cx[i ? "lineTo" : "moveTo"](pad + (i / 255) * iw, pad + ih - t[i] * ih); cx.stroke(); }
  const t = E.curveTable(P.curves[CH], 256); cx.strokeStyle = CH === "m" ? (dark ? "#f5f5f7" : "#1d1d1f") : CCOL[CH]; cx.lineWidth = 3; cx.beginPath(); for (let i = 0; i < 256; i++) cx[i ? "lineTo" : "moveTo"](pad + (i / 255) * iw, pad + ih - t[i] * ih); cx.stroke();
  for (const [i, [x, y]] of P.curves[CH].entries()) { cx.beginPath(); cx.arc(pad + x * iw, pad + ih - y * ih, i === drag ? 11 : 9, 0, 7); cx.fillStyle = dark ? "#1c1c1e" : "#fff"; cx.fill(); cx.lineWidth = 3; cx.strokeStyle = cx.strokeStyle = CH === "m" ? (dark ? "#f5f5f7" : "#1d1d1f") : CCOL[CH]; cx.stroke(); }
}
const cpos = (e) => { const r = CV.getBoundingClientRect(), pad = (14 / CV.width) * r.width; return [Math.max(0, Math.min(1, (e.clientX - r.left - pad) / (r.width - pad * 2))), Math.max(0, Math.min(1, 1 - (e.clientY - r.top - pad) / (r.height - pad * 2)))]; };
CV.addEventListener("pointerdown", (e) => {
  snap(); const [x, y] = cpos(e), pts = P.curves[CH], r = CV.getBoundingClientRect(), tol = 16 / r.width;
  drag = pts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < tol * 1.6);
  if (drag < 0) { pts.push([x, y]); pts.sort((a, b) => a[0] - b[0]); drag = pts.findIndex((p) => p[0] === x && p[1] === y); touched(); }
  CV.setPointerCapture(e.pointerId); drawCurve();
});
CV.addEventListener("pointermove", (e) => {
  if (drag < 0) return; const pts = P.curves[CH], [x, y] = cpos(e), last = pts.length - 1;
  const lo = drag === 0 ? 0 : pts[drag - 1][0] + 0.01, hi = drag === last ? 1 : pts[drag + 1][0] - 0.01;
  pts[drag] = [drag === 0 || drag === last ? Math.max(lo, Math.min(hi, x)) : Math.max(lo, Math.min(hi, x)), y]; drawCurve(); touched();
});
const endDrag = () => { drag = -1; drawCurve(); }; CV.addEventListener("pointerup", endDrag); CV.addEventListener("lostpointercapture", endDrag);
CV.addEventListener("dblclick", (e) => { const [x, y] = cpos(e), pts = P.curves[CH], i = pts.findIndex(([px, py]) => Math.hypot(px - x, py - y) < 0.06); snap();
  if (i > 0 && i < pts.length - 1) pts.splice(i, 1); else if (i === 0 || i === pts.length - 1) pts[i] = [i ? 1 : 0, i ? 1 : 0]; drawCurve(); touched(); });
$$("#curveCh button").forEach((b) => b.addEventListener("click", () => { CH = b.dataset.v; syncAll(); }));
const CPRE = { lin: [[0, 0], [1, 1]], s: [[0, 0], [0.25, 0.19], [0.75, 0.82], [1, 1]], soft: [[0, 0], [0.25, 0.29], [0.75, 0.72], [1, 1]], fade: [[0, 0.1], [0.3, 0.32], [1, 0.94]], inv: [[0, 1], [1, 0]] };
$$("#curvePre button").forEach((b) => b.addEventListener("click", () => { snap(); P.curves[CH] = clone(CPRE[b.dataset.c]); drawCurve(); touched(); }));

// ------------------------------------------------------------------ looks
function looksUI() {
  const all = [...E.LOOKS.map(([n, p]) => ({ n, p, mine: false })), ...MINE.map((m) => ({ n: m.name, p: m.p, mine: true }))];
  $("#looks").innerHTML = `<button class="lutlook" data-n="" aria-pressed="false"><canvas width="132" height="88" aria-hidden="true"></canvas><span>Original</span></button>` + all.map((l, i) => `<button class="lutlook${l.mine ? " mine" : ""}" data-n="${l.n.replace(/"/g, "&quot;")}" data-i="${i}" aria-pressed="false"><canvas width="132" height="88" aria-hidden="true"></canvas><span>${l.n.replace(/</g, "&lt;")}</span>${l.mine ? `<i class="lutdel" role="button" tabindex="0" aria-label="Delete ${l.n.replace(/"/g, "&quot;")}" data-del="${MINE.findIndex((m) => m.name === l.n)}">✕</i>` : ""}</button>`).join("");
  looksUI.all = all; markLook(); thumbs();
}
function markLook() { const base = LOOK.replace(/ \(edited\)$/, ""); $$("#looks .lutlook").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.n === base && !LOOK.endsWith(" (edited)") ? true : false))); }
$("#looks").addEventListener("click", (e) => {
  const del = e.target.closest("[data-del]"); if (del) { e.stopPropagation(); const i = +del.dataset.del; const n = MINE[i]?.name; MINE.splice(i, 1); save(); looksUI(); toast(`Deleted “${n}”`); return; }
  const b = e.target.closest(".lutlook"); if (!b) return; snap();
  const st = P.strength; P = b.dataset.n === "" ? E.defaults() : E.normalise(clone(looksUI.all[+b.dataset.i].p)); P.strength = b.dataset.n === "" ? 100 : st || 100; LOOK = b.dataset.n; save(); syncAll(); rebake(false);
});
$("#looks").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-del]")) { e.preventDefault(); e.target.click(); } });
$("#saveLook").addEventListener("click", () => { const n = $("#lookName").value.trim() || `My look ${MINE.length + 1}`; const i = MINE.findIndex((m) => m.name === n); const item = { name: n, p: clone(P) };
  if (i >= 0) MINE[i] = item; else MINE.push(item); LOOK = n; $("#lookName").value = ""; save(); looksUI(); toast(`Saved “${n}” — it’s kept in this browser`); });
let thumbJob = 0;
async function thumbs() {
  const job = ++thumbJob, src = THUMB_SRC(); if (!src) return; const btns = $$("#looks .lutlook");
  for (const b of btns) {
    if (job !== thumbJob) return; const c = b.querySelector("canvas"), x = c.getContext("2d"), out = x.createImageData(c.width, c.height);
    const p = b.dataset.n === "" ? null : looksUI.all[+b.dataset.i].p, f = p ? E.compile(p) : null, d = src.data, o = out.data;
    for (let i = 0; i < d.length; i += 4) { if (f) { const v = f(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255); o[i] = v[0] * 255; o[i + 1] = v[1] * 255; o[i + 2] = v[2] * 255; } else { o[i] = d[i]; o[i + 1] = d[i + 1]; o[i + 2] = d[i + 2]; } o[i + 3] = 255; }
    x.putImageData(out, 0, 0); await new Promise((r) => setTimeout(r, 0));
  }
}
let thumbData = null;
const THUMB_SRC = () => thumbData;
function makeThumbSource(source, w, h) { const c = document.createElement("canvas"); c.width = 132; c.height = 88; const x = c.getContext("2d"), k = Math.max(132 / w, 88 / h); x.drawImage(source, (132 - w * k) / 2, (88 - h * k) * (h > w ? 0.22 : 0.5), w * k, h * k); thumbData = x.getImageData(0, 0, 132, 88); }

// ================================================================== undo
function snap() { const s = JSON.stringify({ P, LOOK }); if (HIST[HIST.length - 1] !== s) { HIST.push(s); if (HIST.length > 100) HIST.shift(); } $("#undoBtn").disabled = false; }
function undo() { if (!HIST.length) return; const cur = JSON.stringify({ P, LOOK }); let s = HIST.pop(); if (s === cur && HIST.length) s = HIST.pop(); const o = JSON.parse(s); P = E.normalise(o.P); LOOK = o.LOOK; save(); syncAll(); rebake(false); $("#undoBtn").disabled = !HIST.length; }
$("#undoBtn").addEventListener("click", undo);
$("#resetBtn").addEventListener("click", () => { snap(); P = E.defaults(); LOOK = ""; save(); syncAll(); rebake(false); toast("Back to the original"); });

function syncAll() {
  SYNC.forEach((f) => f()); $$("#wheels .lutwheel").forEach(syncWheel); markLook(); drawCurve();
  $$("#curveCh button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === CH)));
  $$("#bands button").forEach((b, i) => { b.setAttribute("aria-pressed", String(i === BAND)); const m = P.mixer[i]; b.classList.toggle("on", !!(m.h || m.s || m.l)); });
  $("#lutSize").value = String(EXP.size); $$("#lutFmt button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === EXP.fmt))); $("#imgFmt").value = EXP.img; $$("#vfmt button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === EXP.vfmt)));
  $("#matchRow").hidden = !CTX.match; $("#impRow").hidden = !CTX.input;
}

// ================================================================== media
const isVid = (f) => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);
async function addFiles(list) {
  const fs = [...list].filter((f) => /^(image|video)\//.test(f.type) || /\.(heic|heif|avif|mp4|mov|m4v|webm|mkv)$/i.test(f.name)); if (!fs.length) return toast("Choose a photo or a video");
  let first = null;
  for (const f of fs) {
    try {
      if (isVid(f)) { const it = { name: f.name, kind: "video", file: f, url: URL.createObjectURL(f), w: 0, h: 0 }; FILES.push(it); first ||= it; }
      else { const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); let b = bmp; if (Math.max(bmp.width, bmp.height) > MAXTEX) { const k = MAXTEX / Math.max(bmp.width, bmp.height); b = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: "high" }); toast(`${f.name} is larger than this device can grade — working at ${b.width} × ${b.height}`); }
        const it = { name: f.name, kind: "image", bmp: b, w: b.width, h: b.height }; FILES.push(it); first ||= it; }
    } catch (e) { console.warn(e); toast(`Couldn’t open ${f.name}`); }
  }
  if (first) await select(first);
}
async function select(it) {
  stopVideo(); cur = it; $("#empty").hidden = true; $("#work").hidden = false; $("#mname").textContent = it.name;
  if (it.kind === "image") { uploadSrc(it.bmp); makeThumbSource(it.bmp, it.w, it.h); $("#trans").hidden = true; }
  else {
    const v = $("#vid"); v.src = it.url; await new Promise((r) => { v.onloadeddata = r; v.onerror = r; }); it.w = v.videoWidth; it.h = v.videoHeight; it.dur = v.duration;
    if (!it.w) { toast("This browser can’t play that video"); return; }
    uploadSrc(v); makeThumbSource(v, it.w, it.h); $("#trans").hidden = false; v.currentTime = Math.min(1, it.dur / 3);
  }
  $("#mdims").textContent = `${it.w} × ${it.h}`; renderFiles(); exportUI(); thumbs(); rebake(false);
}
function renderFiles() {
  $("#files").innerHTML = FILES.length > 1 ? FILES.map((f, i) => `<li><button data-i="${i}" aria-pressed="${f === cur}" title="${f.name.replace(/"/g, "&quot;")}">${f.kind === "video" ? "▶ " : ""}${f.name.replace(/</g, "&lt;")}</button></li>`).join("") : "";
}
$("#files").addEventListener("click", (e) => { const b = e.target.closest("button[data-i]"); if (b) select(FILES[+b.dataset.i]); });
// video playback
const V = $("#vid"); let vloop = 0;
function frame() { if (!cur || cur.kind !== "video") return; uploadSrc(V); const [w, h] = previewSize(); render(w, h, { seed: V.currentTime * 97.1 }); layoutSplit(); $("#scrub").value = String((V.currentTime / (cur.dur || 1)) * 1000); $("#tcode").textContent = tc(V.currentTime); if (!V.paused) vloop = requestAnimationFrame(frame); }
const tc = (t) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
V.addEventListener("seeked", () => { if (V.paused) { uploadSrc(V); draw(); $("#tcode").textContent = tc(V.currentTime); } });
V.addEventListener("play", () => { $("#playBtn").textContent = "❚❚"; $("#playBtn").setAttribute("aria-label", "Pause"); cancelAnimationFrame(vloop); frame(); });
V.addEventListener("pause", () => { $("#playBtn").textContent = "▶"; $("#playBtn").setAttribute("aria-label", "Play"); histogram(); });
$("#playBtn").addEventListener("click", () => (V.paused ? V.play() : V.pause()));
$("#scrub").addEventListener("input", (e) => { if (cur?.dur) V.currentTime = (+e.target.value / 1000) * cur.dur; });
function stopVideo() { if (!V.paused) V.pause(); cancelAnimationFrame(vloop); }

// ================================================================== compare
function setCmp(on) { CMP = on; $("#cmpBtn").setAttribute("aria-pressed", String(on)); draw(); }
$("#cmpBtn").addEventListener("click", () => setCmp(!CMP));
$("#view").addEventListener("pointerdown", (e) => { if (!CMP || e.target.closest("button")) return; const r = cv.getBoundingClientRect(); const mv = (ev) => { SPLIT = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); draw(); }; mv(e); $("#view").setPointerCapture(e.pointerId); $("#view").onpointermove = mv; });
$("#view").addEventListener("pointerup", () => ($("#view").onpointermove = null));

// ================================================================== match + import
$("#refBtn").addEventListener("click", () => $("#refIn").click());
$("#refIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) await setReference(f); });
async function setReference(f) {
  if (!cur) return toast("Open a photo or video first");
  try {
    const b = await createImageBitmap(f), stats = (src, w, h) => { const c = document.createElement("canvas"), k = Math.min(1, 200 / Math.max(w, h)); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext("2d"); x.drawImage(src, 0, 0, c.width, c.height); return E.labStats(x.getImageData(0, 0, c.width, c.height).data); };
    const r = stats(b, b.width, b.height), srcImg = cur.kind === "image" ? cur.bmp : V, s = stats(srcImg, cur.w, cur.h); if (!r || !s) throw new Error("empty");
    if (CTX.match?.url) URL.revokeObjectURL(CTX.match.url);
    // the source stats see the image after any imported LUT
    if (CTX.input) { const f2 = E.compile({}, { input: CTX.input }), c = document.createElement("canvas"), k = Math.min(1, 200 / Math.max(cur.w, cur.h)); c.width = Math.round(cur.w * k); c.height = Math.round(cur.h * k); const x = c.getContext("2d"); x.drawImage(srcImg, 0, 0, c.width, c.height); const id = x.getImageData(0, 0, c.width, c.height); for (let i = 0; i < id.data.length; i += 4) { const v = f2(id.data[i] / 255, id.data[i + 1] / 255, id.data[i + 2] / 255); id.data[i] = v[0] * 255; id.data[i + 1] = v[1] * 255; id.data[i + 2] = v[2] * 255; } Object.assign(s, E.labStats(id.data)); }
    CTX.match = { ms: s.m, ss: s.s, mr: r.m, sr: r.s, amt: CTX.match?.amt ?? 0.8, name: f.name, url: URL.createObjectURL(f) };
    $("#refImg").src = CTX.match.url; $("#refName").textContent = f.name; $("#refChip").hidden = false; syncAll(); rebake(false); toast("Matched to " + f.name);
  } catch (e) { console.warn(e); toast("Couldn’t read that image"); }
}
$("#refX").addEventListener("click", () => { if (CTX.match?.url) URL.revokeObjectURL(CTX.match.url); CTX.match = null; $("#refChip").hidden = true; syncAll(); rebake(false); });
$("#impBtn").addEventListener("click", () => $("#lutIn").click());
$("#lutIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) await importLut(f); });
async function importLut(f) {
  try {
    let L;
    if (/\.png$/i.test(f.name) || f.type === "image/png") { const b = await createImageBitmap(f, { colorSpaceConversion: "none", premultiplyAlpha: "none" }), c = document.createElement("canvas"); c.width = b.width; c.height = b.height; const x = c.getContext("2d", { colorSpace: "srgb" }); x.drawImage(b, 0, 0); L = E.parseHald(x.getImageData(0, 0, b.width, b.height)); }
    else L = E.parseCube(await f.text());
    CTX.input = { lut: L, amt: 1, name: f.name }; $("#impName").textContent = `${f.name} · ${L.kind === "1d" ? "1D" : L.size + "³"}`; $("#impChip").hidden = false; syncAll(); rebake(false); toast(`Applied ${f.name}`);
  } catch (e) { console.warn(e); toast(`${f.name} isn’t a LUT this can read: ${e.message}`); }
}
$("#impX").addEventListener("click", () => { CTX.input = null; $("#impChip").hidden = true; syncAll(); rebake(false); });

// ================================================================== export
const lookName = () => (LOOK || "custom-look").replace(/ \(edited\)$/, "-edited");
async function downloadLut() {
  if (EXP.fmt === "hald") { const h = E.haldPixels(E.compile(P, CTX), 8), c = document.createElement("canvas"); c.width = h.width; c.height = h.height; c.getContext("2d").putImageData(new ImageData(h.data, h.width, h.height), 0, 0);
    download(await X.canvasBlob(c, "image/png"), `${slug(lookName())}-hald8.png`); toast("Hald CLUT saved (level 8, 64³)"); return; }
  const L = E.bake(P, EXP.size, CTX); download(new Blob([E.writeCube(L, lookName())], { type: "text/plain" }), `${slug(lookName())}-${EXP.size}.cube`); toast(`${EXP.size}³ .cube saved — load it as a LUT in your editor`);
}
$("#lutBtn").addEventListener("click", downloadLut); $("#lutBtn2").addEventListener("click", downloadLut);
$("#lutSize").addEventListener("change", (e) => { EXP.size = +e.target.value; save(); });
$$("#lutFmt button").forEach((b) => b.addEventListener("click", () => { EXP.fmt = b.dataset.v; save(); syncAll(); }));
$("#imgFmt").addEventListener("change", (e) => { EXP.img = e.target.value; save(); });
$$("#vfmt button").forEach((b) => b.addEventListener("click", () => { EXP.vfmt = b.dataset.v; save(); syncAll(); }));
const MIME = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const outName = (n, ext) => n.replace(/\.[^.]+$/, "") + "-" + slug(lookName()) + "." + ext;
async function fullRes(it) {      // render one image at full size and return a Blob
  uploadLut(E.bake(P, 33, CTX)); uploadSrc(it.bmp); render(it.w, it.h, { split: -1, seed: 7 }); const blob = await X.canvasBlob(cv, MIME[EXP.img], 0.93);
  if (it !== cur) uploadSrc(cur.kind === "image" ? cur.bmp : V); draw(); return blob;
}
$("#imgBtn").addEventListener("click", async () => { if (!cur) return; if (cur.kind === "video") { const [w, h] = [cur.w, cur.h]; uploadSrc(V); render(w, h, { split: -1, seed: 7 }); const b = await X.canvasBlob(cv, MIME[EXP.img], 0.93); draw(); download(b, outName(cur.name, EXP.img).replace(/(\.\w+)$/, `-frame$1`)); return; }
  download(await fullRes(cur), outName(cur.name, EXP.img)); });
$("#zipBtn").addEventListener("click", async () => { const imgs = FILES.filter((f) => f.kind === "image"); const items = []; for (const it of imgs) items.push({ name: outName(it.name, EXP.img), data: await fullRes(it) }); download(await X.makeZip(items), `${slug(lookName())}-photos.zip`); toast(`${items.length} photos graded`); });
let job = null;
async function exportVideo() {
  if (!cur || cur.kind !== "video" || job) return; stopVideo(); const ctl = new AbortController(); job = ctl; xprog(true, "Preparing…", 0);
  try {
    const M = await X.mediabunny(), input = new M.Input({ source: new M.BlobSource(cur.file), formats: M.ALL_FORMATS }), vt = await input.getPrimaryVideoTrack(), W = vt.displayWidth, H = vt.displayHeight;
    let codec = EXP.vfmt === "webm" ? "vp9" : "avc"; if (codec === "vp9" && !(await M.canEncodeVideo("vp9", { width: W, height: H }))) codec = "vp8";
    if (codec === "avc" && !(await M.canEncodeVideo("avc", { width: W, height: H }))) throw new Error("This browser can’t encode MP4 at this size — choose WebM");
    const tmp = document.createElement("canvas"); tmp.width = W; tmp.height = H; const tx = tmp.getContext("2d");
    uploadLut(E.bake(P, 33, CTX));
    const output = new M.Output({ format: EXP.vfmt === "webm" ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
    const conv = await M.Conversion.init({ input, output, video: { codec, bitrate: M.QUALITY_HIGH, forceTranscode: true, process: (s) => { tx.drawImage ? s.draw(tx, 0, 0, W, H) : 0; uploadSrc(tmp); render(W, H, { split: -1, seed: s.timestamp * 97.1 }); return cv; } }, audio: EXP.vfmt === "webm" ? { codec: "opus" } : {} });
    if (!conv.isValid) throw new Error("Can’t convert this file: " + conv.discardedTracks.map((t) => `${t.track.type} ${t.reason.replace(/_/g, " ")}`).join(", "));
    conv.onProgress = (p) => xprog(true, `Grading video · ${Math.round(p * 100)}%`, p); ctl.signal.addEventListener("abort", () => conv.cancel());
    await conv.execute();
    download(new Blob([output.target.buffer], { type: output.format.mimeType }), outName(cur.name, EXP.vfmt)); toast("Graded video saved");
  } catch (e) { if (!ctl.signal.aborted) { console.warn(e); toast(e.message || "Export failed"); } }
  job = null; xprog(false); uploadSrc(V); draw();
}
$("#vidBtn").addEventListener("click", exportVideo); $("#xstop").addEventListener("click", () => job?.abort());
function xprog(on, t, p) { $("#xprog").hidden = !on; if (on) { $("#xprogT").textContent = t; $("#xprogBar").value = p || 0; } $("#vidBtn").disabled = on; }
function exportUI() { const v = cur?.kind === "video", imgs = FILES.filter((f) => f.kind === "image").length; $("#vfmt").hidden = $("#vidBtn").hidden = !v; $("#imgBtn").textContent = v ? "Download this frame" : "Download photo"; $("#zipBtn").hidden = imgs < 2; }

// ================================================================== input + keys
const pick = () => $("#fileIn").click();
$("#drop").addEventListener("click", pick); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
$("#openBtn").addEventListener("click", pick); $("#fileIn").addEventListener("change", (e) => { const f = e.target.files; if (f.length) addFiles(f); e.target.value = ""; });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", (e) => { const fs = [...(e.dataTransfer?.files || [])]; document.body.classList.remove("svg-over"); if (!fs.length) return; e.preventDefault();
  const lut = fs.find((f) => /\.cube$/i.test(f.name)); if (lut) { importLut(lut); return; } addFiles(fs); });
addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) addFiles(f); });
$("#sample").addEventListener("click", async () => { const b = await (await fetch("/portrait.webp")).blob(); addFiles([new File([b], "portrait.webp", { type: "image/webp" })]); });
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.target.closest?.("input[type=text],textarea")) { e.preventDefault(); undo(); return; }
  if (e.target.closest?.("input,select,textarea,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey || $(".sheet-ovl") || !cur) return;
  if (e.key === "\\" && !e.repeat) { HOLD = true; draw(); }
  else if (e.key === "c" || e.key === "C") setCmp(!CMP);
  else if (e.key === " " && cur.kind === "video") { e.preventDefault(); V.paused ? V.play() : V.pause(); }
});
addEventListener("keyup", (e) => { if (e.key === "\\") { HOLD = false; draw(); } });
shortcut("C", "Before / after split"); shortcut("Hold \\", "Show the original"); shortcut("⌘Z", "Undo"); shortcut("Space", "Play / pause a video");
command({ t: "LUT Studio: download the LUT", i: "◑", k: "lut cube download export look grade", run: downloadLut });
command({ t: "LUT Studio: reset the grade", i: "◑", k: "lut reset original", run: () => $("#resetBtn").click() });

// ================================================================== start
if (!initGL()) { $("#empty").innerHTML = `<div class="drop big"><b>This browser can’t run WebGL 2</b><span>LUT Studio needs WebGL 2 to preview grades. Try a current Chrome, Edge, Firefox or Safari.</span></div>`; }
else { uploadLut(E.bake(P, 33, CTX)); looksUI(); syncAll(); }
