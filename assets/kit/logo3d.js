// Logo → 3D. SVG paths are read with three.js SVGLoader; PNG/JPG/WebP logos are traced on the device
// (marching squares on the alpha / luminance, smoothed and simplified) and then extruded with bevels.
import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// ------------------------------------------------------------------ shapes from SVG
export function shapesFromSVG(text) {
  const data = new SVGLoader().parse(text), shapes = [];
  for (const p of data.paths) {
    const st = p.userData?.style || {};
    if (st.fill !== "none" && st.fill !== "transparent") for (const s of SVGLoader.createShapes(p)) shapes.push(s);
  }
  if (!shapes.length) throw new Error("No filled shapes found in this SVG");
  return flipY(shapes);
}
function flipY(shapes) { return shapes.map((s) => { const m = new THREE.Matrix3().set(1, 0, 0, 0, -1, 0, 0, 0, 1); return transformShape(s, m); }); }
function transformShape(shape, m) {
  const tp = (pts) => pts.map((p) => p.clone().applyMatrix3(m));
  const out = new THREE.Shape(tp(shape.getPoints(24)));
  out.holes = shape.holes.map((h) => new THREE.Path(tp(h.getPoints(24))));
  return out;
}

// ------------------------------------------------------------------ shapes from a raster logo (trace)
/** img: ImageBitmap / HTMLImageElement / canvas. mode: "alpha" (transparent PNG) or "dark" (dark logo on light). */
export function shapesFromImage(img, { res = 360, mode = "auto" } = {}) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = res / Math.max(iw, ih);
  const w = Math.max(8, Math.round(iw * k)), h = Math.max(8, Math.round(ih * k)), c = new OffscreenCanvas(w + 2, h + 2), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 1, 1, w, h);
  const d = x.getImageData(0, 0, w + 2, h + 2).data, W = w + 2, H = h + 2, f = new Float32Array(W * H);
  // decide: does the image have real transparency?
  let transparent = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) transparent++;
  const useAlpha = mode === "alpha" || (mode === "auto" && transparent > W * H * 0.05);
  let bgL = 0; if (!useAlpha) { const corners = [0, (W - 1) * 4, (H - 1) * W * 4, (W * H - 1) * 4]; bgL = corners.reduce((s, o) => s + (d[o] + d[o + 1] + d[o + 2]) / 3, 0) / 4; }
  for (let i = 0; i < W * H; i++) {
    const o = i * 4, a = d[o + 3] / 255, l = (d[o] + d[o + 1] + d[o + 2]) / 765;
    f[i] = useAlpha ? a : Math.min(1, Math.abs(l - bgL / 255) * 2.2) * a;
  }
  const loops = marching(f, W, H, 0.5).map((l) => simplify(chaikin(l), 0.45)).filter((l) => l.length >= 3 && Math.abs(area(l)) > 6);
  if (!loops.length) throw new Error("Couldn’t find a shape in this image — use a logo on a transparent or plain background");
  // nesting depth by containment → outer shapes (even) and holes (odd)
  const depth = loops.map((l, i) => loops.reduce((n, m, j) => (j !== i && Math.abs(area(m)) > Math.abs(area(l)) && inside(l[0], m) ? n + 1 : n), 0));
  const shapes = [];
  loops.forEach((l, i) => {
    if (depth[i] % 2) return;
    const s = new THREE.Shape(l.map(([px, py]) => new THREE.Vector2(px, -py)));
    loops.forEach((m, j) => { if (depth[j] === depth[i] + 1 && inside(m[0], l)) s.holes.push(new THREE.Path(m.map(([px, py]) => new THREE.Vector2(px, -py)))); });
    shapes.push(s);
  });
  return shapes;
}
function marching(f, W, H, th) {
  // edge ids: horizontal edge between (x,y)-(x+1,y) = 2*(y*W+x); vertical (x,y)-(x,y+1) = 2*(y*W+x)+1
  const pos = (e) => { const i = e >> 1, x = i % W, y = (i / W) | 0; if (e & 1) { const a = f[i], b = f[i + W], t = (th - a) / (b - a || 1e-6); return [x, y + t]; } const a = f[i], b = f[i + 1], t = (th - a) / (b - a || 1e-6); return [x + t, y]; };
  const next = new Map();
  const add = (a, b) => { next.set(a, b); };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const i = y * W + x, tl = f[i] > th, tr = f[i + 1] > th, br = f[i + W + 1] > th, bl = f[i + W] > th;
    const c = (tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0);
    if (c === 0 || c === 15) continue;
    const T = 2 * i, B = 2 * (i + W), L = 2 * i + 1, R = 2 * (i + 1) + 1;
    // directed so the filled side stays on the right (consistent orientation)
    switch (c) {
      case 1: add(B, L); break; case 2: add(R, B); break; case 3: add(R, L); break; case 4: add(T, R); break;
      case 5: add(T, L); add(B, R); break; case 6: add(T, B); break; case 7: add(T, L); break; case 8: add(L, T); break;
      case 9: add(B, T); break; case 10: add(L, B); add(R, T); break; case 11: add(R, T); break; case 12: add(L, R); break;
      case 13: add(B, R); break; case 14: add(L, B); break;
    }
  }
  const loops = [], seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = []; let e = start, guard = 0;
    while (e !== undefined && !seen.has(e) && guard++ < 1e6) { seen.add(e); loop.push(pos(e)); e = next.get(e); }
    if (loop.length > 2) loops.push(loop);
  }
  return loops;
}
const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += (p[j][0] - p[i][0]) * (p[j][1] + p[i][1]); return s / 2; };
function inside([x, y], poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
function chaikin(p) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } return o; }
function simplify(p, eps) {
  if (p.length < 8) return p;
  const rdp = (pts) => {
    let dmax = 0, idx = 0; const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1], L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((by - ay) * pts[i][0] - (bx - ax) * pts[i][1] + bx * ay - by * ax) / L; if (d > dmax) { dmax = d; idx = i; } }
    if (dmax > eps) { const l = rdp(pts.slice(0, idx + 1)), r = rdp(pts.slice(idx)); return l.slice(0, -1).concat(r); }
    return [pts[0], pts[pts.length - 1]];
  };
  const h = Math.floor(p.length / 2), out = rdp(p.slice(0, h + 1)).slice(0, -1).concat(rdp(p.slice(h).concat([p[0]])).slice(0, -1));
  return out.length >= 3 ? out : p;
}

// ------------------------------------------------------------------ geometry
/** Extrudes shapes into a centred geometry whose largest side is `size` units. depth and bevel are fractions of that size. */
export function logoGeometry(shapes, { depth = 0.12, bevel = 0.025, size = 2, curveSegments = 10 } = {}) {
  const b = new THREE.Box2(); shapes.forEach((s) => s.getPoints(8).forEach((p) => b.expandByPoint(p)));
  const span = Math.max(b.max.x - b.min.x, b.max.y - b.min.y) || 1, k = size / span;
  const g = new THREE.ExtrudeGeometry(shapes, { depth: (depth * size) / k, bevelEnabled: bevel > 0, bevelThickness: (bevel * size) / k, bevelSize: (bevel * size * 0.7) / k, bevelSegments: 4, curveSegments });
  g.scale(k, k, k); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z);
  g.computeVertexNormals();
  // planar UVs over the front, so textures map sensibly in GLB exports
  const pos = g.attributes.position, bb = g.boundingBox, uv = new Float32Array(pos.count * 2), sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y;
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + sx / 2) / sx; uv[i * 2 + 1] = (pos.getY(i) + sy / 2) / sy; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Reads a dropped logo file into { shapes, image, svg }. */
export async function readLogo(file) {
  const isSVG = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (isSVG) {
    const svg = await file.text(), url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), image = await loadImage(url);
    let shapes; try { shapes = shapesFromSVG(svg); } catch { shapes = shapesFromImage(await rasterize(image, 720)); }
    return { shapes, image, svg, url };
  }
  const url = await new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = j; fr.readAsDataURL(file); });
  const image = await loadImage(url);
  return { shapes: shapesFromImage(image), image, svg: null, url };
}
export const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn’t read that image")); i.src = src; });
async function rasterize(img, max) { const k = max / Math.max(img.naturalWidth || 300, img.naturalHeight || 300), c = new OffscreenCanvas(Math.round((img.naturalWidth || 300) * k), Math.round((img.naturalHeight || 300) * k)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c; }

// ------------------------------------------------------------------ 3D logo reveal renderer (used by the "3D logo reveal" template)
export const LOOKS3D = {
  chrome: { name: "Chrome", make: (c) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.12 }) },
  gold: { name: "Gold", make: () => new THREE.MeshPhysicalMaterial({ color: 0xf2c46b, metalness: 1, roughness: 0.2 }) },
  brand: { name: "Brand colour", make: (c) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.c1), metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }) },
  holo: { name: "Holographic", make: () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.15, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 820] }) },
  glass: { name: "Glass", make: (c) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(c.c1), metalness: 0, roughness: 0.05, transmission: 1, thickness: 0.6, ior: 1.45 }) },
  clay: { name: "Matte clay", make: (c) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c.c2 || c.c1), metalness: 0, roughness: 0.85 }) },
};
export class Logo3D {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    this.r.setPixelRatio(1); this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100); this.cam.position.set(0, 0, 7.2);
    const pm = new THREE.PMREMGenerator(this.r); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    this.key = new THREE.SpotLight(0xffffff, 60, 30, 0.5, 0.6); this.key.position.set(3, 4, 6); this.scene.add(this.key, new THREE.AmbientLight(0xffffff, 0.3));
    this.group = new THREE.Group(); this.scene.add(this.group); this.mesh = null; this.look = "chrome"; this.colors = { c1: "#4f7cff", c2: "#ff7a59" };
  }
  setShapes(shapes, opts) { if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); } this.geo = logoGeometry(shapes, opts); this.mesh = new THREE.Mesh(this.geo, this.material()); this.group.add(this.mesh); }
  material() { return (LOOKS3D[this.look] || LOOKS3D.chrome).make(this.colors); }
  setLook(look, colors) { this.look = look; if (colors) this.colors = colors; if (this.mesh) { this.mesh.material.dispose(); this.mesh.material = this.material(); } }
  /** draws frame at time t of a dur-second reveal into this.canvas (W × H) and returns it */
  render(t, dur, W, H, style = "spin") {
    if (this.canvas.width !== W || this.canvas.height !== H) { this.r.setSize(W, H, false); this.cam.aspect = W / H; this.cam.updateProjectionMatrix(); }
    const fit = Math.min(1, (W / H) * 1.05);
    const u = t / dur, a = Math.min(1, u / 0.45), ease = 1 - (1 - a) ** 4, back = (x) => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2;
    const out = Math.max(0, (u - 0.86) / 0.14), g = this.group;
    if (style === "flip") { g.rotation.set((1 - ease) * Math.PI * 2, 0, 0); g.scale.setScalar(fit * (0.2 + 0.8 * back(Math.min(1, a))) * (1 - out)); }
    else if (style === "float") { g.rotation.set(0.12 * Math.sin(u * Math.PI * 2), 0.5 * Math.sin(u * Math.PI * 2), 0); g.scale.setScalar(fit * Math.min(1, back(Math.min(1, u / 0.3)))); }
    else { g.rotation.set(0.15 * (1 - ease), (1 - ease) * -Math.PI * 1.5 + 0.18 * Math.sin(Math.max(0, u - 0.45) * 4), 0); g.scale.setScalar(fit * (0.6 + 0.4 * ease) * (1 - out * out)); }
    g.position.y = -0.6 * out;
    this.key.position.set(6 * Math.cos(u * Math.PI * 2 + 1), 4, 6 * Math.sin(u * Math.PI * 2 + 1) + 3);
    this.r.render(this.scene, this.cam);
    return this.canvas;
  }
  dispose() { this.r.dispose(); }
}
