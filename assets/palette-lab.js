// Palette Lab — eternldraft. Harmonies in OKLCH, palettes from images, 50–950 scales, WCAG 2 + APCA contrast,
// colour-blindness simulation, live UI preview; exports CSS, Tailwind, SCSS, design tokens, SwiftUI, ASE, GPL, PNG.
import * as X from "/assets/kit/export.js";

const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-palette-v1", STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const STEP_L = [0.975, 0.945, 0.885, 0.805, 0.715, 0.63, 0.545, 0.465, 0.385, 0.305, 0.235];
const NAMES = ["primary", "secondary", "accent", "highlight", "neutral"];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ================================================================== colour math
const hex2rgb = (h) => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r) => "#" + r.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0")).join("");
const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fromLinS = (c) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function rgb2oklab([r, g, b]) {
  r = toLin(r); g = toLin(g); b = toLin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function oklab2linrgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const hex2lch = (h) => { const [L, a, b] = rgb2oklab(hex2rgb(h)); return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360]; };
const inGamut = (c) => c.every((v) => v >= -0.0005 && v <= 1.0005);
/** OKLCH → hex, reducing chroma until the colour fits in sRGB */
function lch2hex(L, C, H) {
  const at = (c) => oklab2linrgb([L, c * Math.cos((H * Math.PI) / 180), c * Math.sin((H * Math.PI) / 180)]);
  let rgb = at(C);
  if (!inGamut(rgb)) { let lo = 0, hi = C; for (let i = 0; i < 18; i++) { const mid = (lo + hi) / 2; inGamut(at(mid)) ? (lo = mid) : (hi = mid); } rgb = at(lo); }
  return rgb2hex(rgb.map((v) => fromLinS(clamp(v))));
}
const lum = (h) => { const [r, g, b] = hex2rgb(h).map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const wcag = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function apca(txt, bg) { // APCA-W3 0.0.98G-4g
  const sY = (h) => { const [r, g, b] = hex2rgb(h).map((v) => (v / 255) ** 2.4); return 0.2126729 * r + 0.7151522 * g + 0.072175 * b; };
  let t = sY(txt), b = sY(bg); const cl = (y) => (y > 0.022 ? y : y + (0.022 - y) ** 1.414); t = cl(t); b = cl(b);
  if (Math.abs(b - t) < 0.0005) return 0;
  if (b > t) { const s = (b ** 0.56 - t ** 0.57) * 1.14; return s < 0.1 ? 0 : (s - 0.027) * 100; }
  const s = (b ** 0.65 - t ** 0.62) * 1.14; return s > -0.1 ? 0 : (s + 0.027) * 100;
}
const bestText = (bg) => (wcag(bg, "#ffffff") >= wcag(bg, "#111111") ? "#ffffff" : "#111111");

// colour-vision simulation (Machado et al. 2009, severity 1) in linear sRGB
const CVD = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function sim(h) {
  if (S.sim === "none") return h; const l = hex2rgb(h).map(toLin);
  if (S.sim === "mono") { const y = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; return rgb2hex([y, y, y].map(fromLinS)); }
  const m = CVD[S.sim]; return rgb2hex(m.map((r) => fromLinS(clamp(r[0] * l[0] + r[1] * l[1] + r[2] * l[2]))));
}

/** 50–950 scale with the base colour placed exactly at its nearest step */
function scale(hex) {
  const [L, C, H] = hex2lch(hex), neutral = C < 0.03;
  const out = STEP_L.map((l) => { const edge = Math.abs(l - 0.6) / 0.4, c = neutral ? C : C * clamp(1 - edge * edge * 0.7, 0.18, 1.05); return lch2hex(l, c, H + (l - L) * (neutral ? 0 : -8)); });
  let best = 0; STEP_L.forEach((l, i) => { if (Math.abs(l - L) < Math.abs(STEP_L[best] - L)) best = i; }); out[best] = hex.toLowerCase();
  return { hex: out, base: best };
}

// ================================================================== state
const DEF = { pals: [["#0a84ff", "primary", false], ["#5e5ce6", "secondary", false], ["#ff9f0a", "accent", false], ["#30d158", "highlight", false], ["#6e6e78", "neutral", false]], harmony: "analogous", sim: "none", metric: "wcag", fmt: "css", scales: true, theme: "light" };
let S = structuredClone(DEF);
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const fromHash = () => { const m = location.hash.match(/^#p=([0-9a-f-]+)/i); if (!m) return; const hx = m[1].split("-").filter((x) => /^[0-9a-f]{6}$/i.test(x)).slice(0, 8); if (hx.length >= 2) S.pals = hx.map((h, i) => ["#" + h.toLowerCase(), NAMES[i] || "color-" + (i + 1), false]); };
fromHash();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const slug = (s, i) => (s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "color-" + (i + 1);

// ================================================================== generate
const HARM = {
  analogous: [[0, 0, 1], [-30, 0, 1], [30, 0, 1], [60, 0.12, 0.7], [0, 0, 0]],
  complementary: [[0, 0, 1], [180, 0, 1], [0, 0.2, 0.55], [180, -0.18, 0.8], [0, 0, 0]],
  triadic: [[0, 0, 1], [120, 0, 1], [240, 0, 1], [0, 0.22, 0.5], [0, 0, 0]],
  split: [[0, 0, 1], [150, 0, 1], [210, 0, 1], [0, 0.2, 0.5], [0, 0, 0]],
  tetradic: [[0, 0, 1], [90, 0, 1], [180, 0, 1], [270, 0, 1], [0, 0, 0]],
  mono: [[0, 0, 1], [0, -0.2, 0.9], [0, 0.18, 0.7], [0, 0.3, 0.35], [0, 0, 0]],
};
function generate(baseHex) {
  const r = Math.random, lockedBase = S.pals[0][2] ? S.pals[0][0] : null;
  const [L0, C0, H0] = hex2lch(baseHex || lockedBase || lch2hex(0.58 + r() * 0.12, 0.13 + r() * 0.07, r() * 360));
  const plan = HARM[S.harmony], next = [];
  for (let i = 0; i < 5; i++) {
    const old = S.pals[i]; if (old && old[2] && !(i === 0 && baseHex)) { next.push(old); continue; }
    const [dh, dl, ck] = plan[i], jitter = i ? (r() - 0.5) * 10 : 0;
    const hex = i === 4 ? lch2hex(0.48 + r() * 0.08, 0.012 + r() * 0.01, H0) : lch2hex(clamp(L0 + dl + (i ? (r() - 0.5) * 0.06 : 0), 0.25, 0.92), C0 * ck, (H0 + dh + jitter + 360) % 360);
    next.push([i === 0 ? (baseHex || lockedBase || hex) : hex, old?.[1] || NAMES[i], old?.[2] || false]);
  }
  S.pals = next; save(); renderAll();
}

// k-means in OKLab, seeded with k-means++
async function fromImage(file) {
  let bmp; try { bmp = await createImageBitmap(file); } catch { return toast("That image couldn’t be opened"); }
  const k = Math.min(1, 120 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data, px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) px.push(rgb2oklab([d[i], d[i + 1], d[i + 2]]));
  if (px.length < 5) return toast("That image has too few colours");
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2, K = 5;
  const cents = [px[Math.floor(px.length / 2)]];
  while (cents.length < K) { const ds = px.map((p) => Math.min(...cents.map((q) => dist(p, q)))), tot = ds.reduce((a, b) => a + b, 0); let t = Math.random() * tot, j = 0; while ((t -= ds[j]) > 0 && j < px.length - 1) j++; cents.push(px[j]); }
  let lab = new Array(px.length).fill(0);
  for (let it = 0; it < 14; it++) {
    lab = px.map((p) => { let b = 0, bd = Infinity; cents.forEach((q, i) => { const dd = dist(p, q); if (dd < bd) { bd = dd; b = i; } }); return b; });
    for (let i = 0; i < K; i++) { const m = px.filter((_, j) => lab[j] === i); if (m.length) cents[i] = [0, 1, 2].map((a) => m.reduce((s, p) => s + p[a], 0) / m.length); }
  }
  const count = cents.map((_, i) => lab.filter((x) => x === i).length), chroma = cents.map((q) => Math.hypot(q[1], q[2]));
  // the most colourful popular cluster leads; the greyest is the neutral
  const order = cents.map((_, i) => i).sort((a, b) => count[b] * (0.3 + chroma[b] * 6) - count[a] * (0.3 + chroma[a] * 6));
  const uniq = []; for (const i of order) if (count[i] && !uniq.some((j) => dist(cents[i], cents[j]) < 0.0025)) uniq.push(i);
  const greyest = uniq.slice().sort((a, b) => chroma[a] - chroma[b])[0], seq = uniq.length > 2 && chroma[greyest] < 0.06 ? [...uniq.filter((i) => i !== greyest), greyest] : uniq;
  if (seq.length < 2) return toast("That image is a single colour — try one with more variety");
  S.pals = seq.map((i, j) => [rgb2hex(oklab2linrgb(cents[i]).map((v) => fromLinS(clamp(v)))), S.pals[j]?.[1] || NAMES[j], false]);
  $("#imgPrev").src = URL.createObjectURL(file); $("#imgPrev").hidden = false;
  save(); renderAll(); toast("Palette taken from your image");
}

// ================================================================== render
function swatches() {
  $("#sw").innerHTML = S.pals.map(([hex, name, lock], i) => {
    const show = sim(hex), ink = bestText(show), [L, C, H] = hex2lch(hex);
    return `<div class="swc" style="background:${show};color:${ink}" data-i="${i}">
      <input class="swname" value="${name.replace(/"/g, "")}" aria-label="Name of colour ${i + 1}" spellcheck="false" style="color:${ink}">
      <label class="swhex"><input type="color" value="${hex}" aria-label="Edit colour ${i + 1}"><span>${hex.toUpperCase()}</span></label>
      <small>oklch(${(L * 100).toFixed(0)}% ${C.toFixed(3)} ${H.toFixed(0)})</small>
      <div class="swbtns"><button class="icon-btn sm" data-lock="${i}" aria-pressed="${lock}" aria-label="${lock ? "Unlock" : "Lock"} colour ${i + 1}" style="color:${ink}">${lock ? "🔒" : "🔓"}</button><button class="icon-btn sm" data-cp="${i}" aria-label="Copy ${hex}" style="color:${ink}">⧉</button>${S.pals.length > 2 ? `<button class="icon-btn sm" data-rm="${i}" aria-label="Remove colour ${i + 1}" style="color:${ink}">×</button>` : ""}</div>
    </div>`;
  }).join("") + (S.pals.length < 8 ? `<button class="swadd" id="swAdd" aria-label="Add colour">+</button>` : "");
}
function scales() {
  $("#scales").innerHTML = S.pals.map(([hex, name], i) => { const sc = scale(hex); return `<div class="srow"><b>${slug(name, i)}</b>${sc.hex.map((h, j) => `<button class="scell${j === sc.base ? " base" : ""}" data-hex="${h}" style="background:${sim(h)};color:${bestText(sim(h))}" title="${slug(name, i)}-${STEPS[j]} ${h}"><span>${STEPS[j]}</span><i>${h.slice(1)}</i></button>`).join("")}</div>`; }).join("");
}
function matrix() {
  const cols = [...S.pals.map(([h, n], i) => [h, slug(n, i)]), ["#ffffff", "white"], ["#000000", "black"]];
  const cell = (fg, bg) => {
    if (fg === bg) return `<td class="na">—</td>`;
    let v, lvl;
    if (S.metric === "apca") { v = Math.abs(apca(fg, bg)); lvl = v >= 75 ? "Body" : v >= 60 ? "Text" : v >= 45 ? "Large" : v >= 30 ? "UI" : "Fail"; }
    else { v = wcag(fg, bg); lvl = v >= 7 ? "AAA" : v >= 4.5 ? "AA" : v >= 3 ? "AA Large" : "Fail"; }
    return `<td style="background:${sim(bg)};color:${sim(fg)}"><b>Aa</b><span>${S.metric === "apca" ? "Lc " + v.toFixed(0) : v.toFixed(2)}</span><em class="${lvl === "Fail" ? "bad" : lvl === "AAA" || lvl === "Body" ? "good" : ""}">${lvl}</em></td>`;
  };
  $("#matrix").innerHTML = `<thead><tr><th scope="col">Text ↓ / Background →</th>${cols.map(([h, n]) => `<th scope="col"><i style="background:${sim(h)}"></i>${n}</th>`).join("")}</tr></thead><tbody>${cols.map(([f, n]) => `<tr><th scope="row"><i style="background:${sim(f)}"></i>${n}</th>${cols.map(([b]) => cell(f, b)).join("")}</tr>`).join("")}</tbody>`;
  const pairs = []; for (const [f] of cols) for (const [b] of cols) if (f !== b) pairs.push(wcag(f, b));
  $("#passCount").textContent = `${pairs.filter((x) => x >= 4.5).length} of ${pairs.length} pairs pass WCAG AA for body text`;
}
function preview() {
  const P = S.pals.map(([h]) => scale(h).hex), pri = S.pals[0][0], acc = (S.pals[2] || S.pals[1])[0], neu = P[P.length - 1], dark = S.theme === "dark";
  const v = { bg: dark ? neu[10] : neu[0], card: dark ? neu[9] : "#ffffff", ink: dark ? neu[0] : neu[10], sub: dark ? neu[3] : neu[6], line: dark ? neu[8] : neu[2], pri, priInk: bestText(pri), soft: dark ? P[0][9] : P[0][1], softInk: dark ? P[0][2] : P[0][8], acc, accInk: bestText(acc) };
  const el = $("#ui"); for (const [k, c] of Object.entries(v)) el.style.setProperty("--u-" + k, sim(c));
  $("#uiRatio").textContent = `Body text ${wcag(v.ink, v.bg).toFixed(1)}:1 · Button ${wcag(v.priInk, v.pri).toFixed(1)}:1`;
}

// ================================================================== export
function tokens() { return S.pals.map(([h, n], i) => ({ name: slug(n, i), base: h.toLowerCase(), sc: scale(h).hex })); }
function code(fmt = S.fmt) {
  const T = tokens(), sc = S.scales;
  if (fmt === "css") return `:root {\n${T.map((t) => (sc ? t.sc.map((h, j) => `  --${t.name}-${STEPS[j]}: ${h};`).join("\n") + "\n" : "") + `  --${t.name}: ${t.base};`).join("\n")}\n}`;
  if (fmt === "tw4") return `@theme {\n${T.map((t) => (sc ? t.sc.map((h, j) => `  --color-${t.name}-${STEPS[j]}: ${h};`).join("\n") + "\n" : "") + `  --color-${t.name}: ${t.base};`).join("\n")}\n}`;
  if (fmt === "tw3") return `/** @type {import('tailwindcss').Config} */\nexport default {\n  theme: {\n    extend: {\n      colors: {\n${T.map((t) => `        ${t.name.includes("-") ? `"${t.name}"` : t.name}: {\n${sc ? t.sc.map((h, j) => `          ${STEPS[j]}: "${h}",`).join("\n") + "\n" : ""}          DEFAULT: "${t.base}",\n        },`).join("\n")}\n      },\n    },\n  },\n};`;
  if (fmt === "scss") return T.map((t) => (sc ? t.sc.map((h, j) => `$${t.name}-${STEPS[j]}: ${h};`).join("\n") + "\n" : "") + `$${t.name}: ${t.base};`).join("\n\n");
  if (fmt === "json") { const o = {}; for (const t of T) { o[t.name] = sc ? Object.fromEntries([...t.sc.map((h, j) => [STEPS[j], { $type: "color", $value: h }]), ["DEFAULT", { $type: "color", $value: t.base }]]) : { $type: "color", $value: t.base }; } return JSON.stringify({ color: o }, null, 2); }
  if (fmt === "swift") { const cc = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase()), f = (h) => { const [r, g, b] = hex2rgb(h).map((v) => (v / 255).toFixed(3)); return `Color(red: ${r}, green: ${g}, blue: ${b})`; };
    return `import SwiftUI\n\nextension Color {\n${T.map((t) => `    static let ${cc(t.name)} = ${f(t.base)}` + (sc ? "\n" + t.sc.map((h, j) => `    static let ${cc(t.name)}${STEPS[j]} = ${f(h)}`).join("\n") : "")).join("\n")}\n}`; }
  return "";
}
function allColors() { const out = []; for (const t of tokens()) { out.push([t.name, t.base]); if (S.scales) t.sc.forEach((h, j) => out.push([`${t.name}-${STEPS[j]}`, h])); } return out; }
function ase() {
  const cols = allColors(), parts = [], u16 = (v) => [v >> 8, v & 255], u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  const f32 = (v) => { const b = new DataView(new ArrayBuffer(4)); b.setFloat32(0, v); return [...new Uint8Array(b.buffer)]; };
  for (const [n, h] of cols) {
    const name = [...n].flatMap((c) => u16(c.charCodeAt(0))).concat([0, 0]), body = [...u16(n.length + 1), ...name, ..."RGB ".split("").map((c) => c.charCodeAt(0)), ...hex2rgb(h).flatMap((v) => f32(v / 255)), ...u16(2)];
    parts.push(...u16(1), ...u32(body.length), ...body);
  }
  return new Uint8Array([..."ASEF".split("").map((c) => c.charCodeAt(0)), ...u16(1), ...u16(0), ...u32(cols.length), ...parts]);
}
const gpl = () => `GIMP Palette\nName: eternldraft palette\nColumns: ${S.scales ? 12 : S.pals.length}\n#\n` + allColors().map(([n, h]) => `${hex2rgb(h).map((v) => String(v).padStart(3)).join(" ")}\t${n}`).join("\n") + "\n";
function sheet() {
  const T = tokens(), cw = 120, rh = S.scales ? 150 : 240, c = document.createElement("canvas"), cols = S.scales ? 12 : T.length;
  c.width = 40 + cols * cw + 40; c.height = 40 + (S.scales ? T.length : 1) * (rh + 20) + 20; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  const box = (x, y, h, label) => { g.fillStyle = h; g.fillRect(x, y, cw - 8, rh - 50); g.fillStyle = "#1d1d1f"; g.font = "600 14px -apple-system, system-ui, sans-serif"; g.fillText(label, x, y + rh - 30); g.fillStyle = "#6e6e73"; g.font = "13px ui-monospace, Menlo, monospace"; g.fillText(h.toUpperCase(), x, y + rh - 12); };
  if (!S.scales) T.forEach((t, i) => box(40 + i * cw, 40, t.base, t.name));
  else T.forEach((t, r) => { const y = 40 + r * (rh + 20); box(40, y, t.base, t.name); t.sc.forEach((h, j) => box(40 + (j + 1) * cw, y, h, String(STEPS[j]))); });
  return X.canvasBlob(c, "image/png");
}
const EXT = { css: "palette.css", tw4: "tailwind-theme.css", tw3: "tailwind.config.js", scss: "_palette.scss", json: "palette.tokens.json", swift: "Color+Palette.swift" };

// ================================================================== wiring
function renderAll() { swatches(); scales(); matrix(); preview(); $("#codeOut").textContent = code(); syncCtl(); }
function syncCtl() {
  for (const [id, k] of [["#harm", "harmony"], ["#sims", "sim"], ["#metrics", "metric"], ["#themes", "theme"]]) $$(id + " button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S[k])));
  $("#fmt").value = S.fmt; $("#incScales").checked = S.scales; $("#baseIn").value = S.pals[0][0];
  $("#simNote").hidden = S.sim === "none";
}
$("#sw").addEventListener("input", (e) => {
  const card = e.target.closest(".swc"); if (!card) return; const i = +card.dataset.i;
  if (e.target.type === "color") {
    const h = (S.pals[i][0] = e.target.value), show = sim(h), ink = bestText(show), [L, C, H] = hex2lch(h); save();
    card.style.background = show; card.style.color = ink; card.querySelector(".swhex span").textContent = h.toUpperCase(); card.querySelector("small").textContent = `oklch(${(L * 100).toFixed(0)}% ${C.toFixed(3)} ${H.toFixed(0)})`;
    card.querySelectorAll(".swname,.icon-btn").forEach((x) => (x.style.color = ink));
    cancelAnimationFrame(renderAll.t); renderAll.t = requestAnimationFrame(() => { scales(); matrix(); preview(); $("#codeOut").textContent = code(); $("#baseIn").value = S.pals[0][0]; });
  }
  else if (e.target.classList.contains("swname")) { S.pals[i][1] = e.target.value; save(); scales(); matrix(); $("#codeOut").textContent = code(); }
});
$("#sw").addEventListener("change", (e) => { if (e.target.type === "color") swatches(); });
$("#sw").addEventListener("click", (e) => {
  const l = e.target.closest("[data-lock]"), cp = e.target.closest("[data-cp]"), rm = e.target.closest("[data-rm]");
  if (l) { const i = +l.dataset.lock; S.pals[i][2] = !S.pals[i][2]; save(); swatches(); }
  else if (cp) copy(S.pals[+cp.dataset.cp][0], `${S.pals[+cp.dataset.cp][0]} copied`);
  else if (rm) { S.pals.splice(+rm.dataset.rm, 1); save(); renderAll(); }
  else if (e.target.id === "swAdd") { const [L, C, H] = hex2lch(S.pals[0][0]); S.pals.push([lch2hex(L, C, (H + 40 + Math.random() * 60) % 360), "color-" + (S.pals.length + 1), false]); save(); renderAll(); }
});
$("#scales").addEventListener("click", (e) => { const c = e.target.closest(".scell"); if (c) copy(c.dataset.hex, `${c.dataset.hex} copied`); });
for (const [id, k, re] of [["#harm", "harmony", true], ["#sims", "sim"], ["#metrics", "metric"], ["#themes", "theme"]]) $$(id + " button").forEach((b) => b.addEventListener("click", () => { S[k] = b.dataset.v; save(); if (re) generate(S.pals[0][0]); else renderAll(); }));
$("#genBtn").addEventListener("click", () => generate()); $("#tbGen").addEventListener("click", () => generate());
$("#baseIn").addEventListener("change", (e) => generate(e.target.value));
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); $("#codeOut").textContent = code(); });
$("#incScales").addEventListener("change", (e) => { S.scales = e.target.checked; save(); $("#codeOut").textContent = code(); });
$("#codeCopy").addEventListener("click", () => copy(code(), "Code copied"));
$("#codeDl").addEventListener("click", () => download(new Blob([code()], { type: "text/plain" }), EXT[S.fmt]));
$("#aseDl").addEventListener("click", () => download(new Blob([ase()], { type: "application/octet-stream" }), "palette.ase"));
$("#gplDl").addEventListener("click", () => download(new Blob([gpl()], { type: "text/plain" }), "palette.gpl"));
$("#pngDl").addEventListener("click", async () => download(await sheet(), "palette.png"));
$("#zipDl").addEventListener("click", async () => {
  const files = Object.entries(EXT).map(([f, n]) => ({ name: n, data: code(f) }));
  files.push({ name: "palette.ase", data: ase() }, { name: "palette.gpl", data: gpl() }, { name: "palette.png", data: new Uint8Array(await (await sheet()).arrayBuffer()) });
  download(X.makeZip(files), "palette.zip");
});
$("#tbShare").addEventListener("click", () => { history.replaceState(null, "", "#p=" + S.pals.map(([h]) => h.slice(1)).join("-")); copy(location.href, "Link copied — it opens this palette"); });
$("#toGradient").addEventListener("click", () => {
  let g = {}; try { g = JSON.parse(localStorage.getItem("ed-gradient-v1") || "{}"); } catch {}
  const pos = [[0.15, 0.2], [0.85, 0.15], [0.75, 0.85], [0.2, 0.8], [0.5, 0.5], [0.4, 0.1], [0.6, 0.9], [0.9, 0.5]];
  g.mode = "mesh"; g.pts = S.pals.slice(0, 8).map(([h], i) => [h, ...pos[i]]); localStorage.setItem("ed-gradient-v1", JSON.stringify(g)); location.href = "/gradients";
});
const drop = $("#imgDrop"), fin = $("#imgIn");
drop.addEventListener("click", () => fin.click()); drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fin.click(); } });
fin.addEventListener("change", () => { if (fin.files[0]) fromImage(fin.files[0]); fin.value = ""; });
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => { const f = e.dataTransfer?.files?.[0]; if (f) fromImage(f); });
addEventListener("paste", (e) => { const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/")); if (it) { e.preventDefault(); fromImage(it.getAsFile()); return; } const t = e.clipboardData?.getData("text") || ""; const hx = t.match(/#?[0-9a-f]{6}\b/gi); if (hx && !e.target.closest?.("input,textarea")) { e.preventDefault(); S.pals = hx.slice(0, 8).map((h, i) => ["#" + h.replace("#", "").toLowerCase(), NAMES[i] || "color-" + (i + 1), false]); if (S.pals.length < 2) S.pals.push(["#ffffff", "neutral", false]); save(); renderAll(); toast("Colours pasted"); } });
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.code === "Space") { e.preventDefault(); generate(); } else if (e.key >= "1" && e.key <= "8" && S.pals[+e.key - 1]) { S.pals[+e.key - 1][2] = !S.pals[+e.key - 1][2]; save(); swatches(); }
});
addEventListener("hashchange", () => { fromHash(); save(); renderAll(); });
shortcut("Space", "New palette (locked colours stay)"); shortcut("1 – 8", "Lock / unlock a colour"); shortcut("⌘V", "Paste an image or hex codes");
command({ t: "New colour palette", i: "◐", k: "palette colors random generate", run: () => generate() });
command({ t: "Copy palette as CSS variables", i: "{}", k: "css variables palette tokens", run: () => copy(code("css"), "CSS copied") });
renderAll();
