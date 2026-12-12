// Holo Foil Studio — eternldraft. Holographic materials by holospot (MIT, Dmitry Kurash).
import * as THREE from "three";
import { Holo, shotCamera, shotRotation, MATERIAL_PARAMS } from "holospot";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { logoGeometry, readLogo } from "/assets/kit/logo3d.js";
import { encodeVideo, encodeGIF, encodePNGSequence, capabilities, bytes, even } from "/assets/kit/export.js";

const { $, $$, toast, copy, download, dropZone, paintAll, stamp } = window.ED;
const D2R = THREE.MathUtils.degToRad;
const MAT_NAMES = { prism: "Prism Rainbow", shatter: "Gold Shatter", nebula: "Nebula Glitter", sparkle: "Sky Sparkle", vortex: "Gilded Vortex", volume: "Volume Hologram", emboss: "Foil Emboss" };
const OBJ_NAMES = { card: "Card · 63 × 88 mm", paper: "Paper card · 63 × 88 mm", logo: "Your logo · 3D", coin: "Badge", tag: "Dog tag", star: "Star badge", heart: "Heart", sphere: "Sphere", gem: "Gem", ring: "Ring", torus: "Torus", knot: "Knot", box: "Rounded box", capsule: "Capsule", can: "Can", phone: "Phone", disc: "Vinyl disc", model: "Your model" };
const STORE = "ed-holo-v1";

// ---------------------------------------------------------------- state
const DEF = () => ({
  obj: "paper", mat: "prism", subject: "eagle", sizeMm: 120,
  paper: { logo: "", foil: "rainbow", profile: "round", width: 38, height: 350, y: 44, stock: "cotton", colour: "#151513", sticker: "", print: "" },
  card: { print: "none", texture: "crosshatch", wear: 0.05, back: "#22304a" },
  scene: { preset: "studio", bg: "#0a0a09", ev: 0.5, grain: 0.08, glare: 0.03, dof: false, quality: "medium" },
  motion: { mode: "free", amp: 18, loop: 6 },
  logo3d: { src: "", name: "", depth: 0.14, bevel: 0.025 },
  exp: { fmt: "webm", style: "turn", size: 1080, fps: 30 },
  tune: {},
  ratio: "fill",
});
let S = DEF();
try { const saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved) S = deepMerge(DEF(), saved); } catch {}
if (S.obj === "model") S.obj = "knot";                         // a model file is not kept between visits
if (S.obj === "logo" && !S.logo3d.src) S.obj = "coin";
function deepMerge(a, b) { for (const k in b) a[k] = b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && a[k] && typeof a[k] === "object" ? deepMerge(a[k], b[k]) : b[k]; return a; }
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch { const s = { ...S, paper: { ...S.paper, print: "" } }; try { localStorage.setItem(STORE, JSON.stringify(s)); } catch {} } }, 300); };

// default logo: the eternldraft sigil, white so its preview reads on dark backgrounds
let DEFAULT_LOGO = "";
async function defaultLogo() {
  if (DEFAULT_LOGO) return DEFAULT_LOGO;
  const svg = (await (await fetch("/logo.svg")).text()).replace("<svg ", '<svg fill="#ffffff" ');
  return (DEFAULT_LOGO = "data:image/svg+xml;base64," + btoa(svg));
}

// ---------------------------------------------------------------- renderer
const frameEl = $("#frame"), wrapEl = $("#wrap"), statusEl = $("#status"), statusTxt = $("#statusTxt");
const setStatus = (txt) => { if (txt) { statusTxt.textContent = txt; statusEl.classList.remove("off"); } else statusEl.classList.add("off"); };

let renderer, holo;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false });
  if (!renderer.capabilities.isWebGL2) throw new Error("WebGL 2 is not available");
  holo = new Holo(renderer, { quality: S.scene.quality });
} catch (err) {
  statusEl.innerHTML = `<div class="fail"><b>This browser can’t run the foil renderer.</b><span>${String(err.message || err)}. Try a recent Chrome, Edge, Safari or Firefox on a computer with graphics acceleration turned on.</span></div>`;
  throw err;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
frameEl.prepend(renderer.domElement);
renderer.domElement.setAttribute("aria-label", "Holographic preview");
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.001, 100);

// ---------------------------------------------------------------- objects
function makeGeometry(kind) {
  switch (kind) {
    case "coin": { const g = new THREE.CylinderGeometry(1, 1, 0.16, 160, 1); g.rotateX(Math.PI / 2); return g; }
    case "sphere": return new THREE.SphereGeometry(1, 160, 110);
    case "torus": return new THREE.TorusGeometry(1, 0.38, 120, 220);
    case "knot": return new THREE.TorusKnotGeometry(1, 0.32, 320, 48);
    case "box": return new RoundedBoxGeometry(1.4, 1.4, 1.4, 8, 0.18);
    case "capsule": { const g = new THREE.CapsuleGeometry(0.55, 1.1, 24, 64); g.rotateZ(Math.PI / 2); return g; }
    case "can": return new THREE.CylinderGeometry(0.66, 0.66, 1.9, 160, 1);
    case "phone": return new RoundedBoxGeometry(1.0, 2.05, 0.09, 8, 0.08);
    case "disc": { const g = new THREE.CylinderGeometry(1, 1, 0.035, 200, 1); g.rotateX(Math.PI / 2); return g; }
    case "ring": { const pts = []; for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; pts.push(new THREE.Vector2(0.95 + 0.11 * Math.cos(a), 0.2 * Math.sin(a))); } const g = new THREE.LatheGeometry(pts, 200); g.rotateX(Math.PI / 2); return g; }
    case "gem": { const g = new THREE.LatheGeometry([new THREE.Vector2(0, -1), new THREE.Vector2(1, 0.22), new THREE.Vector2(0.64, 0.58), new THREE.Vector2(0, 0.58)], 10).toNonIndexed(); g.computeVertexNormals(); return g; }
    case "tag": { const s = roundRectShape(1.15, 2, 0.5); const h = new THREE.Path(); h.absarc(0, 0.72, 0.12, 0, Math.PI * 2, true); s.holes.push(h); return logoGeometry([s], { depth: 0.035, bevel: 0.012, size: 2 }); }
    case "star": { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.45 : 1, a = Math.PI / 2 + (i / 10) * Math.PI * 2; i ? s.lineTo(r * Math.cos(a), r * Math.sin(a)) : s.moveTo(r * Math.cos(a), r * Math.sin(a)); } return logoGeometry([s], { depth: 0.12, bevel: 0.04, size: 2 }); }
    case "heart": { const s = new THREE.Shape(); s.moveTo(0, -0.9); s.bezierCurveTo(-1.6, 0.1, -0.7, 1.25, 0, 0.45); s.bezierCurveTo(0.7, 1.25, 1.6, 0.1, 0, -0.9); return logoGeometry([s], { depth: 0.16, bevel: 0.06, size: 2, curveSegments: 32 }); }
    case "logo": return logoGeo ? logoGeo.clone() : new THREE.BoxGeometry(1, 1, 0.1);
  }
}
function roundRectShape(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
let logoShapes = null, logoGeo = null;
function rebuildLogoGeo() { if (logoShapes) { logoGeo?.dispose(); logoGeo = logoGeometry(logoShapes, { depth: S.logo3d.depth, bevel: S.logo3d.bevel, size: 2 }); } }
let modelGroup = null, modelName = "";
let cur = null;                 // { mesh, obj, rest }
let buildId = 0;

function paperDoc() {
  const p = S.paper, e = [{ i: "e1", t: "f", n: "Logo", p: { logo: p.logo || DEFAULT_LOGO, x: 31.5, y: p.y, width: p.width, height: p.height, foil: p.foil, profile: p.profile } }];
  if (p.sticker) e.push({ i: "e2", t: "h", n: "Sticker", p: { shape: "circle", x: 31.5, y: Math.max(13, Math.min(75, p.y > 44 ? 16 : 72)), width: 17, "holo.subject": p.sticker } });
  return JSON.stringify({ v: 1, e });
}
function matSettings() {
  if (S.obj === "paper") {
    const o = { "emboss.doc": paperDoc(), "emboss.stock": S.paper.stock, "emboss.paperColour": S.paper.colour, "emboss.thickness": 0.8, "emboss.print": S.paper.print || "" };
    return Object.assign(o, S.tune.emboss || {});
  }
  const o = { ...(S.tune[S.mat] || {}) };
  if (S.mat === "volume") o["volume.subject"] = S.subject;
  return o;
}
function sceneSettings() {
  const s = S.scene, c = S.card;
  return {
    "studio.preset": s.preset, "scene.background": "colour", "scene.bgColor": s.bg, "display.ev": s.ev,
    "grain.on": s.grain > 0, "grain.amount": s.grain, "grain.onBackground": false, "display.glare": s.glare, "dof.on": !!s.dof,
    "scene.print": c.print, "card.emboss": c.texture, "card.wear": c.wear, "card.backColor": c.back,
  };
}

async function build() {
  const id = ++buildId;
  setStatus(S.obj === "model" ? "Preparing model…" : "Compiling foil shader…");
  await defaultLogo();
  if (cur) { holo.remove(cur.mesh); scene.remove(cur.mesh); if (cur.mesh !== modelGroup) cur.mesh.geometry?.dispose(); cur = null; }
  let mesh;
  const mat = S.obj === "paper" ? "emboss" : S.mat;
  try {
    if (S.obj === "logo" && !logoGeo) await loadStoredLogo();
    if (S.obj === "card" || S.obj === "paper") {
      mesh = holo.card({ material: mat, look: S.obj === "paper" ? "plain" : "card", settings: matSettings(), scene: true, size: 1 });
    } else {
      mesh = S.obj === "model" && modelGroup ? modelGroup : new THREE.Mesh(makeGeometry(S.obj), new THREE.MeshStandardMaterial());
      holo.apply(mesh, { material: mat, sizeMm: S.sizeMm, settings: matSettings(), scene: true, look: "object" });
    }
    scene.add(mesh);
    holo.setScene(sceneSettings());
    const obj = holo.get(mesh);
    cur = { mesh, obj, rest: new THREE.Euler() };
    await obj.ready;
    if (id !== buildId) return;
    cur.rest = shotRotation(obj.pose);
    frameCam();
    buildParams();
    updateAnn();
    setStatus("");
  } catch (err) {
    console.error(err);
    if (id === buildId) setStatus("Could not build this look — " + String(err.message || err).slice(0, 80));
  }
}

// ---------------------------------------------------------------- sizing
function frameCam(aspect) {
  if (!cur) return;
  const a = aspect || renderer.domElement.width / Math.max(1, renderer.domElement.height);
  shotCamera(camera, cur.obj, { aspect: a });
  camera.updateProjectionMatrix();
  camBase.pos.copy(camera.position); camBase.dist = camera.position.length();
  applyView();
}
// ---------------------------------------------------------------- free view: drag to rotate, wheel / pinch to zoom, shift-drag to pan
const view = { q: new THREE.Quaternion(), zoom: 1, pan: new THREE.Vector2(), vx: 0, vy: 0, drag: false };
const camBase = { pos: new THREE.Vector3(), dist: 1 };
function applyView() {
  const d = camBase.dist * view.zoom, dir = camBase.pos.clone().normalize();
  camera.position.copy(dir.multiplyScalar(d));
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  camera.position.addScaledVector(right, -view.pan.x * d * 0.5).addScaledVector(up, view.pan.y * d * 0.5);
}
function spin(dx, dy) {
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const q = new THREE.Quaternion().setFromAxisAngle(up, dx * 0.009).multiply(new THREE.Quaternion().setFromAxisAngle(right, dy * 0.009));
  view.q.premultiply(q).normalize();
}
function resetView() { view.q.identity(); view.zoom = 1; view.pan.set(0, 0); view.vx = view.vy = 0; clock0 = performance.now(); ptr.tx = ptr.ty = 0; applyView(); }
function layout() {
  const r = wrapEl.getBoundingClientRect();
  let w = r.width, h = Math.max(380, r.height);
  if (S.ratio !== "fill") { const q = +S.ratio; if (w / h > q) w = h * q; else h = w / q; }
  frameEl.style.width = Math.round(w) + "px"; frameEl.style.height = Math.round(h) + "px";
  renderer.setSize(Math.round(w), Math.round(h), false);
  $("#annDim").textContent = `${Math.round(w)} × ${Math.round(h)}`;
  frameCam(w / h);
}
new ResizeObserver(() => layout()).observe(wrapEl);

// ---------------------------------------------------------------- motion
const ptr = { x: 0, y: 0, tx: 0, ty: 0, over: false };
const pts = new Map(); let pinch0 = 0, zoom0 = 1, last = null, hinted = false;
const canvasEl = () => renderer.domElement;
frameEl.addEventListener("contextmenu", (e) => e.preventDefault());
frameEl.addEventListener("pointerdown", (e) => {
  if (e.target.closest("button,a,.status")) return;
  frameEl.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  last = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.button === 1 || e.shiftKey, t: performance.now() };
  view.drag = true; view.vx = view.vy = 0;
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = view.zoom; }
  if (!hinted) { hinted = true; $("#hint")?.classList.add("off"); }
});
frameEl.addEventListener("pointermove", (e) => {
  const r = frameEl.getBoundingClientRect();
  ptr.tx = ((e.clientY - r.top) / r.height) * 2 - 1;
  ptr.ty = ((e.clientX - r.left) / r.width) * 2 - 1;
  ptr.over = true;
  if (!pts.has(e.pointerId) || !last) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) {
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    view.zoom = THREE.MathUtils.clamp(zoom0 * (pinch0 / Math.max(1, d)), 0.3, 3); applyView(); return;
  }
  const dx = e.clientX - last.x, dy = e.clientY - last.y;
  if (last.pan) { view.pan.x += dx / r.width * 2; view.pan.y += dy / r.height * 2; applyView(); }
  else { spin(dx, dy); view.vx = dx; view.vy = dy; }
  last.x = e.clientX; last.y = e.clientY; last.t = performance.now();
});
const endPtr = (e) => { pts.delete(e.pointerId); if (!pts.size) { view.drag = false; if (performance.now() - (last?.t || 0) > 80) view.vx = view.vy = 0; last = null; } };
frameEl.addEventListener("pointerup", endPtr); frameEl.addEventListener("pointercancel", endPtr);
frameEl.addEventListener("pointerleave", () => { ptr.over = false; ptr.tx = ptr.ty = 0; });
frameEl.addEventListener("wheel", (e) => { e.preventDefault(); view.zoom = THREE.MathUtils.clamp(view.zoom * Math.exp(e.deltaY * 0.0012), 0.3, 3); applyView(); if (!hinted) { hinted = true; $("#hint")?.classList.add("off"); } }, { passive: false });
frameEl.addEventListener("dblclick", () => { resetView(); toast("View reset"); });
frameEl.tabIndex = 0;
frameEl.addEventListener("keydown", (e) => {
  const k = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
  if (k) { e.preventDefault(); spin(...k); }
  if (e.key === "+" || e.key === "=") { view.zoom = Math.max(0.3, view.zoom / 1.1); applyView(); }
  if (e.key === "-") { view.zoom = Math.min(3, view.zoom * 1.1); applyView(); }
});
function poseAt(t, mode = S.motion.mode) {
  const m = S.motion, a = m.amp, w = (Math.PI * 2 * t) / m.loop;
  switch (mode) {
    case "sway": return [a * 0.45 * Math.sin(w * 2), a * Math.sin(w), 0];
    case "turn": return [a * 0.25 * Math.sin(w), (360 * t) / m.loop, 0];
    case "float": return [a * 0.3 * Math.sin(w), a * 0.7 * Math.sin(w + 1), 0.06 * Math.sin(w * 2)];
    case "flip": { const u = (t / m.loop) % 1, e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2; return [360 * e, a * 0.3 * Math.sin(w), 0]; }
    case "pointer": return [ptr.x * a, ptr.y * a, 0];
    default: return [0, 0, 0];               // free / still: only your drag
  }
}
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
function applyPose(t, mode) {
  if (!cur) return;
  const [rx, ry, y] = poseAt(t, mode), r = cur.rest;
  _e.set(r.x + D2R(rx), r.y + D2R(ry), r.z, "XYZ");
  cur.mesh.quaternion.setFromEuler(_e).premultiply(view.q);
  cur.mesh.position.y = y;
}

// ---------------------------------------------------------------- loop
let paused = false, busy = false, clock0 = performance.now(), fpsN = 0, fpsT = performance.now();
renderer.setAnimationLoop(() => {
  if (busy || !cur) return;
  const now = performance.now();
  if (!paused) {
    ptr.x += (ptr.tx - ptr.x) * 0.1; ptr.y += (ptr.ty - ptr.y) * 0.1;
    if (!view.drag && (Math.abs(view.vx) > 0.05 || Math.abs(view.vy) > 0.05)) { spin(view.vx, view.vy); view.vx *= 0.93; view.vy *= 0.93; }
    applyPose((now - clock0) / 1000);
  }
  holo.render(scene, camera);
  fpsN++;
  if (now - fpsT > 1000) { $("#annFps").textContent = Math.round((fpsN * 1000) / (now - fpsT)) + " fps"; fpsN = 0; fpsT = now; }
});
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea")) return;
  if (e.code === "Space") { e.preventDefault(); paused = !paused; toast(paused ? "Paused" : "Playing"); }
  if (e.key === "r" || e.key === "R") resetView();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) clock0 = performance.now(); });

function updateAnn() {
  $("#annMat").textContent = MAT_NAMES[S.obj === "paper" ? "emboss" : S.mat] + (S.mat === "volume" && S.obj !== "paper" ? " · " + S.subject : "");
  $("#annObj").textContent = (S.obj === "model" && modelName ? modelName : OBJ_NAMES[S.obj]) + (["card", "paper"].includes(S.obj) ? "" : ` · ${S.sizeMm} mm`);
}

// ---------------------------------------------------------------- UI: sync state → controls
function press(sel, attr, val) { $$(sel).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === String(val)))); }
function syncUI() {
  press(".obj", "obj", S.obj); press(".mat", "m", S.obj === "paper" ? "emboss" : S.mat);
  $$(".mat").forEach((b) => { b.disabled = S.obj === "paper" ? b.dataset.m !== "emboss" : b.dataset.m === "emboss"; });
  press("#presets .chip", "p", S.scene.preset); press("#motion .chip", "mo", S.motion.mode); press(".ratios .chip", "ratio", S.ratio);
  $("#paperSec").classList.toggle("show", S.obj === "paper");
  $("#cardSec").classList.toggle("show", S.obj === "card");
  $("#subjRow").classList.toggle("show", S.mat === "volume" && S.obj !== "paper");
  $("#sizeRow").classList.toggle("show", !["card", "paper"].includes(S.obj));
  $("#hintTxt") && ($("#hintTxt").textContent = "Drag to rotate · scroll or pinch to zoom · shift-drag to pan · double-click to reset");
  $("#glbDrop").classList.toggle("show", S.obj === "model");
  const set = (id, v) => { const el = $("#" + id); if (el) el.value = v; };
  set("subject", S.subject); set("sizeMm", S.sizeMm);
  const p = S.paper; set("foil", p.foil); set("profile", p.profile); set("lw", p.width); set("lh", p.height); set("ly", p.y); set("stock", p.stock); set("paper", p.colour); set("sticker", p.sticker);
  const c = S.card; set("print", c.print); set("texture", c.texture); set("wear", c.wear); set("back", c.back);
  const s = S.scene; set("bg", s.bg); set("ev", s.ev); set("grain", s.grain); set("glare", s.glare); set("dof", s.dof ? "1" : "0"); set("quality", s.quality);
  set("amp", S.motion.amp); set("loop", S.motion.loop); set("ldepth", S.logo3d.depth); set("lbevel", S.logo3d.bevel);
  $("#logo3dImg").src = S.logo3d.src || p.logo || DEFAULT_LOGO || "/logo.svg";
  $("#logoOpts").classList.toggle("show", S.obj === "logo");
  $("#logoImg").src = p.logo || DEFAULT_LOGO || "/logo.svg";
  $("#printClear").hidden = !p.print;
  outputs(); paintAll();
}
function outputs() {
  const o = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
  o("sizeV", S.sizeMm + "mm"); o("lwV", S.paper.width + "mm"); o("lhV", S.paper.height + "µm"); o("lyV", S.paper.y + "mm");
  o("wearV", (+S.card.wear).toFixed(2)); o("evV", (S.scene.ev >= 0 ? "+" : "") + (+S.scene.ev).toFixed(2)); o("grainV", (+S.scene.grain).toFixed(2)); o("glareV", (+S.scene.glare).toFixed(3));
  o("ampV", S.motion.amp + "°"); o("loopV", (+S.motion.loop).toFixed(1) + "s");
  o("ldepthV", Math.round(S.logo3d.depth * 100) + "%"); o("lbevelV", Math.round(S.logo3d.bevel * 1000) / 10 + "%");
}

// ---------------------------------------------------------------- UI: events
const rebuild = () => { save(); syncUI(); build(); };
const live = () => { save(); outputs(); if (!cur) return; if (S.obj === "paper") cur.obj.set(matSettings()); holo.setScene(sceneSettings()); updateCode(); };
let liveT; const liveSoon = () => { outputs(); clearTimeout(liveT); liveT = setTimeout(live, 120); };

$$(".obj").forEach((b) => b.addEventListener("click", () => {
  const o = b.dataset.obj; if (o === S.obj) return;
  if (o === "model" && !modelGroup) { S.obj = "model"; syncUI(); $("#glbDrop").click(); return; }
  if (o === "logo" && !logoShapes && !S.logo3d.src) { logoPick.click(); return; }
  if (o === "paper") S.obj = "paper"; else { S.obj = o; if (S.mat === "emboss") S.mat = "prism"; }
  rebuild();
}));
$$(".mat").forEach((b) => b.addEventListener("click", () => { if (b.dataset.m === S.mat) return; S.mat = b.dataset.m; rebuild(); }));
$("#subject").addEventListener("change", (e) => { S.subject = e.target.value; if (cur) cur.obj.set({ "volume.subject": S.subject }); save(); updateAnn(); });
$("#sizeMm").addEventListener("input", (e) => { S.sizeMm = +e.target.value; outputs(); });
$("#sizeMm").addEventListener("change", () => rebuild());

const bindPaper = (id, key, num) => $("#" + id).addEventListener("input", (e) => { S.paper[key] = num ? +e.target.value : e.target.value; liveSoon(); });
bindPaper("foil", "foil"); bindPaper("profile", "profile"); bindPaper("lw", "width", 1); bindPaper("lh", "height", 1); bindPaper("ly", "y", 1); bindPaper("paper", "colour"); bindPaper("sticker", "sticker");
$("#stock").addEventListener("change", (e) => { S.paper.stock = e.target.value; rebuild(); });
$$("#paperSw .chip").forEach((b) => b.addEventListener("click", () => { S.paper.colour = b.dataset.c; $("#paper").value = b.dataset.c; live(); }));
const readFile = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
dropZone($("#logoDrop"), "image/svg+xml,image/png,image/webp,image/jpeg", async (f) => {
  if (f.size > 4e6) return toast("Logo is over 4 MB — use a smaller SVG or PNG");
  S.paper.logo = await readFile(f); $("#logoImg").src = S.paper.logo; live(); toast("Logo stamped");
});
dropZone($("#printDrop"), "image/*", async (f) => {
  S.paper.print = await downscale(f, 1400); $("#printClear").hidden = false; live(); toast("Artwork printed under the foil");
});
$("#printClear").addEventListener("click", () => { S.paper.print = ""; $("#printClear").hidden = true; live(); });
async function downscale(file, max) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.9);
}

const bindCard = (id, key, num) => $("#" + id).addEventListener("input", (e) => { S.card[key] = num ? +e.target.value : e.target.value; liveSoon(); });
bindCard("print", "print"); bindCard("texture", "texture"); bindCard("wear", "wear", 1); bindCard("back", "back");
const bindScene = (id, key, num) => $("#" + id).addEventListener("input", (e) => { S.scene[key] = num ? +e.target.value : e.target.value; liveSoon(); });
bindScene("bg", "bg"); bindScene("ev", "ev", 1); bindScene("grain", "grain", 1); bindScene("glare", "glare", 1);
$("#dof").addEventListener("change", (e) => { S.scene.dof = e.target.value === "1"; live(); });
$("#quality").addEventListener("change", (e) => { S.scene.quality = e.target.value; save(); toast("Reloading at " + e.target.value + " quality"); setTimeout(() => location.reload(), 500); });
$$("[data-bg]").forEach((b) => b.addEventListener("click", () => { S.scene.bg = b.dataset.bg; $("#bg").value = b.dataset.bg; live(); }));
$$("#presets .chip").forEach((b) => b.addEventListener("click", () => { S.scene.preset = b.dataset.p; press("#presets .chip", "p", S.scene.preset); live(); }));
$$("#motion .chip").forEach((b) => b.addEventListener("click", () => { S.motion.mode = b.dataset.mo; clock0 = performance.now(); press("#motion .chip", "mo", S.motion.mode); save(); }));
$("#amp").addEventListener("input", (e) => { S.motion.amp = +e.target.value; outputs(); save(); });
$("#loop").addEventListener("input", (e) => { S.motion.loop = +e.target.value; outputs(); save(); });
$$(".ratios .chip").forEach((b) => b.addEventListener("click", () => { S.ratio = b.dataset.ratio; press(".ratios .chip", "ratio", S.ratio); save(); layout(); }));

// ---------------------------------------------------------------- GLB models
dropZone($("#glbDrop"), ".glb,.gltf,model/gltf-binary,model/gltf+json", (f) => loadModel(f));
async function loadModel(f) {
  setStatus("Reading " + f.name + "…");
  try {
    const [{ GLTFLoader }, { DRACOLoader }, { MeshoptDecoder }] = await Promise.all([
      import("three/addons/loaders/GLTFLoader.js"), import("three/addons/loaders/DRACOLoader.js"), import("three/addons/libs/meshopt_decoder.module.js")]);
    const loader = new GLTFLoader(), draco = new DRACOLoader(); draco.setDecoderPath("/draco/"); loader.setDRACOLoader(draco); loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(await f.arrayBuffer(), "");
    const root = gltf.scene, box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    root.position.sub(c); const g = new THREE.Group(); g.add(root); g.scale.setScalar(2 / Math.max(sz.x, sz.y, sz.z, 1e-6));
    if (cur && cur.mesh === modelGroup) { holo.remove(modelGroup); scene.remove(modelGroup); cur = null; }
    modelGroup = g; modelName = f.name.replace(/\.(glb|gltf)$/i, "");
    S.obj = "model"; if (S.mat === "emboss") S.mat = "nebula"; rebuild();
  } catch (err) { console.error(err); setStatus(""); toast("Could not read that model: " + (err.message || err)); }
}

// ---------------------------------------------------------------- fine-tune parameters
const NICE = (id) => id.split(".").pop().replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).replace("Nc", "Coat index").replace("Sig ", "Error ");
const PAPER_TUNE = ["printInk", "textureStrength", "fibreAmount", "fibreScale", "tooth", "formation", "roughness", "sheen", "translucency", "thickness", "waviness", "exposure", "seed"];
function buildParams() {
  const mat = S.obj === "paper" ? "emboss" : S.mat, box = $("#params");
  let list = (MATERIAL_PARAMS[mat] || []).filter((p) => ["slider", "select", "toggle", "color"].includes(p.kind) && !/subject$/.test(p.id));
  if (mat === "emboss") list = list.filter((p) => PAPER_TUNE.includes(p.id.slice(7)));
  const vals = cur?.obj?.settings || {};
  box.innerHTML = "";
  for (const p of list) {
    const row = document.createElement("div"), v = vals[p.id] ?? p.default, uid = "p_" + p.id.replace(/\W/g, "_");
    row.className = p.kind === "slider" ? "row" : "row two";
    const lab = document.createElement("label"); lab.htmlFor = uid; lab.textContent = NICE(p.id); lab.title = p.meaning + (p.unit && p.unit !== "—" ? ` (${p.unit})` : "");
    row.append(lab);
    let inp;
    if (p.kind === "slider") {
      inp = Object.assign(document.createElement("input"), { type: "range", min: p.min, max: p.max, step: p.step ?? "any", value: v });
      const out = document.createElement("output"); out.className = "v"; const fmt = (x) => (Math.abs(x) >= 100 ? Math.round(x) : (+x).toFixed(p.step >= 1 ? 0 : 2));
      out.textContent = fmt(v); inp.addEventListener("input", () => { out.textContent = fmt(+inp.value); setParam(mat, p.id, +inp.value); });
      row.append(inp, out);
    } else if (p.kind === "select") {
      inp = document.createElement("select"); for (const o of p.options) inp.add(new Option(o, o)); inp.value = String(v);
      inp.addEventListener("change", () => setParam(mat, p.id, isNaN(+inp.value) || p.id.endsWith("tint") ? inp.value : (typeof p.default === "number" ? +inp.value : inp.value)));
      row.append(inp);
    } else if (p.kind === "toggle") {
      inp = document.createElement("select"); inp.add(new Option("On", "1")); inp.add(new Option("Off", "0")); inp.value = v ? "1" : "0";
      inp.addEventListener("change", () => setParam(mat, p.id, inp.value === "1")); row.append(inp);
    } else {
      inp = Object.assign(document.createElement("input"), { type: "color", value: String(v) }); inp.addEventListener("input", () => setParam(mat, p.id, inp.value)); row.append(inp);
    }
    inp.id = uid; box.append(row);
  }
  $("#pCount").textContent = list.length;
  paintAll(box); updateCode();
}
let paramT;
function setParam(mat, id, v) {
  (S.tune[mat] ||= {})[id] = v; save();
  clearTimeout(paramT); paramT = setTimeout(() => { cur?.obj?.set({ [id]: v }); updateCode(); }, 60);
}
$("#randBtn").addEventListener("click", () => {
  const mat = S.obj === "paper" ? "emboss" : S.mat, id = mat + ".seed", seed = Math.floor(Math.random() * 1000);
  (S.tune[mat] ||= {})[id] = seed; cur?.obj?.set({ [id]: seed }); save(); buildParams(); toast("Seed " + seed);
});
$("#resetBtn").addEventListener("click", () => { delete S.tune[S.obj === "paper" ? "emboss" : S.mat]; rebuild(); toast("Foil reset to its defaults"); });

// ---------------------------------------------------------------- your logo → 3D object (and paper card stamp)
async function fileFromDataURL(url, name = "logo") {
  const b = await (await fetch(url)).blob();
  return new File([b], name + (b.type === "image/svg+xml" ? ".svg" : ".png"), { type: b.type });
}
async function loadStoredLogo() {
  if (!S.logo3d.src) return;
  try { const r = await readLogo(await fileFromDataURL(S.logo3d.src, S.logo3d.name || "logo")); logoShapes = r.shapes; rebuildLogoGeo(); }
  catch (err) { console.warn(err); S.obj = "coin"; toast("Couldn’t rebuild your saved logo — drop it again"); }
}
async function useLogo(f) {
  if (f.size > 6e6) return toast("Logo is over 6 MB — use a smaller SVG or PNG");
  setStatus("Tracing " + f.name + "…");
  try {
    const r = await readLogo(f);
    logoShapes = r.shapes; rebuildLogoGeo();
    S.logo3d.src = r.url; S.logo3d.name = f.name.replace(/\.\w+$/, "");
    S.paper.logo = r.url; $("#logoImg").src = r.url; $("#logo3dImg").src = r.url;
    if (S.obj !== "paper") { S.obj = "logo"; if (S.mat === "emboss") S.mat = "prism"; }
    rebuild();
    toast(S.obj === "paper" ? "Logo stamped into the paper" : `“${S.logo3d.name}” is now a 3D foil object — drag to turn it`);
  } catch (err) { console.error(err); setStatus(""); toast(err.message || "Couldn’t read that logo"); }
}
const LOGO_ACCEPT = "image/svg+xml,image/png,image/webp,image/jpeg,.svg";
dropZone($("#logo3dDrop"), LOGO_ACCEPT, useLogo);
const logoPick = Object.assign(document.createElement("input"), { type: "file", accept: LOGO_ACCEPT, hidden: true });
document.body.append(logoPick);
logoPick.addEventListener("change", () => { if (logoPick.files[0]) useLogo(logoPick.files[0]); logoPick.value = ""; });
$("#tbLogo").addEventListener("click", () => logoPick.click());
$("#tbReset").addEventListener("click", () => { resetView(); toast("View reset"); });
// drop a logo or a model straight onto the preview
["dragenter", "dragover"].forEach((t) => frameEl.addEventListener(t, (e) => { e.preventDefault(); frameEl.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => frameEl.addEventListener(t, (e) => { e.preventDefault(); frameEl.classList.remove("over"); }));
frameEl.addEventListener("drop", (e) => {
  const f = e.dataTransfer.files[0]; if (!f) return;
  if (/\.(glb|gltf)$/i.test(f.name)) return loadModel(f);
  if (/^image\//.test(f.type) || /\.svg$/i.test(f.name)) return useLogo(f);
  toast("Drop an SVG / PNG logo or a .glb model");
});
const bindLogo = (id, key) => $("#" + id).addEventListener("input", (e) => { S.logo3d[key] = +e.target.value; outputs(); });
bindLogo("ldepth", "depth"); bindLogo("lbevel", "bevel");
["ldepth", "lbevel"].forEach((id) => $("#" + id).addEventListener("change", () => { save(); if (logoShapes) { rebuildLogoGeo(); if (S.obj === "logo") rebuild(); } }));

// ---------------------------------------------------------------- export
let busyCtl = null;
async function withSize(W, H, fn) {
  busy = true;
  const pr = renderer.getPixelRatio(), sz = renderer.getSize(new THREE.Vector2());
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); frameCam(W / H);
  try { return await fn(); }
  finally { renderer.setPixelRatio(pr); renderer.setSize(sz.x, sz.y, false); frameCam(sz.x / sz.y); busy = false; }
}
const outDims = (long) => { const a = renderer.domElement.width / renderer.domElement.height; return a >= 1 ? [even(long), even(long / a)] : [even(long * a), even(long)]; };
const frameIdle = () => new Promise((r) => setTimeout(r, 0));
function drawFrame(t, still, mode) { applyPose(t, mode); holo.render(scene, camera, { time: t, dt: 1 / 30, still }); }
const fileBase = () => `eternldraft-holo-${S.obj === "logo" ? (S.logo3d.name || "logo").replace(/\W+/g, "-").toLowerCase() + "-" : ""}${S.obj === "paper" ? "emboss" : S.mat}-${stamp()}`;

const FORMATS = {
  png: { name: "PNG still", ext: "png", kind: "still", note: "Lossless picture at up to 3840 px." },
  jpg: { name: "JPG still", ext: "jpg", kind: "still", note: "Smaller file for sharing and mockups." },
  webm: { name: "WebM loop", ext: "webm", kind: "video", note: "Web-ready seamless loop. Small, sharp, plays everywhere but older iOS." },
  mp4: { name: "MP4 loop", ext: "mp4", kind: "video", note: "H.264 — Instagram, TikTok, Premiere, Keynote, iPhone." },
  gif: { name: "GIF loop", ext: "gif", kind: "gif", note: "For email, Slack and README files. 256 colours." },
  seq: { name: "PNG sequence", ext: "zip", kind: "seq", note: "Every frame as a PNG in a ZIP — After Effects, Resolve, Premiere." },
  glb: { name: "GLB 3D model", ext: "glb", kind: "glb", note: "The shape with a PBR iridescent material — Blender, Spline, Figma, Vision Pro, <model-viewer>." },
  html: { name: "Web embed", ext: "html", kind: "html", note: "A live three.js page with this exact foil that tilts to the pointer." },
};
const STYLES = { turn: "Turntable 360°", sway: "Sway", float: "Float", flip: "Flip", still: "Hold this angle" };

function exportSheetHTML() {
  const e = S.exp;
  return `<h3>Export</h3><p class="note">Rendered on your own graphics card — nothing is uploaded.</p>
  <div class="fmtgrid" role="radiogroup" aria-label="Format">${Object.entries(FORMATS).map(([k, f]) => `<button class="fmt" role="radio" data-fmt="${k}" aria-checked="${k === e.fmt}"><b>${f.name}</b><small>.${f.ext}</small></button>`).join("")}</div>
  <p class="note" id="fmtNote"></p>
  <div class="stack" id="fmtOpts">
    <div class="row two" data-for="video gif seq"><label for="exStyle">Loop motion</label><select id="exStyle">${Object.entries(STYLES).map(([k, v]) => `<option value="${k}"${k === e.style ? " selected" : ""}>${v}</option>`).join("")}</select></div>
    <div class="row" data-for="video gif seq"><label for="exLen">Length</label><input type="range" id="exLen" min="2" max="16" step="0.5" value="${S.motion.loop}"><output class="v" id="exLenV">${(+S.motion.loop).toFixed(1)}s</output></div>
    <div class="row two" data-for="still video gif seq"><label for="exSize">Size</label><select id="exSize">
      <option value="480">480 px</option><option value="720">720 px</option><option value="1080">1080 px · HD</option><option value="2160">2160 px · 4K-ready</option><option value="3840">3840 px · 4K UHD</option></select></div>
    <div class="row two" data-for="video seq"><label for="exFps">Frame rate</label><select id="exFps"><option>24</option><option>30</option><option>60</option></select></div>
  </div>
  <div class="exbar" hidden><i></i></div>
  <div style="display:flex;gap:8px;align-items:center;margin-top:14px"><button class="btn pri" id="exGo">Export</button><button class="btn" id="exCancel" hidden>Cancel</button><span class="msg" id="exMsg" aria-live="polite"></span></div>`;
}
function openExport(fmt) {
  if (fmt) S.exp.fmt = fmt;
  const { el } = ED.sheet(exportSheetHTML(), "Export");
  const sync = () => {
    const f = FORMATS[S.exp.fmt];
    $$(".fmt", el).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.fmt === S.exp.fmt)));
    $("#fmtNote", el).textContent = f.note;
    $$("[data-for]", el).forEach((r) => (r.style.display = r.dataset.for.split(" ").includes(f.kind) ? "" : "none"));
    const sz = $("#exSize", el); const max = f.kind === "gif" ? 1080 : f.kind === "video" ? 2160 : 3840;
    [...sz.options].forEach((o) => (o.disabled = +o.value > max));
    if (+sz.value > max || !sz.value) sz.value = f.kind === "gif" ? "480" : String(Math.min(max, S.exp.size));
    $("#exFps", el).value = String(f.kind === "gif" ? 24 : S.exp.fps);
    paintAll(el);
  };
  $("#exSize", el).value = String(S.exp.size);
  $$(".fmt", el).forEach((b) => b.addEventListener("click", () => { S.exp.fmt = b.dataset.fmt; save(); sync(); }));
  $("#exStyle", el).addEventListener("change", (e) => { S.exp.style = e.target.value; save(); });
  $("#exLen", el).addEventListener("input", (e) => { S.motion.loop = +e.target.value; $("#exLenV", el).textContent = (+e.target.value).toFixed(1) + "s"; save(); outputs(); $("#loop").value = S.motion.loop; });
  $("#exSize", el).addEventListener("change", (e) => { S.exp.size = +e.target.value; save(); });
  $("#exFps", el).addEventListener("change", (e) => { S.exp.fps = +e.target.value; save(); });
  $("#exGo", el).addEventListener("click", () => runExport(el));
  $("#exCancel", el).addEventListener("click", () => busyCtl?.abort());
  sync();
}
async function runExport(el) {
  if (!cur || busy) return;
  const f = FORMATS[S.exp.fmt], msg = (t) => { $("#exMsg", el).textContent = t; }, bar = $(".exbar", el), fill = $(".exbar i", el);
  const prog = (p) => { bar.hidden = false; fill.style.width = (p * 100).toFixed(1) + "%"; };
  const go = $("#exGo", el), cancel = $("#exCancel", el);
  go.disabled = true; cancel.hidden = f.kind === "still" || f.kind === "html" || f.kind === "glb";
  busyCtl = new AbortController(); const t0 = performance.now();
  try {
    let blob, name;
    if (f.kind === "html") { blob = new Blob([embedHTML()], { type: "text/html" }); name = fileBase() + ".html"; }
    else if (f.kind === "glb") { msg("Building 3D model…"); blob = await exportGLB(); name = fileBase() + ".glb"; }
    else if (f.kind === "still") {
      const [W, H] = outDims(S.exp.size), t = (performance.now() - clock0) / 1000; msg(`Rendering ${W} × ${H}…`);
      blob = await withSize(W, H, async () => { for (let i = 0; i < 3; i++) { drawFrame(t, true); await frameIdle(); } drawFrame(t, true); return new Promise((r) => renderer.domElement.toBlob(r, f.ext === "jpg" ? "image/jpeg" : "image/png", 0.93)); });
      name = fileBase() + "." + f.ext;
    } else {
      const fps = f.kind === "gif" ? 24 : S.exp.fps, L = S.motion.loop, N = Math.round(L * fps), style = S.exp.style;
      const [W, H] = outDims(S.exp.size), copy = document.createElement("canvas"); copy.width = W; copy.height = H;
      const cx = copy.getContext("2d", { willReadFrequently: f.kind === "gif" });
      if (f.kind === "video") { const caps = await capabilities(); if (!caps[f.ext]) throw new Error(`This browser can’t encode ${f.name} — try ${f.ext === "mp4" ? "WebM" : "MP4"}`); }
      msg(`Rendering ${N} frames · ${W} × ${H}…`);
      const draw = (i, t) => { drawFrame(t, false, style); cx.drawImage(renderer.domElement, 0, 0, W, H); };
      const opts = { canvas: copy, fps, frames: N, draw, onProgress: prog, signal: busyCtl.signal };
      blob = await withSize(W, H, () => f.kind === "gif" ? encodeGIF(opts) : f.kind === "seq" ? encodePNGSequence({ ...opts, name: "holo" }) : encodeVideo({ ...opts, format: f.ext }));
      name = fileBase() + (f.kind === "seq" ? `-${W}x${H}-${fps}fps` : "") + "." + f.ext;
    }
    download(blob, name); prog(1);
    msg(`Saved ${name.split(".").pop().toUpperCase()} · ${bytes(blob.size)} · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (err) {
    if (err.name === "AbortError") msg("Cancelled"); else { console.error(err); msg("Export failed: " + (err.message || err)); }
  } finally { go.disabled = false; cancel.hidden = true; clock0 = performance.now(); busyCtl = null; }
}
$("#tbExport").addEventListener("click", () => openExport());
$$("[data-export]").forEach((b) => b.addEventListener("click", () => openExport(b.dataset.export)));

// GLB: the current shape with a physically based material that imitates the foil
const GLB_MAT = {
  prism: { color: "#e9eaef", metalness: 1, roughness: 0.16, iridescence: 1 },
  shatter: { color: "#e5be62", metalness: 1, roughness: 0.22, iridescence: 0.45 },
  nebula: { color: "#3046b8", metalness: 0.7, roughness: 0.3, iridescence: 0.7, clearcoat: 1 },
  sparkle: { color: "#a9d8ff", metalness: 0.85, roughness: 0.22, iridescence: 0.8 },
  vortex: { color: "#d9a845", metalness: 1, roughness: 0.18, iridescence: 0.35 },
  volume: { color: "#3be29a", metalness: 0.3, roughness: 0.25, iridescence: 0.9, clearcoat: 1 },
  emboss: { color: "#ffffff", metalness: 0, roughness: 0.85, iridescence: 0 },
};
function glbMaterial(mat, map) {
  const m = GLB_MAT[mat] || GLB_MAT.prism;
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(m.color), metalness: m.metalness, roughness: m.roughness, iridescence: m.iridescence, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 800], clearcoat: m.clearcoat || 0, map: map || null, name: "eternldraft-" + mat });
}
async function paperTexture() {
  const W = 716, H = 1000, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
  x.fillStyle = S.paper.colour; x.fillRect(0, 0, W, H);
  const img = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = S.paper.logo || DEFAULT_LOGO; });
  if (img) {
    const lw = (S.paper.width / 63) * W, k = lw / (img.naturalWidth || 300), lh = (img.naturalHeight || 300) * k, cy = (S.paper.y / 88) * H;
    const t = document.createElement("canvas"); t.width = Math.ceil(lw); t.height = Math.ceil(lh); const tx = t.getContext("2d");
    tx.drawImage(img, 0, 0, lw, lh); tx.globalCompositeOperation = "source-in";
    const g = tx.createLinearGradient(0, 0, lw, lh), foils = { gold: ["#9a6f22", "#ffe7a3", "#c89b3c", "#fff3c9"], silver: ["#8e9399", "#ffffff", "#a9afb7", "#f2f4f7"] }[S.paper.foil] || ["#f3a9b5", "#f8e7a0", "#a9f1c9", "#9ad6ff", "#c9b2ff"];
    foils.forEach((c2, i) => g.addColorStop(i / (foils.length - 1), c2)); tx.fillStyle = g; tx.fillRect(0, 0, lw, lh);
    x.drawImage(t, (W - lw) / 2, cy - lh / 2);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; return tex;
}
async function exportGLB() {
  const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
  const root = new THREE.Group(), mat = S.obj === "paper" ? "emboss" : S.mat; root.name = "eternldraft-holo";
  if (S.obj === "card" || S.obj === "paper") {
    const w = 0.716, h = 1, g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glbMaterial(mat, S.obj === "paper" ? await paperTexture() : null));
    const uv = front.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const back = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: new THREE.Color(S.obj === "paper" ? S.paper.colour : S.card.back), roughness: 0.6 }));
    front.position.z = 0.0008; back.position.z = -0.0008; root.add(front, back);
  } else if (S.obj === "model" && modelGroup) {
    const c = modelGroup.clone(true); c.traverse((o) => { if (o.isMesh) o.material = glbMaterial(mat); }); root.add(c);
  } else {
    root.add(new THREE.Mesh(makeGeometry(S.obj), glbMaterial(mat)));
  }
  const buf = await new GLTFExporter().parseAsync(root, { binary: true });
  return new Blob([buf], { type: "model/gltf-binary" });
}

// ---------------------------------------------------------------- code & settings
let codeTab = "html";
function settingsBlob() {
  const mat = S.obj === "paper" ? "emboss" : S.mat;
  return { eternldraftHolo: 1, object: S.obj, material: mat, settings: matSettings(), scene: sceneSettings(), sizeMm: S.sizeMm, motion: S.motion, state: S };
}
const GEO_CODE = { coin: "(() => { const g = new THREE.CylinderGeometry(1, 1, 0.16, 160); g.rotateX(Math.PI / 2); return g; })()", sphere: "new THREE.SphereGeometry(1, 160, 110)", torus: "new THREE.TorusGeometry(1, 0.38, 120, 220)", knot: "new THREE.TorusKnotGeometry(1, 0.32, 320, 48)", box: "new THREE.BoxGeometry(1.4, 1.4, 1.4)" };
function embedHTML() {
  const mat = S.obj === "paper" ? "emboss" : S.mat, card = ["card", "paper"].includes(S.obj), st = JSON.stringify(matSettings(), null, 2), sc = JSON.stringify(sceneSettings(), null, 2);
  const make = card
    ? `const mesh = holo.card({ material: "${mat}", look: "${S.obj === "paper" ? "plain" : "card"}", settings: SETTINGS, size: 1 });`
    : S.obj === "model"
      ? `// Load your own model with GLTFLoader, centre it, then:\nconst mesh = (await new GLTFLoader().loadAsync("./model.glb")).scene;\nholo.apply(mesh, { material: "${mat}", sizeMm: ${S.sizeMm}, settings: SETTINGS, look: "object" });`
      : `const mesh = new THREE.Mesh(${GEO_CODE[S.obj]}, new THREE.MeshStandardMaterial());\nholo.apply(mesh, { material: "${mat}", sizeMm: ${S.sizeMm}, settings: SETTINGS, look: "object" });`;
  return `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Holographic ${MAT_NAMES[mat]}</title>
<style>html,body{margin:0;height:100%;background:${S.scene.bg}}canvas{display:block;touch-action:none}</style>
<!-- Made in eternldraft Holo Foil Studio. Foil engine: holospot (MIT) — https://github.com/dmitrykurash/holospot -->
<script type="importmap">{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/",
  "holospot": "https://cdn.jsdelivr.net/gh/dmitrykurash/holospot@v0.1.0/dist/holo.js"
} }</script>
<script type="module">
import * as THREE from "three";
import { Holo, shotCamera, shotRotation } from "holospot";${S.obj === "model" ? '\nimport { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";' : ""}

const SETTINGS = ${st};
const SCENE = ${sc};

const renderer = new THREE.WebGLRenderer();
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
const holo = new Holo(renderer, { quality: "${S.scene.quality}" });
${make}
scene.add(mesh);
holo.setScene(SCENE);
const obj = holo.get(mesh);
await obj.ready;
const rest = shotRotation(obj.pose);
const frame = () => shotCamera(camera, obj, { aspect: innerWidth / innerHeight });
frame();

// tilt toward the pointer (±${S.motion.amp}°), eased
const target = { x: 0, y: 0 }, now = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  target.y = ((e.clientX / innerWidth) * 2 - 1) * ${S.motion.amp};
  target.x = ((e.clientY / innerHeight) * 2 - 1) * ${S.motion.amp};
});
renderer.setAnimationLoop(() => {
  now.x += (target.x - now.x) * 0.1; now.y += (target.y - now.y) * 0.1;
  mesh.rotation.set(rest.x + THREE.MathUtils.degToRad(now.x), rest.y + THREE.MathUtils.degToRad(now.y), rest.z);
  holo.render(scene, camera);
});
addEventListener("resize", () => { renderer.setSize(innerWidth, innerHeight); frame(); });
</script>
`;
}
function updateCode() {
  const out = $("#codeOut");
  if (codeTab === "html") out.textContent = embedHTML();
  else if (codeTab === "json") out.textContent = JSON.stringify(settingsBlob(), (k, v) => (typeof v === "string" && v.startsWith("data:") && v.length > 200 ? v.slice(0, 64) + "…(image data)" : v), 2);
}
$$(".tabs [data-code]").forEach((b) => b.addEventListener("click", () => {
  codeTab = b.dataset.code; $$(".tabs [data-code]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  $("#codeView").hidden = codeTab === "import"; $("#importView").hidden = codeTab !== "import"; updateCode();
}));
$("#codeCopy").addEventListener("click", () => copy(codeTab === "json" ? JSON.stringify(settingsBlob(), null, 2) : embedHTML(), codeTab === "json" ? "Settings copied" : "Embed page copied"));
$("#codeDl").addEventListener("click", () => download(new Blob([embedHTML()], { type: "text/html" }), fileBase() + ".html"));
$("#importBtn").addEventListener("click", () => {
  let j; try { j = JSON.parse($("#importIn").value); } catch { return toast("That isn’t valid JSON"); }
  if (j.eternldraftHolo && j.state) { S = deepMerge(DEF(), j.state); if (S.obj === "model") S.obj = "knot"; rebuild(); return toast("Settings applied"); }
  if (j.holoDev && j.material) {                                     // a Copy settings blob from holo.spot
    const m = j.material, vals = j.values || {};
    if (m === "emboss") { S.obj = "paper"; } else { if (["card", "paper"].includes(S.obj) && j.entity !== "card") S.obj = "sphere"; if (j.entity === "card") S.obj = "card"; S.mat = m; }
    S.tune[m] = Object.fromEntries(Object.entries(vals).filter(([k, v]) => k.startsWith(m + ".") && typeof v !== "object" && k !== "emboss.doc"));
    rebuild(); return toast("holo.spot look applied");
  }
  toast("Unrecognised settings format");
});

// ---------------------------------------------------------------- looks (curated starting points)
const LOOKS = {
  foil: { name: "Foil business card", obj: "paper", paper: { foil: "rainbow", profile: "round", stock: "cotton", colour: "#151513", sticker: "" }, scene: { preset: "studio", bg: "#0a0a09", ev: 0.5 } },
  gold: { name: "Gold on cream", obj: "paper", paper: { foil: "gold", profile: "bevel", stock: "felt", colour: "#f3f1ea", sticker: "" }, scene: { preset: "softbox", bg: "#e9e4da", ev: 0.3 } },
  silver: { name: "Silver on navy", obj: "paper", paper: { foil: "silver", profile: "dome", stock: "linen", colour: "#1d2b4a", sticker: "" }, scene: { preset: "desk", bg: "#0e1424", ev: 0.6 } },
  trading: { name: "Trading card", obj: "card", mat: "prism", card: { print: "frame", texture: "crosshatch", wear: 0.05 }, scene: { preset: "spot", bg: "#0a0a09", ev: 0.5 } },
  ice: { name: "Cracked ice", obj: "card", mat: "shatter", card: { print: "none", texture: "lines", wear: 0.1 }, scene: { preset: "raking", bg: "#111114", ev: 0.4 } },
  orb: { name: "Galaxy orb", obj: "sphere", mat: "nebula", scene: { preset: "dark", bg: "#05060c", ev: 0.7 } },
  chrome: { name: "Sparkle knot", obj: "knot", mat: "sparkle", scene: { preset: "office", bg: "#f5f5f7", ev: 0.2 } },
  hologram: { name: "Hologram", obj: "card", mat: "volume", subject: "eagle", card: { print: "none" }, scene: { preset: "dark", bg: "#050807", ev: 0.6 } },
  medal: { name: "Vortex badge", obj: "coin", mat: "vortex", scene: { preset: "strip", bg: "#0a0a09", ev: 0.5 } },
};
function applyLook(k) {
  const L = LOOKS[k]; if (!L) return;
  const { name, ...rest } = L;
  S = deepMerge(S, JSON.parse(JSON.stringify(rest)));
  if (S.obj !== "paper" && S.mat === "emboss") S.mat = "prism";
  S.look = k; delete S.tune[S.obj === "paper" ? "emboss" : S.mat];
  $$(".look").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.look === k)));
  rebuild(); toast(name);
}
$$(".look").forEach((b) => b.addEventListener("click", () => applyLook(b.dataset.look)));
$$(".look").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.look === S.look)));
// any manual change leaves the look
$("#panel").addEventListener("input", (e) => { if (S.look && !e.target.closest("#looks")) { S.look = ""; $$(".look").forEach((b) => b.setAttribute("aria-pressed", "false")); } });

// ⌘K commands and shortcuts for this tool
const { command, shortcut } = window.ED;
command({ t: "Export…", i: "⤓", k: "save download render", run: () => openExport() });
command({ t: "Export PNG still", i: "⤓", k: "export image render", run: () => openExport("png") });
command({ t: "Export WebM loop", i: "●", k: "export video web loop", run: () => openExport("webm") });
command({ t: "Export MP4 loop", i: "●", k: "export video instagram", run: () => openExport("mp4") });
command({ t: "Export GIF", i: "●", k: "export animated gif", run: () => openExport("gif") });
command({ t: "Export GLB 3D model", i: "◆", k: "export 3d blender spline", run: () => openExport("glb") });
command({ t: "Export PNG sequence", i: "▤", k: "zip frames after effects", run: () => openExport("seq") });
command({ t: "Upload your logo", i: "↑", k: "logo svg png 3d", run: () => logoPick.click() });
command({ t: "Copy embed page", i: "‹›", k: "code html three", run: () => $("#codeCopy").click() });
command({ t: "Random foil seed", i: "⚄", k: "shuffle variation", run: () => $("#randBtn").click() });
command({ t: "Reset view", i: "↺", k: "camera tilt rotate zoom", run: resetView });
Object.entries(LOOKS).forEach(([k, L]) => command({ t: "Look: " + L.name, i: "★", k: "preset style " + k, run: () => applyLook(k) }));
shortcut("Space", "Pause or play the foil preview"); shortcut("R", "Reset the view"); shortcut("E", "Export");
addEventListener("keydown", (e) => { if (!e.target.closest?.("input,select,textarea") && !e.metaKey && !e.ctrlKey && (e.key === "e" || e.key === "E") && !document.querySelector(".sheet-ovl")) openExport(); });

// ---------------------------------------------------------------- go
await defaultLogo();
syncUI(); layout(); build();
