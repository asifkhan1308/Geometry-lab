// Gradient & Grain Studio — eternldraft. Mesh, aurora, linear, radial and conic gradients blended in OKLab,
// domain-warped with noise, finished with film grain and vignette; seamless loops. Rendered with WebGL2 on this device.
// Exports PNG / JPG / WebP up to 8K, looping WebM / MP4 / GIF, CSS (layered gradients + SVG grain) and a share link.
import * as X from "/assets/kit/export.js";
import { get as sget } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-gradient-v1", TAU = Math.PI * 2, MAXP = 8;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const PRESETS = {
  Lagoon: { mode: "mesh", pts: [["#0a84ff", 0.15, 0.2], ["#5ac8fa", 0.85, 0.15], ["#30d158", 0.75, 0.85], ["#5e5ce6", 0.2, 0.8]], warp: 0.35, grain: 0.12 },
  Peach: { mode: "mesh", pts: [["#ff9f0a", 0.1, 0.1], ["#ff375f", 0.9, 0.3], ["#ffd6a5", 0.3, 0.9], ["#ffb3c6", 0.8, 0.85]], warp: 0.3, grain: 0.1 },
  Aurora: { mode: "aurora", pts: [["#04101f", 0, 0], ["#0b3d2e", 0, 0], ["#30d158", 0, 0], ["#64d2ff", 0, 0], ["#bf5af2", 0, 0]], warp: 0.55, grain: 0.14 },
  Ink: { mode: "mesh", pts: [["#0b0b0f", 0.2, 0.2], ["#1c1c3c", 0.8, 0.3], ["#3a0ca3", 0.6, 0.9], ["#0b0b0f", 0.1, 0.85]], warp: 0.4, grain: 0.18 },
  Candy: { mode: "mesh", pts: [["#ff6ec7", 0.1, 0.3], ["#7afcff", 0.9, 0.2], ["#feff9c", 0.5, 0.9], ["#b28dff", 0.85, 0.8], ["#ffffff", 0.4, 0.45]], warp: 0.25, grain: 0.06 },
  Dune: { mode: "linear", pts: [["#3d2c2e", 0, 0], ["#a4635b", 0, 0], ["#e9b384", 0, 0], ["#f8e1c0", 0, 0]], warp: 0.45, grain: 0.22, angle: 80 },
  Sunset: { mode: "radial", pts: [["#ffd60a", 0.5, 0.95], ["#ff9f0a", 0, 0], ["#ff375f", 0, 0], ["#5e2a84", 0, 0], ["#140a2e", 0, 0]], warp: 0.2, grain: 0.1 },
  Prism: { mode: "conic", pts: [["#ff375f", 0.5, 0.5], ["#ffd60a", 0, 0], ["#30d158", 0, 0], ["#0a84ff", 0, 0], ["#bf5af2", 0, 0], ["#ff375f", 0, 0]], warp: 0.15, grain: 0.05 },
  Mono: { mode: "mesh", pts: [["#f5f5f7", 0.2, 0.2], ["#d2d2d7", 0.8, 0.4], ["#ffffff", 0.4, 0.85], ["#bdbdc4", 0.9, 0.9]], warp: 0.3, grain: 0.1 },
  Forest: { mode: "aurora", pts: [["#0f1f13", 0, 0], ["#1e4d2b", 0, 0], ["#7fb069", 0, 0], ["#e6e8b6", 0, 0]], warp: 0.5, grain: 0.2 },
  Ocean: { mode: "linear", pts: [["#001d3d", 0, 0], ["#003566", 0, 0], ["#0a84ff", 0, 0], ["#a2d2ff", 0, 0]], warp: 0.6, grain: 0.1, angle: 15 },
  Lava: { mode: "mesh", pts: [["#1a0000", 0.1, 0.9], ["#ff3b30", 0.4, 0.5], ["#ff9f0a", 0.75, 0.25], ["#3a0000", 0.9, 0.85], ["#ffd60a", 0.6, 0.15]], warp: 0.7, grain: 0.15 },
};
const DEF = { mode: "mesh", pts: PRESETS.Lagoon.pts.map((p) => [...p]), warp: 0.35, scale: 1.6, soft: 0.55, grain: 0.12, grainSize: 1.2, grainAnim: true, vig: 0, angle: 90, sat: 1, bright: 0, motion: 0.4, dur: 8, size: "1920x1080" };
let S = structuredClone(DEF);
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const fromHash = () => { try { const h = location.hash.slice(1); if (h.startsWith("g=")) S = { ...S, ...JSON.parse(decodeURIComponent(escape(atob(h.slice(2))))) }; } catch {} };
fromHash();
let saveT = 0; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 150); };
const size = () => S.size.split("x").map(Number);

// ================================================================== WebGL2
const cv = $("#cv"), frame = $("#mframe");
const gl = cv.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false });
if (!gl) { $("#glErr").hidden = false; throw new Error("WebGL 2 is not available"); }
const VS = `#version 300 es
in vec2 p; out vec2 vUv; void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform vec2 uRes; uniform float uA, uMotion, uWarp, uScale, uSoft, uGrain, uGrainSize, uSeed, uVig, uAngle, uSat, uBright;
uniform int uN, uMode; uniform vec3 uCol[${MAXP}]; uniform vec2 uPos[${MAXP}];
// --- colour: sRGB <-> OKLab
vec3 toLin(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toSrgb(vec3 c){ c = max(c, 0.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
vec3 toLab(vec3 c){ c = toLin(c);
  vec3 l = vec3(.4122214708 * c.r + .5363325363 * c.g + .0514459929 * c.b, .2119034982 * c.r + .6806995451 * c.g + .1073969566 * c.b, .0883024619 * c.r + .2817188376 * c.g + .6299787005 * c.b);
  l = pow(max(l, 0.), vec3(1. / 3.));
  return vec3(.2104542553 * l.x + .7936177850 * l.y - .0040720468 * l.z, 1.9779984951 * l.x - 2.4285922050 * l.y + .4505937099 * l.z, .0259040371 * l.x + .7827717662 * l.y - .8086757660 * l.z); }
vec3 fromLab(vec3 L){ vec3 l = vec3(L.x + .3963377774 * L.y + .2158037573 * L.z, L.x - .1055613458 * L.y - .0638541728 * L.z, L.x - .0894841775 * L.y - 1.2914855480 * L.z); l = l * l * l;
  return toSrgb(vec3(4.0767416621 * l.x - 3.3077115913 * l.y + .2309699292 * l.z, -1.2684380046 * l.x + 2.6097574011 * l.y - .3413193965 * l.z, -.0041960863 * l.x - .7034186147 * l.y + 1.7076147010 * l.z)); }
// --- noise
vec3 hash3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return -1. + 2. * fract((p.xxy + p.yxx) * p.zyx); }
float noise(vec3 p){ vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(dot(hash3(i), f), dot(hash3(i + vec3(1,0,0)), f - vec3(1,0,0)), u.x), mix(dot(hash3(i + vec3(0,1,0)), f - vec3(0,1,0)), dot(hash3(i + vec3(1,1,0)), f - vec3(1,1,0)), u.x), u.y),
             mix(mix(dot(hash3(i + vec3(0,0,1)), f - vec3(0,0,1)), dot(hash3(i + vec3(1,0,1)), f - vec3(1,0,1)), u.x), mix(dot(hash3(i + vec3(0,1,1)), f - vec3(0,1,1)), dot(hash3(i + vec3(1,1,1)), f - vec3(1,1,1)), u.x), u.y), u.z); }
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
vec3 ramp(float t){ // even stops in OKLab
  t = clamp(t, 0., 1.) * float(uN - 1); int i = int(min(floor(t), float(uN - 2))); float f = t - float(i);
  vec3 a = uCol[0], b = uCol[1]; for (int k = 0; k < ${MAXP - 1}; k++){ if (k == i){ a = uCol[k]; b = uCol[k + 1]; } }
  f = smoothstep(0., 1., mix(f, smoothstep(0., 1., f), 1. - uSoft)); return mix(a, b, f); }
void main(){
  float asp = uRes.x / uRes.y; vec2 uv = vUv; uv.y = 1. - uv.y; vec2 p = vec2(uv.x * asp, uv.y);
  // loop-safe motion: noise space travels round a circle
  vec2 loop = vec2(cos(uA), sin(uA)) * uMotion * .6;
  vec3 q = vec3(p * uScale, 0.) + vec3(loop, 3.7);
  vec2 w = vec2(fbm(q), fbm(q + vec3(5.2, 1.3, 2.1)));
  vec2 pw = p + uWarp * .45 * w;
  vec3 lab;
  if (uMode == 0){ // mesh: inverse-distance weights
    float pw2 = mix(7., 1.6, uSoft); vec3 acc = vec3(0.); float ws = 0.;
    for (int k = 0; k < ${MAXP}; k++){ if (k >= uN) break; vec2 c = vec2(uPos[k].x * asp, uPos[k].y);
      float d = length(pw - c) + 1e-3; float wk = 1. / pow(d, pw2); acc += uCol[k] * wk; ws += wk; }
    lab = acc / ws;
  } else if (uMode == 1){ // aurora: curtains of colour
    float t = uv.y + .18 * sin(pw.x * 3.1 + w.y * 4. + uA) + uWarp * .35 * w.x; lab = ramp(t);
    float glow = smoothstep(.0, .9, .5 + .5 * sin(pw.x * 7. + w.x * 6. + uA)) * (1. - uv.y);
    lab.x += glow * .07 * uWarp;
  } else if (uMode == 2){ vec2 dir = vec2(cos(radians(uAngle)), sin(radians(uAngle))); vec2 c = vec2(.5 * asp, .5);
    float t = dot(pw - c, dir) / (abs(dir.x) * asp + abs(dir.y)) + .5; lab = ramp(t);
  } else if (uMode == 3){ vec2 c = vec2(uPos[0].x * asp, uPos[0].y); float t = length(pw - c) / max(asp, 1.) * 1.1; lab = ramp(t);
  } else { vec2 c = vec2(uPos[0].x * asp, uPos[0].y); vec2 d = pw - c; float t = fract((atan(d.y, d.x) + radians(uAngle)) / 6.2831853 + 1.); lab = ramp(t); }
  lab.yz *= uSat; lab.x += uBright * .25;
  vec3 col = fromLab(lab);
  float v = length(uv - .5) * 1.414; col *= 1. - uVig * smoothstep(.35, 1.1, v);
  // film grain: cell size scales with the image so preview and export match
  vec2 gp = floor(gl_FragCoord.xy / max(1., uGrainSize * uRes.y / 1080.));
  float g = fract(sin(dot(gp + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - .5;
  col += g * uGrain * .5;
  o = vec4(clamp(col, 0., 1.), 1.);
}`;
function sh(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
gl.useProgram(prog);
const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
const U = {}; for (const n of ["uRes", "uA", "uMotion", "uWarp", "uScale", "uSoft", "uGrain", "uGrainSize", "uSeed", "uVig", "uAngle", "uSat", "uBright", "uN", "uMode", "uCol", "uPos"]) U[n] = gl.getUniformLocation(prog, n);

const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab([r, g, b]) {
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const MODES = { mesh: 0, aurora: 1, linear: 2, radial: 3, conic: 4 };
/** point positions at phase a (radians) — each point drifts on its own small loop */
function posAt(i, a) { const [, x, y] = S.pts[i], ph = i * 2.399, r = S.mode === "mesh" ? S.motion * 0.09 : S.motion * 0.03; return [x + Math.cos(a + ph) * r, y + Math.sin(a * (i % 2 ? 1 : -1) + ph) * r]; }
function render(W, H, t, seed) {
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  gl.viewport(0, 0, W, H);
  const a = (t / S.dur) * TAU, n = Math.min(MAXP, S.pts.length), cols = new Float32Array(MAXP * 3), pos = new Float32Array(MAXP * 2);
  for (let i = 0; i < n; i++) { cols.set(oklab(hex2rgb(S.pts[i][0])), i * 3); pos.set(posAt(i, a), i * 2); }
  gl.uniform2f(U.uRes, W, H); gl.uniform1f(U.uA, a); gl.uniform1f(U.uMotion, S.motion); gl.uniform1f(U.uWarp, S.warp); gl.uniform1f(U.uScale, S.scale); gl.uniform1f(U.uSoft, S.soft);
  gl.uniform1f(U.uGrain, S.grain); gl.uniform1f(U.uGrainSize, S.grainSize); gl.uniform1f(U.uSeed, seed); gl.uniform1f(U.uVig, S.vig); gl.uniform1f(U.uAngle, S.angle);
  gl.uniform1f(U.uSat, S.sat); gl.uniform1f(U.uBright, S.bright); gl.uniform1i(U.uN, n); gl.uniform1i(U.uMode, MODES[S.mode] ?? 0); gl.uniform3fv(U.uCol, cols); gl.uniform2fv(U.uPos, pos);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

// ================================================================== preview loop
let t = 0, playing = S.motion > 0, last = performance.now(), dirty = true, busy = false, frameNo = 0;
function previewSize() { const [W, H] = size(), k = Math.min(1, 1400 / Math.max(W, H)); return [Math.round(W * k), Math.round(H * k)]; }
function fitFrame() {
  const [W, H] = size(), st = $("#mstage").getBoundingClientRect(), maxW = st.width, maxH = Math.max(260, Math.min(st.height || 520, innerHeight - 250)), k = Math.min(maxW / W, maxH / H);
  frame.style.width = Math.round(W * k) + "px"; frame.style.height = Math.round(H * k) + "px"; dirty = true; placeHandles();
}
new ResizeObserver(fitFrame).observe($("#mstage"));
function loop(now) {
  const dt = (now - last) / 1000; last = now;
  if (!busy) {
    if (playing && S.motion > 0) { t = (t + dt) % S.dur; dirty = true; frameNo++; }
    if (dirty) { const [W, H] = previewSize(); render(W, H, t, S.grainAnim && playing ? frameNo % 97 : 0); dirty = false; placeHandles(); $("#scrub").value = String(Math.round((t / S.dur) * 1000)); $("#tcode").textContent = `${t.toFixed(2)} / ${S.dur.toFixed(1)}s`; }
  }
  requestAnimationFrame(loop);
}
function setPlaying(v) { playing = v && S.motion > 0; $("#play").setAttribute("aria-label", playing ? "Pause" : "Play"); $("#playIco").setAttribute("d", playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"); dirty = true; }
$("#play").addEventListener("click", () => setPlaying(!playing));
$("#scrub").addEventListener("input", (e) => { setPlaying(false); t = (+e.target.value / 1000) * S.dur; dirty = true; });

// ================================================================== draggable colour points
const usesPos = () => S.mode === "mesh" || S.mode === "radial" || S.mode === "conic";
function placeHandles() {
  const box = $("#handles"), n = usesPos() ? (S.mode === "mesh" ? S.pts.length : 1) : 0;
  if (box.children.length !== n) box.innerHTML = Array.from({ length: n }, (_, i) => `<button class="hdl" data-i="${i}" aria-label="Move colour ${i + 1}"></button>`).join("");
  const a = (t / S.dur) * TAU;
  [...box.children].forEach((h, i) => { const [x, y] = posAt(i, a); h.style.left = x * 100 + "%"; h.style.top = y * 100 + "%"; h.style.background = S.pts[i][0]; });
  box.hidden = !$("#showHandles").checked;
}
{
  let drag = null;
  $("#handles").addEventListener("pointerdown", (e) => { const h = e.target.closest(".hdl"); if (!h) return; e.preventDefault(); drag = +h.dataset.i; h.setPointerCapture(e.pointerId); setPlaying(false); });
  $("#handles").addEventListener("pointermove", (e) => { if (drag == null) return; const r = frame.getBoundingClientRect(); S.pts[drag][1] = clamp((e.clientX - r.left) / r.width, -0.2, 1.2); S.pts[drag][2] = clamp((e.clientY - r.top) / r.height, -0.2, 1.2); t = 0; dirty = true; });
  const end = () => { if (drag != null) { drag = null; save(); syncCSS(); } };
  $("#handles").addEventListener("pointerup", end); $("#handles").addEventListener("pointercancel", end);
}

// ================================================================== colour list
function renderPts() {
  $("#ptList").innerHTML = S.pts.map((p, i) => `<div class="pt"><input type="color" value="${p[0]}" data-c="${i}" aria-label="Colour ${i + 1}"><code>${p[0]}</code><button class="icon-btn sm" data-up="${i}" aria-label="Move colour ${i + 1} up" ${i ? "" : "disabled"}>↑</button><button class="icon-btn sm" data-rm="${i}" aria-label="Remove colour ${i + 1}" ${S.pts.length > 2 ? "" : "disabled"}>×</button></div>`).join("");
  $("#addPt").disabled = S.pts.length >= MAXP;
}
$("#ptList").addEventListener("input", (e) => { const i = e.target.dataset.c; if (i == null) return; S.pts[+i][0] = e.target.value; e.target.nextElementSibling.textContent = e.target.value; dirty = true; save(); syncCSS(); });
$("#ptList").addEventListener("click", (e) => {
  const up = e.target.closest("[data-up]"), rm = e.target.closest("[data-rm]");
  if (up) { const i = +up.dataset.up; [S.pts[i - 1], S.pts[i]] = [S.pts[i], S.pts[i - 1]]; }
  else if (rm) S.pts.splice(+rm.dataset.rm, 1); else return;
  save(); renderPts(); dirty = true; syncCSS();
});
$("#addPt").addEventListener("click", () => { if (S.pts.length >= MAXP) return; const h = Math.random() * 360; S.pts.push([hsl(h, 0.75, 0.6), Math.random(), Math.random()]); save(); renderPts(); dirty = true; syncCSS(); });
function hsl(h, s, l) { const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }; return `#${f(0)}${f(8)}${f(4)}`; }
function randomize() {
  const base = Math.random() * 360, scheme = [[0, 30, 60, 200], [0, 150, 180, 330], [0, 20, 40, 60, 80], [0, 120, 240], [0, 180, 200, 20]][Math.floor(Math.random() * 5)], dark = Math.random() < 0.3;
  S.pts = scheme.map((d, i) => [hsl((base + d + Math.random() * 14) % 360, 0.55 + Math.random() * 0.4, dark && i % 2 === 0 ? 0.12 + Math.random() * 0.12 : 0.45 + Math.random() * 0.35), 0.1 + Math.random() * 0.8, 0.1 + Math.random() * 0.8]);
  S.warp = +(0.15 + Math.random() * 0.6).toFixed(2); S.mode = Math.random() < 0.65 ? "mesh" : ["aurora", "linear", "radial"][Math.floor(Math.random() * 3)]; S.angle = Math.round(Math.random() * 180);
  if (S.mode === "radial") { S.pts[0][1] = 0.5; S.pts[0][2] = 0.5 + Math.random() * 0.5; }
  save(); sync(); renderPts();
}
$("#randomize").addEventListener("click", randomize); $("#tbRandom").addEventListener("click", randomize);
$("#presets").innerHTML = Object.entries(PRESETS).map(([n, p]) => `<button class="pre" data-pre="${n}" style="background:linear-gradient(135deg,${p.pts.map((x) => x[0]).join(",")})"><span>${n}</span></button>`).join("");
$$("#presets [data-pre]").forEach((b) => b.addEventListener("click", () => { const p = PRESETS[b.dataset.pre]; S.mode = p.mode; S.pts = p.pts.map((x) => [...x]); S.warp = p.warp; S.grain = p.grain; if (p.angle != null) S.angle = p.angle; save(); sync(); renderPts(); }));

// ================================================================== controls
const NUM = ["warp", "scale", "soft", "grain", "grainSize", "vig", "angle", "sat", "bright", "motion", "dur"];
for (const k of NUM) $("#" + k).addEventListener("input", (e) => { S[k] = +e.target.value; if (k === "dur") t = Math.min(t, S.dur - 0.01); if (k === "motion") setPlaying(S.motion > 0); save(); sync(); });
$("#size").addEventListener("input", (e) => { S.size = e.target.value; save(); sync(); fitFrame(); });
$("#grainAnim").addEventListener("change", (e) => { S.grainAnim = e.target.checked; save(); });
$("#showHandles").addEventListener("change", () => placeHandles());
$$("#modes button").forEach((b) => b.addEventListener("click", () => { S.mode = b.dataset.mode; if ((S.mode === "radial" || S.mode === "conic") && S.pts[0][1] === 0 && S.pts[0][2] === 0) { S.pts[0][1] = 0.5; S.pts[0][2] = 0.5; } save(); sync(); }));
const FMT = { warp: (v) => Math.round(v * 100) + "%", scale: (v) => v.toFixed(1), soft: (v) => Math.round(v * 100) + "%", grain: (v) => Math.round(v * 100) + "%", grainSize: (v) => v.toFixed(1) + " px", vig: (v) => Math.round(v * 100) + "%", angle: (v) => v + "°", sat: (v) => Math.round(v * 100) + "%", bright: (v) => (v > 0 ? "+" : "") + Math.round(v * 100), motion: (v) => (v ? Math.round(v * 100) + "%" : "Still"), dur: (v) => v.toFixed(1) + "s" };
function sync() {
  for (const k of NUM) { const el = $("#" + k); if (document.activeElement !== el) el.value = String(S[k]); $("#" + k + "V").textContent = FMT[k](S[k]); }
  $("#size").value = S.size; $("#grainAnim").checked = S.grainAnim;
  $$("#modes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === S.mode)));
  $("#angleRow").hidden = !(S.mode === "linear" || S.mode === "conic"); $("#durRow").hidden = S.motion === 0;
  $("#modeHelp").textContent = { mesh: "Drag the dots on the preview to move each colour.", aurora: "Colours run top to bottom in list order, as moving curtains.", linear: "Colours run along the angle in list order.", radial: "Drag the dot to move the centre; colours run outwards.", conic: "Drag the dot to move the centre; colours sweep around it." }[S.mode];
  const [W, H] = size(); $("#exSize").textContent = `${W} × ${H}`; $("#ex2x").textContent = W * 2 > 8192 || H * 2 > 8192 ? "2× (too big)" : `2× · ${W * 2} × ${H * 2}`; $('[data-ex="png2"]').disabled = W * 2 > 8192 || H * 2 > 8192;
  dirty = true; syncCSS();
}

// ================================================================== CSS export (layered gradients + SVG grain)
function grainURI() {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${(0.9 / S.grainSize).toFixed(2)}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 ${Math.min(1, S.grain * 2.2).toFixed(2)} 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/"/g, "'").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;
}
function cssCode() {
  const c = S.pts.map((p) => p[0]), layers = [];
  if (S.mode === "mesh") { for (const [col, x, y] of S.pts.slice(1)) layers.push(`radial-gradient(at ${Math.round(x * 100)}% ${Math.round(y * 100)}%, ${col} 0px, transparent ${Math.round(45 + S.soft * 25)}%)`); }
  else if (S.mode === "radial") layers.push(`radial-gradient(circle at ${Math.round(S.pts[0][1] * 100)}% ${Math.round(S.pts[0][2] * 100)}%, ${c.join(", ")})`);
  else if (S.mode === "conic") layers.push(`conic-gradient(from ${S.angle}deg at ${Math.round(S.pts[0][1] * 100)}% ${Math.round(S.pts[0][2] * 100)}% in oklab, ${c.join(", ")})`);
  else layers.push(`linear-gradient(${S.mode === "aurora" ? 180 : S.angle + 90}deg in oklab, ${c.join(", ")})`);
  if (S.grain > 0.01) layers.unshift(grainURI());
  return `.gradient {\n  background-color: ${S.mode === "mesh" ? c[0] : c[c.length - 1]};\n  background-image:\n    ${layers.join(",\n    ")};\n${S.grain > 0.01 ? "  background-blend-mode: overlay, normal;\n" : ""}}`;
}
function syncCSS() { $("#cssOut").textContent = cssCode(); $("#cssPrev").style.cssText = cssCode().replace(/^[^{]*\{|\}$/g, ""); }
$("#cssCopy").addEventListener("click", () => copy(cssCode(), "CSS copied"));
$("#linkCopy").addEventListener("click", () => { const h = "g=" + btoa(unescape(encodeURIComponent(JSON.stringify(S)))); history.replaceState(null, "", "#" + h); copy(location.href, "Link copied — it opens this exact gradient"); });

// ================================================================== export
const slug = () => `gradient-${S.mode}-${S.pts.map((p) => p[0].slice(1)).slice(0, 3).join("-")}`;
const out2d = document.createElement("canvas");
function progress(p, m) { $("#exbar").hidden = p == null; if (p != null) $("#exbar i").style.width = (p * 100).toFixed(1) + "%"; if (m != null) $("#exMsg").textContent = m; }
let ctl = null;
async function exportAs(kind) {
  if (busy) return; busy = true; ctl = new AbortController(); $$("[data-ex]").forEach((b) => (b.disabled = true)); $("#exCancel").hidden = !["webm", "mp4", "gif"].includes(kind);
  const [W0, H0] = size(), t0 = performance.now();
  try {
    let blob, name;
    if (["png", "png2", "jpg", "webp"].includes(kind)) {
      const k = kind === "png2" ? 2 : 1, W = W0 * k, H = H0 * k; progress(0.4, `Rendering ${W} × ${H}…`); await X.tick();
      render(W, H, t, 0); const mime = { jpg: "image/jpeg", webp: "image/webp" }[kind] || "image/png";
      blob = await X.canvasBlob(cv, mime, 0.95); name = `${slug()}-${W}x${H}.${mime.split("/")[1].replace("jpeg", "jpg")}`;
    } else {
      const fps = kind === "gif" ? 20 : 30, gk = kind === "gif" ? Math.min(1, 640 / Math.max(W0, H0)) : 1, W = X.even(W0 * gk), H = X.even(H0 * gk), N = Math.round((S.motion ? S.dur : 2) * fps);
      out2d.width = W; out2d.height = H; const x = out2d.getContext("2d", { willReadFrequently: kind === "gif" });
      const draw = (i) => { render(W, H, (i / N) * S.dur, S.grainAnim && kind !== "gif" ? i % 97 : 0); x.drawImage(cv, 0, 0); };
      const opts = { canvas: out2d, fps, frames: N, draw, onProgress: (p) => progress(p), signal: ctl.signal };
      progress(0, `Encoding ${N} frames at ${W} × ${H}…`);
      blob = kind === "gif" ? await X.encodeGIF(opts) : await X.encodeVideo({ ...opts, format: kind });
      name = `${slug()}-loop-${W}x${H}.${kind}`;
    }
    download(blob, name); progress(1, `Saved ${name} · ${X.bytes(blob.size)} · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) { if (e.name === "AbortError") progress(null, "Cancelled"); else { console.error(e); progress(null, "Export failed: " + (e.message || e)); } }
  finally { busy = false; ctl = null; $$("[data-ex]").forEach((b) => (b.disabled = false)); sync(); $("#exCancel").hidden = true; dirty = true; }
}
$$("[data-ex]").forEach((b) => b.addEventListener("click", () => exportAs(b.dataset.ex)));
$("#exCancel").addEventListener("click", () => ctl?.abort());
$("#tbPng").addEventListener("click", () => exportAs("png"));
X.capabilities().then((c) => { if (!c.mp4) $('[data-ex="mp4"]').disabled = true; if (!c.webm) $('[data-ex="webm"]').disabled = true; });

// ================================================================== Brand Kit, keys, start
(async () => {
  const b = await sget("brand"); if (!b?.palette?.length) return; $("#useBrand").hidden = false;
  $("#useBrand").addEventListener("click", () => { const p = b.palette.slice(0, MAXP); S.pts = p.map((c, i) => [c, 0.15 + 0.7 * ((i * 0.618) % 1), 0.15 + 0.7 * ((i * 0.382 + 0.2) % 1)]); if (S.pts.length < 2) S.pts.push([b.bg || "#ffffff", 0.8, 0.8]); save(); sync(); renderPts(); toast("Brand colours applied"); });
})();
addEventListener("hashchange", () => { fromHash(); sync(); renderPts(); });
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "r" || e.key === "R") randomize(); else if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); } else if (e.key === "p" || e.key === "P") exportAs("png");
});
shortcut("R", "Random gradient"); shortcut("Space", "Play / pause the motion"); shortcut("P", "Save PNG");
command({ t: "Random gradient", i: "✺", k: "gradient mesh random shuffle", run: randomize });
command({ t: "Copy gradient CSS", i: "{}", k: "css background gradient code", run: () => copy(cssCode(), "CSS copied") });

renderPts(); sync(); fitFrame(); setPlaying(playing); requestAnimationFrame(loop);
