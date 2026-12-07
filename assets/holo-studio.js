// Holo Foil Studio — eternldraft. Holographic materials by holospot (MIT, Dmitry Kurash).
import * as THREE from "three";
import { Holo, shotCamera, shotRotation, MATERIAL_PARAMS } from "holospot";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const { $, $$, toast, copy, download, dropZone, paintAll, stamp } = window.ED;
const D2R = THREE.MathUtils.degToRad;
const MAT_NAMES = { prism: "Prism Rainbow", shatter: "Gold Shatter", nebula: "Nebula Glitter", sparkle: "Sky Sparkle", vortex: "Gilded Vortex", volume: "Volume Hologram", emboss: "Foil Emboss" };
const OBJ_NAMES = { card: "Card · 63 × 88 mm", paper: "Paper card · 63 × 88 mm", coin: "Badge", sphere: "Sphere", torus: "Torus", knot: "Knot", box: "Rounded box", model: "Your model" };
const STORE = "ed-holo-v1";

// ---------------------------------------------------------------- state
const DEF = () => ({
  obj: "paper", mat: "prism", subject: "eagle", sizeMm: 120,
  paper: { logo: "", foil: "rainbow", profile: "round", width: 38, height: 350, y: 44, stock: "cotton", colour: "#151513", sticker: "", print: "" },
  card: { print: "none", texture: "crosshatch", wear: 0.05, back: "#22304a" },
  scene: { preset: "studio", bg: "#0a0a09", ev: 0.5, grain: 0.08, glare: 0.03, dof: false, quality: "medium" },
  motion: { mode: "pointer", amp: 18, loop: 6 },
  tune: {},
  ratio: "fill",
});
let S = DEF();
try { const saved = JSON.parse(localStorage.getItem(STORE) || "null"); if (saved) S = deepMerge(DEF(), saved); } catch {}
if (S.obj === "model") S.obj = "knot";                         // a model file is not kept between visits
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
  }
}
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
}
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
frameEl.addEventListener("pointermove", (e) => {
  const r = frameEl.getBoundingClientRect();
  ptr.tx = ((e.clientY - r.top) / r.height) * 2 - 1;
  ptr.ty = ((e.clientX - r.left) / r.width) * 2 - 1;
  ptr.over = true;
});
frameEl.addEventListener("pointerleave", () => { ptr.over = false; ptr.tx = ptr.ty = 0; });
function poseAt(t) {
  const m = S.motion, a = m.amp, w = (Math.PI * 2 * t) / m.loop;
  switch (m.mode) {
    case "sway": return [a * 0.45 * Math.sin(w * 2) , a * Math.sin(w)];
    case "turn": return [a * 0.25 * Math.sin(w), (360 * t) / m.loop];
    case "still": return [0, 0];
    default: return [ptr.x * a, ptr.y * a];
  }
}
function applyPose(t) {
  if (!cur) return;
  const [rx, ry] = poseAt(t), r = cur.rest;
  cur.mesh.rotation.set(r.x + D2R(rx), r.y + D2R(ry), r.z, "XYZ");
}

// ---------------------------------------------------------------- loop
let paused = false, busy = false, clock0 = performance.now(), fpsN = 0, fpsT = performance.now();
renderer.setAnimationLoop(() => {
  if (busy || !cur) return;
  const now = performance.now();
  if (!paused) {
    ptr.x += (ptr.tx - ptr.x) * 0.1; ptr.y += (ptr.ty - ptr.y) * 0.1;
    applyPose((now - clock0) / 1000);
  }
  holo.render(scene, camera);
  fpsN++;
  if (now - fpsT > 1000) { $("#annFps").textContent = Math.round((fpsN * 1000) / (now - fpsT)) + " fps"; fpsN = 0; fpsT = now; }
});
addEventListener("keydown", (e) => {
  if (e.target.closest("input,select,textarea")) return;
  if (e.code === "Space") { e.preventDefault(); paused = !paused; toast(paused ? "Paused" : "Playing"); }
  if (e.key === "r" || e.key === "R") { clock0 = performance.now(); ptr.tx = ptr.ty = 0; frameCam(); }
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
  $("#glbDrop").classList.toggle("show", S.obj === "model");
  const set = (id, v) => { const el = $("#" + id); if (el) el.value = v; };
  set("subject", S.subject); set("sizeMm", S.sizeMm);
  const p = S.paper; set("foil", p.foil); set("profile", p.profile); set("lw", p.width); set("lh", p.height); set("ly", p.y); set("stock", p.stock); set("paper", p.colour); set("sticker", p.sticker);
  const c = S.card; set("print", c.print); set("texture", c.texture); set("wear", c.wear); set("back", c.back);
  const s = S.scene; set("bg", s.bg); set("ev", s.ev); set("grain", s.grain); set("glare", s.glare); set("dof", s.dof ? "1" : "0"); set("quality", s.quality);
  set("amp", S.motion.amp); set("loop", S.motion.loop);
  $("#logoImg").src = p.logo || DEFAULT_LOGO || "/logo.svg";
  $("#printClear").hidden = !p.print;
  outputs(); paintAll();
}
function outputs() {
  const o = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
  o("sizeV", S.sizeMm + "mm"); o("lwV", S.paper.width + "mm"); o("lhV", S.paper.height + "µm"); o("lyV", S.paper.y + "mm");
  o("wearV", (+S.card.wear).toFixed(2)); o("evV", (S.scene.ev >= 0 ? "+" : "") + (+S.scene.ev).toFixed(2)); o("grainV", (+S.scene.grain).toFixed(2)); o("glareV", (+S.scene.glare).toFixed(3));
  o("ampV", S.motion.amp + "°"); o("loopV", (+S.motion.loop).toFixed(1) + "s");
}

// ---------------------------------------------------------------- UI: events
const rebuild = () => { save(); syncUI(); build(); };
const live = () => { save(); outputs(); if (!cur) return; if (S.obj === "paper") cur.obj.set(matSettings()); holo.setScene(sceneSettings()); updateCode(); };
let liveT; const liveSoon = () => { outputs(); clearTimeout(liveT); liveT = setTimeout(live, 120); };

$$(".obj").forEach((b) => b.addEventListener("click", () => {
  const o = b.dataset.obj; if (o === S.obj) return;
  if (o === "model" && !modelGroup) { S.obj = "model"; syncUI(); $("#glbDrop").click(); return; }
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
dropZone($("#glbDrop"), ".glb,.gltf,model/gltf-binary,model/gltf+json", async (f) => {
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
});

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

// ---------------------------------------------------------------- export helpers
async function withSize(W, H, fn) {
  busy = true;
  const pr = renderer.getPixelRatio(), sz = renderer.getSize(new THREE.Vector2());
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); frameCam(W / H);
  try { return await fn(); }
  finally { renderer.setPixelRatio(pr); renderer.setSize(sz.x, sz.y, false); frameCam(sz.x / sz.y); busy = false; }
}
const outDims = (long) => { const a = renderer.domElement.width / renderer.domElement.height; return a >= 1 ? [long, Math.round(long / a / 2) * 2] : [Math.round((long * a) / 2) * 2, long]; };
const toBlob = (type = "image/png") => new Promise((r) => renderer.domElement.toBlob(r, type));
const frameIdle = () => new Promise((r) => setTimeout(r, 0));
function drawFrame(t, still) { applyPose(t); holo.render(scene, camera, { time: t, dt: 1 / 30, still }); }
const msg = (t) => { $("#expMsg").textContent = t; };
const fileBase = () => `eternldraft-holo-${S.obj === "paper" ? "emboss" : S.mat}-${stamp()}`;

$("#pngBtn").addEventListener("click", async () => {
  if (!cur || busy) return;
  const [W, H] = outDims(+$("#outSize").value), t = (performance.now() - clock0) / 1000;
  msg(`Rendering ${W} × ${H}…`);
  try {
    const blob = await withSize(W, H, async () => { for (let i = 0; i < 3; i++) { drawFrame(t, true); await frameIdle(); } drawFrame(t, true); return toBlob(); });
    download(blob, fileBase() + ".png"); msg(`Saved PNG · ${W} × ${H}`);
  } catch (err) { console.error(err); msg("PNG export failed: " + err.message); }
});

function pickMime() {
  const c = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return c.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
}
$("#vidBtn").addEventListener("click", async () => {
  if (!cur || busy) return;
  const mime = pickMime(); if (!mime) return toast("This browser can’t record canvas video — use the PNG sequence");
  if (S.motion.mode === "pointer" || S.motion.mode === "still") { S.motion.mode = "sway"; press("#motion .chip", "mo", "sway"); save(); toast("Switched motion to Sway loop for the recording"); }
  const [W, H] = outDims(+$("#vidRes").value), L = S.motion.loop, rec = $("#rec");
  msg(`Recording ${W} × ${H} · ${L}s…`); rec.hidden = false;
  try {
    const blob = await withSize(W, H, () => new Promise((resolve, reject) => {
      const stream = renderer.domElement.captureStream(30), chunks = [];
      const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: W * H * 30 * 0.25 });
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      mr.onstop = () => resolve(new Blob(chunks, { type: mime.split(";")[0] }));
      mr.onerror = (e) => reject(e.error || e);
      let t0 = 0;
      const step = (ms) => {
        if (!t0) { t0 = ms; mr.start(250); }
        const t = (ms - t0) / 1000;
        if (t >= L) { drawFrame(L, false); mr.stop(); stream.getTracks().forEach((k) => k.stop()); return; }
        drawFrame(t, false); rec.textContent = `Recording ${t.toFixed(1)}s / ${L}s`; requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
    const ext = blob.type.includes("mp4") ? "mp4" : "webm";
    download(blob, fileBase() + "." + ext); msg(`Saved ${ext.toUpperCase()} · ${W} × ${H} · ${L}s`);
  } catch (err) { console.error(err); msg("Recording failed: " + (err.message || err)); }
  finally { rec.hidden = true; clock0 = performance.now(); }
});

$("#seqBtn").addEventListener("click", async () => {
  if (!cur || busy) return;
  if (S.motion.mode === "pointer" || S.motion.mode === "still") { S.motion.mode = "sway"; press("#motion .chip", "mo", "sway"); save(); }
  const [W, H] = outDims(+$("#vidRes").value), N = Math.round(S.motion.loop * 30), files = [];
  try {
    await withSize(W, H, async () => {
      for (let i = 0; i < N; i++) {
        drawFrame(i / 30, false);
        const b = await toBlob();
        files.push({ name: `frame_${String(i).padStart(4, "0")}.png`, data: new Uint8Array(await b.arrayBuffer()) });
        msg(`Rendering frame ${i + 1} / ${N}`); await frameIdle();
      }
    });
    msg("Packing ZIP…"); await frameIdle();
    download(makeZip(files), fileBase() + `-${W}x${H}-30fps.zip`); msg(`Saved ${N} frames · ${W} × ${H} · 30 fps`);
  } catch (err) { console.error(err); msg("Sequence export failed: " + (err.message || err)); }
  finally { clock0 = performance.now(); }
});

// minimal store-only ZIP writer
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) {
  const parts = [], central = []; let off = 0; const enc = new TextEncoder();
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name); off += 30 + name.length + f.data.length;
  }
  const csize = central.reduce((s, b) => s + (b.byteLength ?? b.length), 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: "application/zip" });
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
command({ t: "Save PNG still", i: "⤓", k: "export image render", run: () => $("#pngBtn").click() });
command({ t: "Record video loop", i: "●", k: "export mp4 webm video", run: () => $("#vidBtn").click() });
command({ t: "Export PNG sequence", i: "▤", k: "zip frames after effects", run: () => $("#seqBtn").click() });
command({ t: "Copy embed page", i: "‹›", k: "code html three", run: () => $("#codeCopy").click() });
command({ t: "Random foil seed", i: "⚄", k: "shuffle variation", run: () => $("#randBtn").click() });
command({ t: "Reset view", i: "↺", k: "camera tilt", run: () => { clock0 = performance.now(); ptr.tx = ptr.ty = 0; frameCam(); } });
Object.entries(LOOKS).forEach(([k, L]) => command({ t: "Look: " + L.name, i: "★", k: "preset style " + k, run: () => applyLook(k) }));
shortcut("Space", "Pause or play the foil preview"); shortcut("R", "Reset the view");

// ---------------------------------------------------------------- go
await defaultLogo();
syncUI(); layout(); build();
