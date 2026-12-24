// Mockup Studio — eternldraft. Drop a design and see it on phones, laptops, posters, cards, mugs and more in real 3D.
// Export transparent PNG (up to 4K), turntable / scroll videos (WebM with alpha, MP4, GIF) and a ZIP of every mockup.
// Everything renders with three.js on this device; nothing is uploaded.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import * as X from "/assets/kit/export.js";
import { get as sget, set as sset, del as sdel } from "/assets/kit/store.js";

const { $, $$, toast, download, dropZone, command, shortcut } = window.ED;
const KEY = "ed-mockup-v1", TAU = Math.PI * 2, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const easeOut = (x) => 1 - (1 - x) ** 3;

// ------------------------------------------------------------------ state
const DEF = { device: "phone", finish: "black", custom: "#c2410c", fit: "cover", bg: "studio", bg1: "#f5f5f7", bg2: "#d2d2da", light: "studio", shadow: 0.38, lens: "normal", cam: null, anim: "turntable", dur: 6, size: "1600x1200" };
let S = { ...DEF };
try { S = { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const size = () => S.size.split("x").map(Number);

const FINISH = {
  black: { c: "#1d1d1f", m: 0.55, r: 0.32, label: "Midnight" }, silver: { c: "#d4d4d8", m: 0.9, r: 0.26, label: "Silver" },
  white: { c: "#f2f2f0", m: 0.05, r: 0.45, label: "White" }, gold: { c: "#e2c9a2", m: 0.9, r: 0.28, label: "Gold" },
  blue: { c: "#2e3c57", m: 0.6, r: 0.32, label: "Deep blue" }, custom: { c: null, m: 0.3, r: 0.42, label: "Custom" },
};
const LENS = { wide: 46, normal: 30, tele: 17, flat: 7 };
const BGS = { studio: ["#f7f7f9", "#d6d6de"], dark: ["#2e2e33", "#0b0b0d"] };
const LIGHTS = {
  studio: { env: 0.9, key: 1.7, dir: [-0.55, 0.9, 0.6], col: "#ffffff" }, soft: { env: 1.25, key: 0.8, dir: [0, 1, 0.35], col: "#ffffff" },
  dramatic: { env: 0.3, key: 3.2, dir: [-1, 0.55, 0.25], col: "#ffffff" }, sunset: { env: 0.55, key: 2.6, dir: [1, 0.35, 0.6], col: "#ffbe8a" },
};
const CAMS = { front: { az: 0, el: 0.06 }, left: { az: -0.62, el: 0.24 }, right: { az: 0.62, el: 0.24 }, high: { az: -0.35, el: 0.78 }, top: { az: 0, el: 1.45 }, hero: { az: -0.42, el: -0.04 } };

// ------------------------------------------------------------------ renderer & scene
const cv = $("#cv"), frame = $("#mframe");
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); }
catch (e) { $("#glErr").hidden = false; throw e; }
renderer.setPixelRatio(1); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(30, 4 / 3, 0.01, 200);
const key = new THREE.DirectionalLight(0xffffff, 2); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; scene.add(key, key.target);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.3 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.3 })); wall.receiveShadow = true; scene.add(wall);
const pivot = new THREE.Group(); scene.add(pivot);
const blobTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(0.5, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.3 })); blob.rotation.x = -Math.PI / 2; blob.renderOrder = -1; scene.add(blob);

// shared materials (finish changes recolour them without a rebuild)
const M = {
  body: new THREE.MeshStandardMaterial(), matte: new THREE.MeshStandardMaterial({ metalness: 0 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.08, metalness: 0.2 }), black: new THREE.MeshBasicMaterial({ color: 0x000000 }),
  lens: new THREE.MeshStandardMaterial({ color: 0x0b0b10, roughness: 0.05, metalness: 0.6 }), keys: new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.75 }),
  paper: new THREE.MeshStandardMaterial({ color: 0xfafaf7, roughness: 0.85 }), pages: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.95 }),
  ceramic: new THREE.MeshStandardMaterial({ color: 0xfbfbfb, roughness: 0.28 }), inner: new THREE.MeshStandardMaterial({ color: 0xe9e9e9, roughness: 0.35, side: THREE.BackSide }),
  fabric: new THREE.MeshStandardMaterial({ color: 0xe4d8be, roughness: 0.95 }), steel: new THREE.MeshStandardMaterial({ color: 0x8e8e93, roughness: 0.4, metalness: 0.8 }),
};
const SHARED = new Set(Object.values(M));
function applyFinish() {
  const f = FINISH[S.finish] || FINISH.black, col = f.c || S.custom;
  M.body.color.set(col); M.body.metalness = f.m; M.body.roughness = f.r; M.matte.color.set(col); M.matte.roughness = 0.62;
}

// ------------------------------------------------------------------ geometry helpers
function rrShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.max(0.0001, Math.min(r, w / 2, h / 2));
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s;
}
function rrGeo(w, h, r) {
  const g = new THREE.ShapeGeometry(rrShape(w, h, r), 12), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  return g;
}
/** rounded slab: rounded rectangle in plan, bevelled edges, centred on z */
function slab(w, h, d, r, b = Math.min(d * 0.45, 0.02)) {
  const g = new THREE.ExtrudeGeometry(rrShape(w - 2 * b, h - 2 * b, Math.max(0.001, r - b)), { depth: Math.max(0.0005, d - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 14 });
  g.translate(0, 0, -(d - 2 * b) / 2); g.computeVertexNormals(); return g;
}
const mesh = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

// ------------------------------------------------------------------ the design and its "slots" (screens / printed areas)
let design = null, designName = "mockup", slots = [];
const sample = (() => {
  const c = document.createElement("canvas"); c.width = 1200; c.height = 1600; const x = c.getContext("2d");
  const g = x.createLinearGradient(0, 0, 1200, 1600); g.addColorStop(0, "#0a84ff"); g.addColorStop(0.55, "#5e5ce6"); g.addColorStop(1, "#ff375f"); x.fillStyle = g; x.fillRect(0, 0, 1200, 1600);
  for (const [cx, cy, r, col] of [[220, 300, 420, "rgba(255,214,10,.35)"], [1000, 1300, 520, "rgba(48,209,88,.28)"]]) { const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, col); rg.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = rg; x.fillRect(0, 0, 1200, 1600); }
  x.fillStyle = "rgba(255,255,255,.18)"; for (let i = 0; i < 3; i++) { x.beginPath(); x.roundRect(110, 1040 + i * 120, 980 - i * 220, 64, 32); x.fill(); }
  x.fillStyle = "#fff"; x.textAlign = "center"; x.font = "700 128px -apple-system, system-ui, 'Segoe UI', sans-serif"; x.fillText("Your design", 600, 770);
  x.globalAlpha = 0.85; x.font = "500 54px -apple-system, system-ui, 'Segoe UI', sans-serif"; x.fillText("Drop an image to begin", 600, 860); return c;
})();
function makeSlot(w, h, { screen = false, clear = false, fit = null, res = 2048 } = {}) {
  const k = res / Math.max(w, h), c = document.createElement("canvas"); c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mat = screen ? new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, roughness: 0.22, metalness: 0, envMapIntensity: 0.12 })
    : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, transparent: clear, alphaTest: clear ? 0.02 : 0 });
  const slot = { c, tex, mat, w, h, screen, clear, fit, scroll: -1 }; slots.push(slot); return slot;
}
const screenMesh = (w, h, r, opts) => { const s = makeSlot(w, h, opts); return [new THREE.Mesh(rrGeo(w, h, r), s.mat), s]; };
function paint(slot, scroll = 0) {
  const { c } = slot, x = c.getContext("2d"), cw = c.width, ch = c.height, img = design || sample, fit = slot.fit || S.fit;
  x.clearRect(0, 0, cw, ch); if (!slot.clear) { x.fillStyle = slot.screen ? "#000" : "#fff"; x.fillRect(0, 0, cw, ch); }
  const iw = img.width, ih = img.height;
  if (fit === "stretch") x.drawImage(img, 0, 0, cw, ch);
  else {
    const k = fit === "cover" ? Math.max(cw / iw, ch / ih) : Math.min(cw / iw, ch / ih) * (slot.screen ? 1 : 0.86), dw = iw * k, dh = ih * k;
    let dy = (ch - dh) / 2; if (fit === "cover" && dh > ch * 1.25) dy = -(dh - ch) * scroll; // long screenshot: top-aligned, scrollable
    x.drawImage(img, (cw - dw) / 2, dy, dw, dh);
  }
  slot.scroll = scroll; slot.tex.needsUpdate = true;
}
const tall = () => { const img = design || sample; return slots.some((s) => (s.fit || S.fit) === "cover" && (img.height / img.width) * (s.c.width / s.c.height) > 1.25); };

// ------------------------------------------------------------------ mockups
const DEVICES = {
  phone: { name: "Phone", cam: { az: -0.5, el: 0.16 }, build() {
    const g = new THREE.Group(), W = 0.76, H = 1.6, D = 0.085;
    g.add(mesh(slab(W, H, D, 0.12, 0.03), M.body), mesh(rrGeo(W - 0.024, H - 0.024, 0.108), M.glass, 0, 0, D / 2 + 0.0008));
    const [sc] = screenMesh(W - 0.068, H - 0.068, 0.088, { screen: true }); sc.position.z = D / 2 + 0.0016; g.add(sc);
    g.add(mesh(rrGeo(0.2, 0.056, 0.028), M.black, 0, H / 2 - 0.085, D / 2 + 0.0024));
    const bump = mesh(slab(0.31, 0.31, 0.03, 0.07, 0.01), M.body, -W / 2 + 0.2, H / 2 - 0.2, -D / 2 - 0.012); g.add(bump);
    for (const [lx, ly] of [[-0.065, 0.065], [0.065, 0], [-0.065, -0.065]]) { const l = mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.024, 28), M.lens, bump.position.x + lx, bump.position.y + ly, -D / 2 - 0.03); l.rotation.x = Math.PI / 2; g.add(l); }
    for (const [y, h] of [[0.42, 0.11], [0.26, 0.16], [0.07, 0.16]]) g.add(mesh(new THREE.BoxGeometry(0.012, h, 0.03), M.body, -W / 2 - 0.004, y, 0));
    g.add(mesh(new THREE.BoxGeometry(0.012, 0.24, 0.03), M.body, W / 2 + 0.004, 0.3, 0));
    return g;
  } },
  tablet: { name: "Tablet", cam: { az: -0.5, el: 0.2 }, build() {
    const g = new THREE.Group(), W = 1.66, H = 1.2, D = 0.055;
    g.add(mesh(slab(W, H, D, 0.1, 0.02), M.body), mesh(rrGeo(W - 0.02, H - 0.02, 0.09), M.glass, 0, 0, D / 2 + 0.0008));
    const [sc] = screenMesh(W - 0.1, H - 0.1, 0.05, { screen: true }); sc.position.z = D / 2 + 0.0016; g.add(sc);
    const cam = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 20), M.lens, -W / 2 + 0.11, H / 2 - 0.11, -D / 2 - 0.004); cam.rotation.x = Math.PI / 2; g.add(cam);
    return g;
  } },
  laptop: { name: "Laptop", cam: { az: -0.55, el: 0.3 }, build() {
    const g = new THREE.Group(), W = 2.2, Dp = 1.5, T = 0.055;
    const base = mesh(slab(W, Dp, T, 0.07, 0.02), M.body); base.rotation.x = -Math.PI / 2; base.position.y = T / 2; g.add(base);
    const kb = mesh(rrGeo(1.92, 0.72, 0.03), M.keys, 0, T + 0.0008, -0.14); kb.rotation.x = -Math.PI / 2; g.add(kb);
    const pad = mesh(rrGeo(0.74, 0.44, 0.04), M.glass, 0, T + 0.0008, 0.44); pad.rotation.x = -Math.PI / 2; pad.material = M.matte; g.add(pad);
    const hinge = new THREE.Group(); hinge.position.set(0, T, -Dp / 2 + 0.02); hinge.rotation.x = -0.2; g.add(hinge);
    const LH = 1.44, LT = 0.035; hinge.add(mesh(slab(W, LH, LT, 0.07, 0.012), M.body, 0, LH / 2, 0), mesh(rrGeo(W - 0.03, LH - 0.03, 0.06), M.glass, 0, LH / 2, LT / 2 + 0.0008));
    const [sc] = screenMesh(2.06, 1.29, 0.025, { screen: true }); sc.position.set(0, LH / 2 + 0.03, LT / 2 + 0.0016); hinge.add(sc);
    return g;
  } },
  monitor: { name: "Desktop", cam: { az: -0.45, el: 0.14 }, build() {
    const g = new THREE.Group(), W = 2.4, H = 1.4, D = 0.05, cy = 1.32;
    g.add(mesh(slab(W, H, D, 0.035, 0.012), M.body, 0, cy, 0), mesh(rrGeo(W - 0.02, H - 0.02, 0.03), M.glass, 0, cy, D / 2 + 0.0008));
    const [sc] = screenMesh(2.32, 1.305, 0.01, { screen: true }); sc.position.set(0, cy + 0.02, D / 2 + 0.0016); g.add(sc);
    const neck = mesh(new THREE.BoxGeometry(0.24, 1.0, 0.05), M.body, 0, 0.62, -0.17); neck.rotation.x = -0.15; g.add(neck);
    const foot = mesh(slab(0.82, 0.56, 0.03, 0.06, 0.01), M.body, 0, 0.015, -0.1); foot.rotation.x = -Math.PI / 2; g.add(foot);
    return g;
  } },
  watch: { name: "Watch", cam: { az: -0.45, el: 0.2 }, build() {
    const g = new THREE.Group(), W = 0.86, H = 1.02, D = 0.26;
    g.add(mesh(slab(W, H, D, 0.22, 0.06), M.body), mesh(rrGeo(W - 0.04, H - 0.04, 0.2), M.glass, 0, 0, D / 2 + 0.0008));
    const [sc] = screenMesh(W - 0.12, H - 0.12, 0.16, { screen: true }); sc.position.z = D / 2 + 0.0016; g.add(sc);
    const crown = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 24), M.body, W / 2 + 0.03, 0.18, 0); crown.rotation.z = Math.PI / 2; g.add(crown);
    // looped strap: an arc band from the top of the case, round the back, to the bottom
    const cx = 0.42, Ro = 0.66, Ri = 0.6, a = Math.PI - Math.atan2(H / 2 - 0.08, cx - 0.04), sw = 0.6, sh = new THREE.Shape();
    sh.absarc(cx, 0, Ro, -a, a, false); sh.lineTo(cx + Ri * Math.cos(a), Ri * Math.sin(a)); sh.absarc(cx, 0, Ri, a, -a, true);
    const sg = new THREE.ExtrudeGeometry(sh, { depth: sw, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 48 }); sg.translate(0, 0, -sw / 2);
    const strap = mesh(sg, M.matte, 0, 0, 0); strap.rotation.y = Math.PI / 2; g.add(strap);
    return g;
  } },
  duo: { name: "Laptop + phone", cam: { az: -0.42, el: 0.26 }, build() {
    const g = new THREE.Group(), lap = DEVICES.laptop.build(), ph = DEVICES.phone.build();
    lap.position.x = -0.35; ph.scale.setScalar(0.62); ph.position.set(1.18, 0.52, 0.55); ph.rotation.set(-0.08, -0.38, 0); g.add(lap, ph); return g;
  } },
  poster: { name: "Framed poster", cam: { az: -0.35, el: 0.06 }, wall: true, build() {
    const g = new THREE.Group(), W = 1.3, H = 1.85, D = 0.06;
    g.add(mesh(slab(W, H, D, 0.006, 0.006), M.matte), mesh(new THREE.PlaneGeometry(W - 0.1, H - 0.1), M.paper, 0, 0, D / 2 + 0.001));
    const [p] = screenMesh(W - 0.32, H - 0.36, 0.001); p.position.z = D / 2 + 0.002; g.add(p);
    return g;
  } },
  cards: { name: "Business cards", cam: { az: -0.25, el: 0.95 }, build() {
    const g = new THREE.Group(), W = 1.75, H = 1.0, T = 0.014;
    const back = new THREE.Group(); back.add(mesh(slab(W, H, T, 0.04, 0.003), M.matte)); const [logo] = screenMesh(0.62, 0.62, 0.001, { clear: true, fit: "contain" }); logo.position.z = T / 2 + 0.001; back.add(logo);
    back.rotation.set(-Math.PI / 2, 0, 0.32); back.position.set(-0.32, T / 2, -0.28); g.add(back);
    const front = new THREE.Group(); front.add(mesh(slab(W, H, T, 0.04, 0.003), M.paper)); const [f] = screenMesh(W - 0.008, H - 0.008, 0.036); f.position.z = T / 2 + 0.001; front.add(f);
    front.rotation.set(-Math.PI / 2, 0, -0.12); front.position.set(0.26, T * 1.5 + 0.004, 0.2); g.add(front);
    return g;
  } },
  mug: { name: "Mug", cam: { az: -0.2, el: 0.22 }, build() {
    const g = new THREE.Group(), R = 0.42, H = 1.0;
    g.add(mesh(new THREE.CylinderGeometry(R, R * 0.97, H, 72, 1, true), M.ceramic, 0, H / 2, 0), mesh(new THREE.CylinderGeometry(R - 0.03, R - 0.04, H - 0.02, 72, 1, true), M.inner, 0, H / 2 + 0.01, 0));
    g.add(mesh(new THREE.CircleGeometry(R * 0.97, 72).rotateX(-Math.PI / 2), M.ceramic, 0, 0.001, 0), mesh(new THREE.CircleGeometry(R - 0.04, 72).rotateX(-Math.PI / 2), M.inner, 0, 0.04, 0));
    const rim = mesh(new THREE.TorusGeometry(R - 0.015, 0.016, 12, 72), M.ceramic, 0, H, 0); rim.rotation.x = Math.PI / 2; g.add(rim);
    const handle = mesh(new THREE.TorusGeometry(0.22, 0.05, 18, 40, Math.PI * 1.15), M.ceramic, -R - 0.06, H * 0.52, 0); handle.rotation.z = Math.PI / 2 + 0.43; g.add(handle);
    const s = makeSlot(R * 2.4, 0.66), print = mesh(new THREE.CylinderGeometry(R + 0.002, R * 0.97 + 0.002, 0.66, 64, 1, true, -1.2, 2.4), s.mat, 0, H * 0.5, 0); s.mat.side = THREE.FrontSide; g.add(print);
    return g;
  } },
  book: { name: "Book", cam: { az: -0.55, el: 0.22 }, build() {
    const g = new THREE.Group(), W = 1.2, H = 1.7, D = 0.2, s = makeSlot(W, H);
    g.add(new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [M.pages, M.matte, M.pages, M.pages, s.mat, M.matte]));
    g.add(mesh(new THREE.BoxGeometry(0.02, H + 0.01, D + 0.012), M.matte, -W / 2 - 0.004, 0, 0)); return g;
  } },
  box: { name: "Product box", cam: { az: -0.6, el: 0.3 }, build() {
    const g = new THREE.Group(), W = 1.0, H = 1.4, D = 0.55, s = makeSlot(W, H), top = makeSlot(W, D, { clear: false, fit: "contain" });
    g.add(new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [M.matte, M.matte, top.mat, M.matte, s.mat, M.matte])); return g;
  } },
  tote: { name: "Tote bag", cam: { az: -0.3, el: 0.12 }, build() {
    const g = new THREE.Group(), W = 1.3, H = 1.42;
    g.add(mesh(slab(W, H, 0.05, 0.02, 0.012), M.fabric));
    const [p] = screenMesh(0.86, 0.86, 0.001, { clear: true, fit: "contain" }); p.position.set(0, -0.08, 0.026); g.add(p);
    for (const x of [-0.3, 0.3]) { const h = mesh(new THREE.TorusGeometry(0.2, 0.016, 10, 36, Math.PI), M.fabric, x, H / 2 - 0.01, 0); h.scale.y = 1.6; g.add(h); }
    return g;
  } },
  billboard: { name: "Billboard", cam: { az: -0.5, el: 0.1 }, build() {
    const g = new THREE.Group(), W = 3.3, H = 1.65, cy = 2.25;
    g.add(mesh(new THREE.BoxGeometry(W, H, 0.12), M.matte, 0, cy, 0));
    const [p] = screenMesh(W - 0.16, H - 0.16, 0.001); p.position.set(0, cy, 0.0605); g.add(p);
    for (const x of [-0.9, 0.9]) g.add(mesh(new THREE.BoxGeometry(0.14, cy - H / 2 + 0.05, 0.14), M.steel, x, (cy - H / 2) / 2, -0.12));
    g.add(mesh(new THREE.BoxGeometry(W, 0.05, 0.35), M.steel, 0, cy - H / 2 - 0.05, 0.05)); return g;
  } },
};
const ORDER = Object.keys(DEVICES);

let cur = null;
function disposeTree(o) { o.traverse((m) => { if (!m.isMesh) return; m.geometry.dispose(); (Array.isArray(m.material) ? m.material : [m.material]).forEach((mt) => { if (!SHARED.has(mt)) { mt.map?.dispose(); mt.emissiveMap?.dispose(); mt.dispose(); } }); }); }
function build(id = S.device) {
  if (cur) { pivot.remove(cur.g); disposeTree(cur.g); }
  slots = []; const D = DEVICES[id] || DEVICES.phone, g = D.build();
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  g.position.set(-c.x, -c.y, -c.z); pivot.position.set(0, sz.y / 2, 0); pivot.rotation.set(0, 0, 0); pivot.add(g);
  const r = sz.length() / 2;
  cur = { id, g, size: sz, r, center: new THREE.Vector3(0, sz.y / 2, 0), wall: !!D.wall };
  floor.scale.setScalar(r * 30); floor.visible = !cur.wall;
  wall.visible = cur.wall; wall.scale.setScalar(r * 30); wall.position.set(0, sz.y / 2, -sz.z / 2 - 0.004);
  blob.visible = !cur.wall; blob.scale.set(sz.x * 1.25, sz.z * 1.25 + 0.08, 1); blob.position.y = 0.0015;
  slots.forEach((s) => paint(s)); lights(); dirty = true;
}
function lights() {
  if (!cur) return; const L = LIGHTS[S.light] || LIGHTS.studio, r = cur.r;
  scene.environmentIntensity = L.env; key.intensity = L.key; key.color.set(L.col);
  const d = new THREE.Vector3(...L.dir).normalize(); key.position.copy(cur.center).addScaledVector(d, r * 4); key.target.position.copy(cur.center);
  const sc = key.shadow.camera; sc.left = sc.bottom = -r * 1.6; sc.right = sc.top = r * 1.6; sc.near = 0.05; sc.far = r * 10; sc.updateProjectionMatrix();
  floor.material.opacity = wall.material.opacity = S.shadow; blob.material.opacity = S.shadow * 0.75; dirty = true;
}
let bgTex = null;
function background() {
  bgTex?.dispose(); bgTex = null; frame.classList.toggle("checker", S.bg === "none");
  if (S.bg === "none") { scene.background = null; renderer.setClearColor(0x000000, 0); }
  else if (S.bg === "solid") scene.background = new THREE.Color(S.bg1);
  else {
    const [a, b] = S.bg === "gradient" ? [S.bg1, S.bg2] : BGS[S.bg] || BGS.studio, c = document.createElement("canvas"); c.width = c.height = 512;
    const x = c.getContext("2d"), g = x.createRadialGradient(256, 210, 20, 256, 256, 400); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    bgTex = new THREE.CanvasTexture(c); bgTex.colorSpace = THREE.SRGBColorSpace; scene.background = bgTex;
  }
  dirty = true;
}

// ------------------------------------------------------------------ camera, animation, render
let thumbId = null;
const camOf = () => (thumbId ? DEVICES[thumbId].cam : S.cam || DEVICES[S.device].cam);
function place(az, el, zoom, W, H) {
  const fov = LENS[S.lens] || 30, v = THREE.MathUtils.degToRad(fov), aspect = W / H, hf = 2 * Math.atan(Math.tan(v / 2) * aspect), f = Math.min(v, hf);
  const dist = (cur.r * 1.02) / Math.sin(f / 2) / zoom, t = cur.center;
  camera.fov = fov; camera.aspect = aspect; camera.position.set(t.x + Math.sin(az) * Math.cos(el) * dist, t.y + Math.sin(el) * dist, t.z + Math.cos(az) * Math.cos(el) * dist);
  camera.near = Math.max(0.01, dist - cur.r * 3); camera.far = dist + cur.r * 6; camera.up.set(0, 1, 0); camera.lookAt(t); camera.updateProjectionMatrix();
}
function pose(t) {
  const still = thumbId || S.anim === "none", p = still ? 0 : (t / S.dur) % 1, c = camOf(); let ry = 0, rx = 0, y = 0, az = c.az, el = c.el, zoom = c.zoom || 1, scroll = 0;
  if (!still) switch (S.anim) {
    case "turntable": ry = TAU * p; break;
    case "sway": ry = Math.sin(TAU * p) * 0.5; break;
    case "float": y = Math.sin(TAU * p) * cur.size.y * 0.035; ry = Math.sin(TAU * p) * 0.2; rx = Math.cos(TAU * p) * 0.05; break;
    case "reveal": { const k = easeOut(clamp(p / 0.7)); az -= 1.1 * (1 - k); el += 0.22 * (1 - k); zoom *= 0.7 + 0.3 * k; break; }
    case "scroll": scroll = 0.5 - 0.5 * Math.cos(TAU * p); break;
  }
  return { ry, rx, y, az, el, zoom, scroll };
}
function renderAt(t, W, H) {
  const P = pose(t);
  pivot.rotation.set(P.rx, P.ry, 0); pivot.position.y = cur.size.y / 2 + P.y;
  for (const s of slots) if (s.screen && Math.abs(s.scroll - P.scroll) > 1e-4) paint(s, P.scroll);
  place(P.az, P.el, P.zoom, W, H); renderer.render(scene, camera);
}
function setSize(W, H) { if (cv.width !== W || cv.height !== H) renderer.setSize(W, H, false); }
function fitFrame() {
  const [W, H] = size(), st = $("#mstage").getBoundingClientRect(), maxW = st.width, maxH = Math.max(260, Math.min(st.height || 520, innerHeight - 250)), k = Math.min(maxW / W, maxH / H);
  frame.style.width = Math.round(W * k) + "px"; frame.style.height = Math.round(H * k) + "px"; dirty = true;
}
new ResizeObserver(fitFrame).observe($("#mstage"));

let t = 0, playing = S.anim !== "none", last = performance.now(), dirty = true, busy = false;
function loop(now) {
  const dt = (now - last) / 1000; last = now;
  if (!busy && cur) {
    if (playing && S.anim !== "none") { t = (t + dt) % S.dur; dirty = true; }
    if (dirty) { const [W, H] = size(); setSize(W, H); renderAt(t, W, H); dirty = false; $("#scrub").value = String(Math.round((t / S.dur) * 1000)); $("#tcode").textContent = `${t.toFixed(2)} / ${S.dur.toFixed(2)}s`; }
  }
  requestAnimationFrame(loop);
}
function setPlaying(v) { playing = v && S.anim !== "none"; $("#play").setAttribute("aria-label", playing ? "Pause" : "Play"); $("#playIco").setAttribute("d", playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"); }
$("#play").addEventListener("click", () => setPlaying(!playing));
$("#scrub").addEventListener("input", (e) => { setPlaying(false); t = (+e.target.value / 1000) * S.dur; dirty = true; });

// orbit by dragging the preview, zoom with the wheel / pinch
{
  let drag = null; const pts = new Map();
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); const c = camOf(); drag = { x: e.clientX, y: e.clientY, az: c.az, el: c.el, zoom: c.zoom || 1, d: 0 }; if (S.anim === "turntable" || S.anim === "sway") setPlaying(false); });
  cv.addEventListener("pointermove", (e) => {
    if (!drag || !pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (!drag.d) drag.d = d; S.cam = { ...camOf(), zoom: clamp(drag.zoom * (d / drag.d), 0.4, 3.5) }; }
    else { const r = frame.getBoundingClientRect(); S.cam = { ...camOf(), az: drag.az - ((e.clientX - drag.x) / r.width) * 3.4, el: clamp(drag.el + ((e.clientY - drag.y) / r.height) * 2.2, -0.2, 1.5) }; }
    dirty = true;
  });
  const end = (e) => { pts.delete(e.pointerId); if (!pts.size && drag) { drag = null; save(); syncCamChips(); } };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("wheel", (e) => { e.preventDefault(); const c = camOf(); S.cam = { ...c, zoom: clamp((c.zoom || 1) * Math.exp(-e.deltaY * 0.0015), 0.4, 3.5) }; $("#zoom").value = String(S.cam.zoom); dirty = true; clearTimeout(cv._w); cv._w = setTimeout(save, 300); }, { passive: false });
  cv.addEventListener("dblclick", () => { S.cam = null; save(); sync(); });
}

// ------------------------------------------------------------------ design input
async function rasterize(fileOrBlob) {
  const url = URL.createObjectURL(fileOrBlob), img = new Image(); img.decoding = "async"; img.src = url;
  try { await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  let w = img.naturalWidth || 1024, h = img.naturalHeight || 1024; const svg = /svg/.test(fileOrBlob.type), k = svg ? 2400 / Math.max(w, h) : Math.min(1, 4096 / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c;
}
async function setDesign(file, quiet = false) {
  if (!file) return;
  try { design = await rasterize(file); } catch { return toast("That image couldn’t be opened"); }
  designName = ((file.name || "design").replace(/\.[^.]+$/, "").toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "design").slice(0, 40);
  await sset("mockup-design", file); await sset("mockup-design-name", designName);
  $("#designPrev").src = URL.createObjectURL(file); $("#designClear").hidden = false;
  slots.forEach((s) => paint(s, s.scroll < 0 ? 0 : s.scroll)); thumbsSoon(); dirty = true;
  $("#tallNote").hidden = !tall();
  if (!quiet) toast(`${file.name || "Design"} placed on the mockup`);
}
dropZone($("#designDrop"), "image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/avif,.svg", (f) => setDesign(f));
$("#designClear").addEventListener("click", async () => { design = null; designName = "mockup"; await sdel("mockup-design"); $("#designPrev").src = "/logo.svg"; $("#designClear").hidden = true; slots.forEach((s) => paint(s)); $("#tallNote").hidden = true; thumbsSoon(); dirty = true; });
["dragenter", "dragover"].forEach((ty) => frame.addEventListener(ty, (e) => { e.preventDefault(); frame.classList.add("over"); }));
["dragleave", "drop"].forEach((ty) => frame.addEventListener(ty, (e) => { e.preventDefault(); frame.classList.remove("over"); }));
frame.addEventListener("drop", (e) => { const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith("image/") || /\.svg$/i.test(x.name)); if (f) setDesign(f); });
addEventListener("paste", (e) => { const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/")); if (it) { e.preventDefault(); const f = it.getAsFile(); setDesign(new File([f], "pasted-design.png", { type: f.type })); } });

// ------------------------------------------------------------------ device picker with real rendered thumbnails
function deviceGrid() {
  $("#dgrid").innerHTML = ORDER.map((id) => `<button class="tcard" role="option" data-dev="${id}" aria-selected="${id === S.device}"><canvas width="240" height="150" aria-hidden="true"></canvas><b>${DEVICES[id].name}</b></button>`).join("");
  $$("#dgrid .tcard").forEach((b) => b.addEventListener("click", () => choose(b.dataset.dev)));
}
let thumbing = false, want = null;
function choose(id) {
  if (thumbing) { want = id; S.device = id; S.cam = null; save(); sync(); return; } // applied when the thumbnails finish
  if (busy) return;
  S.device = id; S.cam = null; save(); build(); sync();
}
let thumbT = 0;
function thumbsSoon() { clearTimeout(thumbT); thumbT = setTimeout(thumbs, 400); }
async function thumbs() {
  if (busy) return thumbsSoon(); busy = thumbing = true; want = null;
  const keep = S.device, keepCam = S.cam, keepT = t;
  try {
    for (const id of ORDER) {
      const tc = $(`#dgrid [data-dev="${id}"] canvas`); if (!tc) continue;
      thumbId = id; build(id); setSize(480, 300); renderAt(0, 480, 300);
      tc.getContext("2d").clearRect(0, 0, 240, 150); tc.getContext("2d").drawImage(cv, 0, 0, 240, 150); tc.classList.add("ready"); await X.tick();
    }
  } finally { thumbId = null; S.device = want || keep; S.cam = want ? null : keepCam; t = keepT; build(S.device); busy = thumbing = false; want = null; sync(); }
}

// ------------------------------------------------------------------ controls
const FIN = Object.entries(FINISH);
$("#finish").innerHTML = FIN.map(([k, f]) => `<button class="swatch" data-fin="${k}" aria-pressed="false" title="${f.label}" aria-label="${f.label}" style="background:${f.c || "conic-gradient(#ff375f,#ffd60a,#30d158,#0a84ff,#bf5af2,#ff375f)"}"></button>`).join("");
$$("#finish .swatch").forEach((b) => b.addEventListener("click", () => { S.finish = b.dataset.fin; save(); applyFinish(); sync(); dirty = true; thumbsSoon(); }));
$("#custom").addEventListener("input", (e) => { S.custom = e.target.value; S.finish = "custom"; applyFinish(); sync(); dirty = true; save(); });
$("#custom").addEventListener("change", thumbsSoon);
$$("#cams [data-cam]").forEach((b) => b.addEventListener("click", () => { const p = CAMS[b.dataset.cam]; S.cam = { ...p, zoom: camOf().zoom || 1 }; save(); sync(); }));
const bind = (id, k, fn = (v) => v, after) => $(id).addEventListener("input", (e) => { S[k] = fn(e.target.value); save(); after?.(); sync(); dirty = true; });
bind("#fit", "fit", String, () => { slots.forEach((s) => paint(s)); $("#tallNote").hidden = !tall(); thumbsSoon(); });
bind("#bg", "bg", String, background); bind("#bg1", "bg1", String, background); bind("#bg2", "bg2", String, background);
bind("#light", "light", String, lights); bind("#shadow", "shadow", Number, lights);
bind("#lens", "lens", String); bind("#anim", "anim", String, () => { t = 0; setPlaying(S.anim !== "none"); });
bind("#dur", "dur", Number, () => { t = Math.min(t, S.dur - 0.01); });
bind("#size", "size", String, fitFrame);
$("#zoom").addEventListener("input", (e) => { S.cam = { ...camOf(), zoom: +e.target.value }; save(); dirty = true; });
function syncCamChips() { const c = camOf(); $$("#cams [data-cam]").forEach((b) => { const p = CAMS[b.dataset.cam]; b.setAttribute("aria-pressed", String(Math.abs(p.az - c.az) < 0.02 && Math.abs(p.el - c.el) < 0.02)); }); }
function sync() {
  $$("#dgrid .tcard").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.dev === S.device)));
  $$("#finish .swatch").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fin === S.finish)));
  for (const k of ["fit", "bg", "bg1", "bg2", "light", "shadow", "lens", "anim", "dur", "size", "custom"]) { const el = $("#" + k); if (el && el.value !== String(S[k])) el.value = String(S[k]); }
  $("#zoom").value = String(camOf().zoom || 1); $("#durV").textContent = S.dur.toFixed(1) + "s"; $("#shadowV").textContent = Math.round(S.shadow * 100) + "%";
  $("#bgCols").hidden = !(S.bg === "solid" || S.bg === "gradient"); $("#bg2").hidden = S.bg !== "gradient";
  $("#durRow").hidden = S.anim === "none"; $("#badge").textContent = DEVICES[S.device].name; syncCamChips();
  const [W, H] = size(); $("#exSize").textContent = `${W} × ${H}`; dirty = true;
}

// ------------------------------------------------------------------ export
const slug = () => `${designName}-${S.device}`;
const out2d = document.createElement("canvas");
function progress(p, m) { $("#exbar").hidden = p == null; if (p != null) $("#exbar i").style.width = (p * 100).toFixed(1) + "%"; if (m != null) $("#exMsg").textContent = m; }
let ctl = null;
async function exportAs(kind) {
  if (busy) return; busy = true; ctl = new AbortController(); $$("[data-ex]").forEach((b) => (b.disabled = true)); $("#exCancel").hidden = kind.startsWith("png");
  const [W0, H0] = size(), alpha = S.bg === "none", t0 = performance.now();
  try {
    let blob, name;
    if (kind === "png" || kind === "png2" || kind === "png4k") {
      const k = kind === "png" ? 1 : kind === "png2" ? 2 : 3840 / Math.max(W0, H0), W = X.even(W0 * k), H = X.even(H0 * k);
      progress(0.3, `Rendering ${W} × ${H}…`); await X.tick();
      key.shadow.mapSize.set(4096, 4096); key.shadow.map?.dispose(); key.shadow.map = null;
      setSize(W, H); renderAt(t, W, H); blob = await X.canvasBlob(cv, "image/png"); name = `${slug()}-${W}x${H}.png`;
      key.shadow.mapSize.set(2048, 2048); key.shadow.map?.dispose(); key.shadow.map = null;
    } else if (kind === "all") {
      const files = [];
      try {
        for (let i = 0; i < ORDER.length; i++) { const id = ORDER[i]; progress(i / ORDER.length, `Rendering ${DEVICES[id].name}…`); thumbId = id; build(id); setSize(W0, H0); renderAt(0, W0, H0);
          files.push({ name: `${designName}-${id}.png`, data: new Uint8Array(await (await X.canvasBlob(cv, "image/png")).arrayBuffer()) }); await X.tick(); if (ctl.signal.aborted) throw new DOMException("Cancelled", "AbortError"); }
      } finally { thumbId = null; build(S.device); }
      blob = X.makeZip(files); name = `${designName}-all-mockups.zip`;
    } else {
      const fps = kind === "gif" ? 20 : 30, gw = kind === "gif" ? Math.min(1, 720 / W0) : 1, W = X.even(W0 * gw), H = X.even(H0 * gw), N = Math.max(1, Math.round((S.anim === "none" ? 3 : S.dur) * fps));
      out2d.width = W; out2d.height = H; const x = out2d.getContext("2d", { willReadFrequently: kind === "gif" });
      const draw = (i) => { setSize(W, H); renderAt(S.anim === "none" ? t : (i / N) * S.dur, W, H); x.clearRect(0, 0, W, H); if (!alpha && kind !== "webm") { x.fillStyle = "#000"; x.fillRect(0, 0, W, H); } x.drawImage(cv, 0, 0); };
      const opts = { canvas: out2d, fps, frames: N, draw, onProgress: (p) => progress(p), signal: ctl.signal };
      progress(0, `Encoding ${N} frames…`);
      if (kind === "gif") blob = await X.encodeGIF({ ...opts, alpha });
      else blob = await X.encodeVideo({ ...opts, format: kind, alpha: alpha && kind === "webm" });
      name = `${slug()}-${S.anim}-${W}x${H}.${kind}`;
    }
    download(blob, name); progress(1, `Saved ${name} · ${X.bytes(blob.size)} · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) { if (e.name === "AbortError") progress(null, "Cancelled"); else { console.error(e); progress(null, "Export failed: " + (e.message || e)); } }
  finally { busy = false; ctl = null; $$("[data-ex]").forEach((b) => (b.disabled = false)); $("#exCancel").hidden = true; const [W, H] = size(); setSize(W, H); dirty = true; }
}
$$("[data-ex]").forEach((b) => b.addEventListener("click", () => exportAs(b.dataset.ex)));
$("#exCancel").addEventListener("click", () => ctl?.abort());
$("#tbPng").addEventListener("click", () => exportAs("png2"));
$("#tbVideo").addEventListener("click", () => exportAs("webm"));
X.capabilities().then((c) => { if (!c.mp4) $('[data-ex="mp4"]').disabled = true; if (!c.webm) $('[data-ex="webm"]').disabled = true; });

// ------------------------------------------------------------------ Brand Kit hand-off
async function brandAvailable() {
  const b = await sget("brand"), lf = await sget("brand-logo"); if (!b && !lf) return;
  $("#useBrand").hidden = false;
  $("#useBrand").addEventListener("click", async () => {
    const p = b?.palette || []; if (p[0]) { S.bg = "gradient"; S.bg1 = p[1] || p[0]; S.bg2 = p[0]; S.finish = "custom"; S.custom = p[0]; applyFinish(); background(); }
    if (lf) await setDesign(new File([lf], (b?.name || "brand") + "-logo" + (lf.type.includes("svg") ? ".svg" : ".png"), { type: lf.type || "image/png" }), true);
    save(); sync(); toast("Brand Kit logo and colours applied");
  });
}

// ------------------------------------------------------------------ keys, commands, start
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); const i = ORDER.indexOf(S.device); choose(ORDER[(i + (e.key === "ArrowRight" ? 1 : ORDER.length - 1)) % ORDER.length]); }
  else if (e.key === "p" || e.key === "P") exportAs("png2");
  else if (e.key === "r" || e.key === "R") { S.cam = null; save(); sync(); }
});
shortcut("← →", "Previous / next mockup"); shortcut("Space", "Play / pause the animation"); shortcut("P", "Save PNG (2×)"); shortcut("R", "Reset the camera"); shortcut("⌘V", "Paste a design from the clipboard");
command({ t: "Save mockup as PNG", i: "⤓", k: "export image transparent", run: () => exportAs("png2") });
command({ t: "Export mockup video (WebM)", i: "▶", k: "turntable video", run: () => exportAs("webm") });
command({ t: "Export every mockup (ZIP)", i: "▦", k: "batch all devices", run: () => exportAs("all") });

deviceGrid(); applyFinish(); background(); build(); sync(); fitFrame(); setPlaying(playing); requestAnimationFrame(loop);
(async () => {
  const f = await sget("mockup-design"); if (f) { await setDesign(f, true); designName = (await sget("mockup-design-name")) || designName; }
  thumbsSoon(); brandAvailable();
})();
