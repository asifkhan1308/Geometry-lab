// Pattern Generator — eternldraft. Seamless SVG tiles (dots, grids, stripes, waves, zigzag, checks, hexagons, Truchet,
// topographic contours, isometric cubes, confetti…), rotation, colours, seeded randomness, drifting loops.
// Exports: SVG tile, SVG artboard, PNG up to 8K, CSS background, looping MP4 / WebM / GIF.
import * as X from "/assets/kit/export.js";

const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-pattern-v1";
const f2 = (x) => +x.toFixed(2);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ================================================================== tile generators: (s = tile size, o = options) → { w, h, svg }
// o: w (weight 0–1), d (density 0–1), a (colour), b (second colour), bg, rnd (seeded random)
const ST = (o, sw) => `fill="none" stroke="${o.a}" stroke-width="${f2(sw)}" stroke-linecap="round" stroke-linejoin="round"`;
const TYPES = {
  dots: { name: "Dots", gen: (s, o) => ({ w: s, h: s, svg: `<circle cx="${s / 2}" cy="${s / 2}" r="${f2(Math.max(0.4, o.w * s * 0.42))}" fill="${o.a}"/>` }) },
  polka: { name: "Polka", gen: (s, o) => { const r = f2(Math.max(0.4, o.w * s * 0.2)); return { w: s, h: s, svg: `<circle cx="${s / 4}" cy="${s / 4}" r="${r}" fill="${o.a}"/><circle cx="${(3 * s) / 4}" cy="${(3 * s) / 4}" r="${r}" fill="${o.b}"/>` }; } },
  grid: { name: "Grid", gen: (s, o) => ({ w: s, h: s, svg: `<path d="M${s / 2} 0V${s}M0 ${s / 2}H${s}" ${ST(o, Math.max(0.5, o.w * s * 0.12))}/>` }) },
  plus: { name: "Plus", gen: (s, o) => { const l = s * (0.12 + o.d * 0.25); return { w: s, h: s, svg: `<path d="M${s / 2} ${s / 2 - l}V${s / 2 + l}M${s / 2 - l} ${s / 2}H${s / 2 + l}" ${ST(o, Math.max(0.5, o.w * s * 0.12))}/>` }; } },
  stripes: { name: "Stripes", gen: (s, o) => ({ w: s, h: s, svg: `<path d="M${-s / 2} ${s / 2}L${s / 2} ${-s / 2}M0 ${s}L${s} 0M${s / 2} ${1.5 * s}L${1.5 * s} ${s / 2}" fill="none" stroke="${o.a}" stroke-width="${f2(Math.max(0.5, (o.w * s * 0.7) / Math.SQRT2))}"/>` }) },
  waves: { name: "Waves", gen: (s, o) => { const h = s * (0.35 + (1 - o.d) * 0.5), a = h * 0.42; return { w: s, h: f2(h), svg: `<path d="M0 ${f2(h / 2)}Q${s / 4} ${f2(h / 2 - a)} ${s / 2} ${f2(h / 2)}T${s} ${f2(h / 2)}" ${ST(o, Math.max(0.5, o.w * h * 0.25))}/>` }; } },
  zigzag: { name: "Zigzag", gen: (s, o) => { const h = s * (0.3 + (1 - o.d) * 0.4); return { w: s, h: f2(h), svg: `<path d="M${-s / 2} ${f2(h * 0.25)}L0 ${f2(h * 0.75)}L${s / 2} ${f2(h * 0.25)}L${s} ${f2(h * 0.75)}L${1.5 * s} ${f2(h * 0.25)}" fill="none" stroke="${o.a}" stroke-width="${f2(Math.max(0.5, o.w * h * 0.3))}" stroke-linejoin="miter"/>` }; } },
  checks: { name: "Checks", gen: (s, o) => ({ w: s, h: s, svg: `<path d="M0 0h${s / 2}v${s / 2}H0zM${s / 2} ${s / 2}h${s / 2}v${s / 2}h${-s / 2}z" fill="${o.a}"/>` }) },
  diamonds: { name: "Diamonds", gen: (s, o) => { const k = 0.2 + o.w * 0.8, c = s / 2, r = (s / 2) * k; return { w: s, h: s, svg: `<path d="M${c} ${f2(c - r)}L${f2(c + r)} ${c}L${c} ${f2(c + r)}L${f2(c - r)} ${c}Z" fill="${o.a}"/>${[[0, 0], [s, 0], [0, s], [s, s]].map(([x, y]) => `<path d="M${x} ${f2(y - r * 0.45)}L${f2(x + r * 0.45)} ${y}L${x} ${f2(y + r * 0.45)}L${f2(x - r * 0.45)} ${y}Z" fill="${o.b}"/>`).join("")}` }; } },
  hex: { name: "Honeycomb", gen: (s, o) => { const r = s / 2, W = Math.sqrt(3) * r, H = 3 * r, hx = (cx, cy) => [0, 1, 2, 3, 4, 5].map((k) => { const t = (Math.PI / 180) * (60 * k - 30); return `${f2(cx + r * Math.cos(t))} ${f2(cy + r * Math.sin(t))}`; }).join("L");
    return { w: f2(W), h: f2(H), svg: `<path d="${[[0, 0], [W, 0], [W / 2, 1.5 * r], [0, 3 * r], [W, 3 * r]].map(([x, y]) => "M" + hx(x, y) + "Z").join("")}" ${ST(o, Math.max(0.5, o.w * r * 0.22))}/>` }; } },
  cubes: { name: "Cubes", gen: (s, o) => { const r = s / 2, h = (Math.sqrt(3) / 2) * r, W = 2 * h, H = 3 * r, P = (x, y) => `${f2(x)} ${f2(y)}`;
    const cube = (cx, cy) => { const T = [cx, cy - r], UR = [cx + h, cy - r / 2], LR = [cx + h, cy + r / 2], B = [cx, cy + r], LL = [cx - h, cy + r / 2], UL = [cx - h, cy - r / 2], C = [cx, cy];
      return `<path d="M${P(...T)}L${P(...UR)}L${P(...C)}L${P(...UL)}Z" fill="${o.b}"/><path d="M${P(...UL)}L${P(...C)}L${P(...B)}L${P(...LL)}Z" fill="${o.a}"/><path d="M${P(...C)}L${P(...UR)}L${P(...LR)}L${P(...B)}Z" fill="${o.a}" fill-opacity="0.55"/>`; };
    return { w: f2(W), h: f2(H), svg: [[0, 0], [W, 0], [W / 2, 1.5 * r], [0, 3 * r], [W, 3 * r]].map(([x, y]) => cube(x, y)).join("") }; } },
  truchet: { name: "Truchet", gen: (s, o) => { const n = 2 + Math.round(o.d * 4), c = s / n, q = c / 2; let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X0 = x * c, Y0 = y * c;
      d += o.rnd() < 0.5 ? `M${f2(X0 + q)} ${f2(Y0)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(X0)} ${f2(Y0 + q)}M${f2(X0 + q)} ${f2(Y0 + c)}A${f2(q)} ${f2(q)} 0 0 1 ${f2(X0 + c)} ${f2(Y0 + q)}`
        : `M${f2(X0 + q)} ${f2(Y0)}A${f2(q)} ${f2(q)} 0 0 0 ${f2(X0 + c)} ${f2(Y0 + q)}M${f2(X0 + q)} ${f2(Y0 + c)}A${f2(q)} ${f2(q)} 0 0 0 ${f2(X0)} ${f2(Y0 + q)}`; }
    return { w: s, h: s, svg: `<path d="${d}" ${ST(o, Math.max(0.5, o.w * c * 0.3))}/>` }; } },
  topo: { name: "Topographic", gen: (s, o) => {
    const N = 40, g = 5, R = o.rnd, grid = Array.from({ length: g * g }, () => R()), sm = (t) => t * t * (3 - 2 * t);
    const val = (x, y) => { // periodic value noise, 2 octaves
      let v = 0, amp = 1, per = g; for (let oc = 0; oc < 2; oc++) { const fx = (x / N) * per, fy = (y / N) * per, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy), at = (i, j) => grid[(((j % per) + per) % per % g) * g + (((i % per) + per) % per % g)] ;
        v += amp * ((at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty); amp *= 0.35; per = g; x = (x * 2) % N; y = (y * 2) % N; }
      return v / 1.35; };
    const F = []; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) F.push(val(x % N, y % N));
    const levels = 4 + Math.round(o.d * 10), cs = s / N; let d = "";
    for (let L = 1; L <= levels; L++) { const iso = L / (levels + 1);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = F[y * (N + 1) + x], b = F[y * (N + 1) + x + 1], c = F[(y + 1) * (N + 1) + x + 1], e = F[(y + 1) * (N + 1) + x];
        const idx = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (e > iso ? 1 : 0); if (!idx || idx === 15) continue;
        const lp = (p, q) => (iso - p) / (q - p || 1e-9), T = [x + lp(a, b), y], Rr = [x + 1, y + lp(b, c)], B = [x + lp(e, c), y + 1], Lf = [x, y + lp(a, e)];
        const segs = { 1: [Lf, B], 2: [B, Rr], 3: [Lf, Rr], 4: [T, Rr], 5: [Lf, T, B, Rr], 6: [T, B], 7: [Lf, T], 8: [Lf, T], 9: [T, B], 10: [T, Rr, Lf, B], 11: [T, Rr], 12: [Lf, Rr], 13: [B, Rr], 14: [Lf, B] }[idx];
        for (let i = 0; i < segs.length; i += 2) d += `M${f2(segs[i][0] * cs)} ${f2(segs[i][1] * cs)}L${f2(segs[i + 1][0] * cs)} ${f2(segs[i + 1][1] * cs)}`;
      } }
    return { w: s, h: s, svg: `<path d="${d}" ${ST(o, Math.max(0.4, o.w * s * 0.02))}/>` }; } },
  confetti: { name: "Confetti", gen: (s, o) => {
    const R = o.rnd, n = 4 + Math.round(o.d * 16), sz = s * (0.06 + o.w * 0.14); let out = "";
    for (let i = 0; i < n; i++) {
      const x = R() * s, y = R() * s, rot = Math.round(R() * 360), col = R() < 0.5 ? o.a : o.b, kind = Math.floor(R() * 4), z = sz * (0.7 + R() * 0.6);
      const shape = [`<circle r="${f2(z * 0.55)}" fill="${col}"/>`, `<path d="M0 ${f2(-z * 0.7)}L${f2(z * 0.65)} ${f2(z * 0.5)}L${f2(-z * 0.65)} ${f2(z * 0.5)}Z" fill="${col}"/>`,
        `<path d="M${f2(-z)} 0q${f2(z / 2)} ${f2(-z * 0.7)} ${f2(z)} 0t${f2(z)} 0" fill="none" stroke="${col}" stroke-width="${f2(z * 0.28)}" stroke-linecap="round"/>`, `<rect x="${f2(-z * 0.15)}" y="${f2(-z * 0.7)}" width="${f2(z * 0.3)}" height="${f2(z * 1.4)}" rx="${f2(z * 0.15)}" fill="${col}"/>`][kind];
      for (const dx of [-s, 0, s]) for (const dy of [-s, 0, s]) { const X0 = x + dx, Y0 = y + dy; if (X0 > -z * 2 && X0 < s + z * 2 && Y0 > -z * 2 && Y0 < s + z * 2) out += `<g transform="translate(${f2(X0)} ${f2(Y0)}) rotate(${rot})">${shape}</g>`; }
    }
    return { w: s, h: s, svg: out }; } },
};
const PRESETS = [["Ink", "#1d1d1f", "#6e6e73", "#ffffff"], ["Blueprint", "#ffffff", "#64d2ff", "#0a3d91"], ["Sunset", "#ff375f", "#ff9f0a", "#fff4e6"], ["Mint", "#0b6e4f", "#30d158", "#e9f7ef"], ["Night", "#bf5af2", "#64d2ff", "#0b0b1a"], ["Sand", "#a4635b", "#e9b384", "#f8efe4"]];
const SIZES = { "1920x1080": "16:9 · 1920 × 1080", "3840x2160": "4K · 3840 × 2160", "2560x1440": "Desktop · 2560 × 1440", "1080x1080": "Square · 1080 × 1080", "1080x1350": "Portrait post · 1080 × 1350", "1080x1920": "Story / Reel · 1080 × 1920", "1290x2796": "iPhone wallpaper · 1290 × 2796", "1500x500": "X header · 1500 × 500", "2480x3508": "A4 print · 2480 × 3508" };

const DEF = { type: "topo", size: 360, w: 0.3, d: 0.35, seed: 7, rot: 0, a: "#1d1d1f", b: "#6e6e73", bg: "#ffffff", clear: false, motion: 0, dir: 45, dur: 6, canvas: "1920x1080" };
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const fromHash = () => { try { const h = location.hash.slice(1); if (h.startsWith("p=")) S = { ...S, ...JSON.parse(decodeURIComponent(escape(atob(h.slice(2))))) }; } catch {} };
fromHash();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const csize = () => S.canvas.split("x").map(Number);

// ================================================================== tile → svg / raster
function tile(st = S) { const t = TYPES[st.type] || TYPES.dots; return t.gen(st.size, { w: st.w, d: st.d, a: st.a, b: st.b, bg: st.bg, rnd: rng(st.seed * 9973 + 1) }); }
const tileSVG = (t, bg = !S.clear) => `<svg xmlns="http://www.w3.org/2000/svg" width="${t.w}" height="${t.h}" viewBox="0 0 ${t.w} ${t.h}">${bg ? `<rect width="${t.w}" height="${t.h}" fill="${S.bg}"/>` : ""}${t.svg}</svg>`;
function artSVG(W, H, t = tile()) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><pattern id="p" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse"${S.rot ? ` patternTransform="rotate(${S.rot} ${W / 2} ${H / 2})"` : ""}>${t.svg}</pattern></defs>${S.clear ? "" : `<rect width="100%" height="100%" fill="${S.bg}"/>`}<rect width="100%" height="100%" fill="url(#p)"/></svg>`;
}
const uri = (svg) => `url("data:image/svg+xml,${svg.replace(/"/g, "'").replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ")}")`;
async function raster(t, k) { // tile drawn at k canvas px per tile unit (bg included unless transparent)
  const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(tileSVG(t)); await im.decode();
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(t.w * k)); c.height = Math.max(1, Math.round(t.h * k)); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c;
}
/** draws the pattern into g (W×H canvas px), k = canvas px per design px, phase 0–1 of the drift loop */
function paint(g, W, H, rt, t, k, phase = 0) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (!S.clear) { g.fillStyle = S.bg; g.fillRect(0, 0, W, H); }
  const pat = g.createPattern(rt, "repeat"), rad = (S.dir * Math.PI) / 180;
  // drift: move by whole tiles along the chosen direction → the loop is seamless
  const ux = Math.round(Math.cos(rad)), uy = Math.round(Math.sin(rad)), ox = ux * t.w * k * phase * (S.motion ? 1 : 0), oy = uy * t.h * k * phase * (S.motion ? 1 : 0);
  const m = new DOMMatrix().translate(W / 2, H / 2).rotate(S.rot).translate(-W / 2 + ox, -H / 2 + oy).scale((t.w * k) / rt.width, (t.h * k) / rt.height);
  pat.setTransform(m); g.fillStyle = pat; g.fillRect(0, 0, W, H);
}

// ================================================================== preview
const cv = $("#cv"), frame = $("#mframe");
let rt = null, rtKey = "", T = null, playing = true, t0 = performance.now(), busy = false, dirty = true;
async function rebuild() {
  T = tile(); const { k } = pv(), key = JSON.stringify([S.type, S.size, S.w, S.d, S.seed, S.a, S.b, S.bg, S.clear, k]);
  if (key === rtKey) { dirty = true; return; } rtKey = key; const r = await raster(T, k); if (rtKey === key) { rt = r; dirty = true; }
  $("#tileInfo").textContent = `Tile ${f2(T.w)} × ${f2(T.h)} px · ${(tileSVG(T).length / 1024).toFixed(1)} KB SVG`;
}
function pv() { const [W, H] = csize(), r = frame.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), k = (r.width * dpr) / W || 0.5; return { W: Math.round(W * k), H: Math.round(H * k), k }; }
function fit() {
  const [W, H] = csize(), st = $("#mstage").getBoundingClientRect(), maxH = Math.max(260, Math.min(st.height || 520, innerHeight - 250)), s = Math.min(st.width / W, maxH / H);
  frame.style.width = Math.round(W * s) + "px"; frame.style.height = Math.round(H * s) + "px"; frame.classList.toggle("checker", S.clear); rtKey = ""; rebuild();
}
new ResizeObserver(fit).observe($("#mstage"));
function loop(now) {
  if (!busy && rt && T) {
    const moving = S.motion && playing, ph = moving ? (((now - t0) / 1000) % S.dur) / S.dur : 0;
    if (dirty || moving) { const { W, H, k } = pv(); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } paint(cv.getContext("2d"), W, H, rt, T, k, ph); dirty = false; }
  }
  requestAnimationFrame(loop);
}

// ================================================================== thumbnails
async function thumbs() {
  $("#types").innerHTML = Object.entries(TYPES).map(([id, t]) => `<button class="ptype" data-t="${id}" aria-label="${t.name}"><span class="pth"></span><b>${t.name}</b></button>`).join("");
  for (const b of $$("#types .ptype")) { const tt = TYPES[b.dataset.t].gen(34, { w: 0.4, d: 0.5, a: "#1d1d1f", b: "#8e8e93", rnd: rng(7) }); b.querySelector(".pth").style.backgroundImage = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${tt.w}" height="${tt.h}" viewBox="0 0 ${tt.w} ${tt.h}">${tt.svg}</svg>`); b.querySelector(".pth").style.backgroundSize = `${tt.w}px ${tt.h}px`; }
  $$("#types .ptype").forEach((b) => b.addEventListener("click", () => { S.type = b.dataset.t; save(); sync(); }));
}

// ================================================================== controls
const NUM = ["size", "w", "d", "rot", "motion", "dur", "dir"];
for (const k of NUM) $("#" + k).addEventListener("input", (e) => { S[k] = +e.target.value; save(); sync(); });
for (const k of ["a", "b", "bg"]) $("#" + k).addEventListener("input", (e) => { S[k] = e.target.value; save(); sync(); });
$("#clear").addEventListener("change", (e) => { S.clear = e.target.checked; save(); sync(); fit(); });
$("#canvas").innerHTML = Object.entries(SIZES).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
$("#canvas").addEventListener("change", (e) => { S.canvas = e.target.value; save(); sync(); fit(); });
const shuffle = () => { S.seed = Math.floor(Math.random() * 1e6); save(); sync(); };
$("#seed").addEventListener("click", shuffle); $("#tbShuffle").addEventListener("click", shuffle);
$("#presets").innerHTML = PRESETS.map(([n, a, b, bg]) => `<button class="chip" data-p="${n}"><i style="background:linear-gradient(135deg,${a} 50%,${bg} 50%)"></i>${n}</button>`).join("");
$$("#presets [data-p]").forEach((x) => x.addEventListener("click", () => { const [, a, b, bg] = PRESETS.find((p) => p[0] === x.dataset.p); Object.assign(S, { a, b, bg, clear: false }); save(); sync(); fit(); }));
$("#swap").addEventListener("click", () => { [S.a, S.bg] = [S.bg, S.a]; save(); sync(); });
(() => { let p; try { p = JSON.parse(localStorage.getItem("ed-palette-v1") || "null"); } catch {} if (!p?.pals?.length) return; const b = $("#fromPalette"); b.hidden = false;
  b.addEventListener("click", () => { const c = p.pals.map((x) => x[0]); S.a = c[0]; S.b = c[1] || c[0]; S.bg = c[c.length - 1]; S.clear = false; save(); sync(); fit(); toast("Palette Lab colours applied"); }); })();
$("#play").addEventListener("click", () => { playing = !playing; $("#playIco").setAttribute("d", playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"); dirty = true; });
const FMT = { size: (v) => v + " px", w: (v) => Math.round(v * 100) + "%", d: (v) => Math.round(v * 100) + "%", rot: (v) => v + "°", motion: (v) => (v ? "Drift" : "Still"), dur: (v) => v + "s", dir: (v) => v + "°" };
function sync() {
  for (const k of NUM) { const el = $("#" + k); if (document.activeElement !== el) el.value = String(S[k]); $("#" + k + "V").textContent = FMT[k](S[k]); }
  for (const k of ["a", "b", "bg"]) $("#" + k).value = S[k]; $("#clear").checked = S.clear; $("#canvas").value = S.canvas;
  $$("#types .ptype").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.t === S.type)));
  const uses = { b: ["polka", "diamonds", "cubes", "confetti"], d: ["plus", "waves", "zigzag", "truchet", "topo", "confetti"], seed: ["truchet", "topo", "confetti"] };
  $("#bRow").hidden = !uses.b.includes(S.type); $("#dRow").hidden = !uses.d.includes(S.type); $("#seed").hidden = $("#tbShuffle").hidden = !uses.seed.includes(S.type);
  $("#motionRows").hidden = !S.motion; $("#play").hidden = !S.motion; $$("[data-ex=mp4],[data-ex=webm],[data-ex=gif]").forEach((b) => (b.disabled = !S.motion));
  $("#vidNote").hidden = !!S.motion;
  const [W, H] = csize(); $("#exSize").textContent = `${W} × ${H}`; $('[data-ex="png2"]').disabled = W * 2 > 8192 || H * 2 > 8192;
  $("#cssOut").textContent = css();
  rebuild();
}

// ================================================================== export
function css() {
  const t = tile();
  if (!S.rot) return `.pattern {\n  background-color: ${S.clear ? "transparent" : S.bg};\n  background-image: ${uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${t.w}" height="${t.h}" viewBox="0 0 ${t.w} ${t.h}">${t.svg}</svg>`)};\n  background-size: ${f2(t.w)}px ${f2(t.h)}px;\n}`;
  return `.pattern {\n  background-color: ${S.clear ? "transparent" : S.bg};\n  /* rotated: one SVG that fills the element */\n  background-image: ${uri(`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><defs><pattern id="p" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse" patternTransform="rotate(${S.rot})">${t.svg}</pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>`)};\n}`;
}
const name = () => `pattern-${S.type}-${S.seed}`;
function progress(p, m) { $("#exbar").hidden = p == null; if (p != null) $("#exbar i").style.width = (p * 100).toFixed(1) + "%"; if (m != null) $("#exMsg").textContent = m; }
let ctl = null;
async function exportAs(kind) {
  if (busy) return; busy = true; ctl = new AbortController(); $$("[data-ex]").forEach((b) => (b.disabled = true)); $("#exCancel").hidden = !["mp4", "webm", "gif"].includes(kind);
  const [W0, H0] = csize(), tt = tile(), t1 = performance.now();
  try {
    let blob, fn;
    if (kind === "svgtile") { blob = new Blob([tileSVG(tt)], { type: "image/svg+xml" }); fn = `${name()}-tile.svg`; }
    else if (kind === "svg") { blob = new Blob([artSVG(W0, H0, tt)], { type: "image/svg+xml" }); fn = `${name()}-${W0}x${H0}.svg`; }
    else if (kind === "png" || kind === "png2") {
      const k = kind === "png2" ? 2 : 1, W = W0 * k, H = H0 * k; progress(0.4, `Rendering ${W} × ${H}…`); await X.tick();
      const c = document.createElement("canvas"); c.width = W; c.height = H; paint(c.getContext("2d"), W, H, await raster(tt, k), tt, k, 0);
      blob = await X.canvasBlob(c, "image/png"); fn = `${name()}-${W}x${H}.png`;
    } else {
      const fps = kind === "gif" ? 20 : 30, gk = kind === "gif" ? Math.min(1, 720 / Math.max(W0, H0)) : 1, W = X.even(W0 * gk), H = X.even(H0 * gk), N = Math.round(S.dur * fps);
      const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: kind === "gif" }), r = await raster(tt, W / W0);
      progress(0, `Encoding ${N} frames at ${W} × ${H}…`);
      const opts = { canvas: c, fps, frames: N, draw: (i) => paint(g, W, H, r, tt, W / W0, i / N), onProgress: (p) => progress(p), signal: ctl.signal };
      blob = kind === "gif" ? await X.encodeGIF(opts) : await X.encodeVideo({ ...opts, format: kind }); fn = `${name()}-loop-${W}x${H}.${kind}`;
    }
    download(blob, fn); progress(1, `Saved ${fn} · ${X.bytes(blob.size)} · ${((performance.now() - t1) / 1000).toFixed(1)}s`);
  } catch (e) { if (e.name === "AbortError") progress(null, "Cancelled"); else { console.error(e); progress(null, "Export failed: " + (e.message || e)); } }
  finally { busy = false; ctl = null; $$("[data-ex]").forEach((b) => (b.disabled = false)); $("#exCancel").hidden = true; sync(); dirty = true; }
}
$$("[data-ex]").forEach((b) => b.addEventListener("click", () => exportAs(b.dataset.ex)));
$("#exCancel").addEventListener("click", () => ctl?.abort());
$("#tbPng").addEventListener("click", () => exportAs("png"));
$("#cssCopy").addEventListener("click", () => copy(css(), "CSS copied"));
$("#svgCopy").addEventListener("click", () => copy(tileSVG(tile()), "SVG tile copied"));
$("#linkCopy").addEventListener("click", () => { history.replaceState(null, "", "#p=" + btoa(unescape(encodeURIComponent(JSON.stringify(S))))); copy(location.href, "Link copied — it opens this pattern"); });
X.capabilities().then((c) => { if (!c.mp4) $('[data-ex="mp4"]').disabled = true; if (!c.webm) $('[data-ex="webm"]').disabled = true; });

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  const ids = Object.keys(TYPES), i = ids.indexOf(S.type);
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); S.type = ids[(i + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length]; save(); sync(); }
  else if (e.key === "r" || e.key === "R") shuffle(); else if (e.key === "p" || e.key === "P") exportAs("png");
});
addEventListener("hashchange", () => { fromHash(); save(); sync(); fit(); });
shortcut("← →", "Previous / next pattern"); shortcut("R", "New random variation"); shortcut("P", "Save PNG");
command({ t: "Copy pattern as CSS background", i: "▦", k: "pattern css background svg tile", run: () => copy(css(), "CSS copied") });

thumbs(); sync(); fit(); requestAnimationFrame(loop);
