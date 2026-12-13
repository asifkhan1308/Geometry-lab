// Motion Studio — eternldraft. Template animations + After Effects imports (Lottie, PNG sequences, video)
// → transparent WebM, MP4, GIF, PNG sequences and embed code. Everything renders on this device.
import { TEMPLATES, CATEGORIES, byId, E, readable } from "/assets/kit/templates.js";
import * as X from "/assets/kit/export.js";
import { SYSTEM_FONTS, loadSavedFonts, saveFont, fontCSS, get as sget, set as sset, del as sdel } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, dropZone, paintAll, stamp, sheet, command, shortcut } = window.ED;
const KEY = "ed-motion-studio-v1";
const PALETTES = {
  Electric: ["#0a84ff", "#ff375f", "#ffd60a", "#ffffff", "#0b0b0f"],
  Sunset: ["#ff6b35", "#f7c59f", "#ef476f", "#fffaf0", "#2a1e3f"],
  Mint: ["#2ec4b6", "#cbf3f0", "#ff9f1c", "#0b2027", "#f4fffd"],
  Mono: ["#ffffff", "#8e8e93", "#3a3a3c", "#ffffff", "#000000"],
  Neon: ["#39ff14", "#ff00e5", "#00e5ff", "#ffffff", "#07070c"],
  Paper: ["#d62828", "#003049", "#f77f00", "#111111", "#f4efe6"],
};
const DEF = () => ({ tpl: "kinetic", texts: {}, subs: {}, c1: "#0a84ff", c2: "#ff375f", c3: "#ffd60a", ink: "#ffffff", bgc: "#0b0b0f", bgmode: "solid", font: "System Sans", font2: "System Sans", durs: {}, ease: "outCubic", size: "1920x1080", cw: 1920, ch: 1080, fps: 30, tint: false, autoSize: true, exp: { fmt: "webm", alpha: true, gifW: 480 } });
let S = DEF();
try { S = Object.assign(DEF(), JSON.parse(localStorage.getItem(KEY) || "{}")); S.exp = Object.assign(DEF().exp, S.exp); } catch {}
let saveT; const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }, 250); };

const cv = $("#cv"), ctx = cv.getContext("2d"), frame = $("#mframe");
let logo = null, three = null, src = null;   // src: imported animation (lottie / frames / video)
let playing = true, t = 0, last = performance.now();

// ------------------------------------------------------------------ easing (presets + saved curves from Easing Curves)
const EASES = { outCubic: "Ease out (cubic)", outExpo: "Ease out (expo)", outQuint: "Ease out (quint)", inOutCubic: "Ease in-out", outBack: "Back (overshoot)", outElastic: "Elastic", linear: "Linear" };
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X1 = (u) => ((ax * u + bx) * u + cx) * u, Y = (u) => ((ay * u + by) * u + cy) * u;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, u = x; for (let i = 0; i < 30; i++) { const v = X1(u); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = u; else hi = u; u = (lo + hi) / 2; } return Y(u); };
}
function spring({ m = 1, k = 180, c = 14 }) {
  const w = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m)), wd = w * Math.sqrt(Math.max(1e-6, 1 - z * z)), T = 6 / Math.max(0.5, z * w);
  return (x) => (x >= 1 ? 1 : z < 1 ? 1 - Math.exp(-z * w * x * T) * (Math.cos(wd * x * T) + ((z * w) / wd) * Math.sin(wd * x * T)) : 1 - (1 + w * x * T) * Math.exp(-w * x * T));
}
let myCurves = []; try { myCurves = JSON.parse(localStorage.getItem("ed-motion-lib-v1") || "[]"); } catch {}
function easeFn() {
  if (S.ease.startsWith("lib:")) { const c = myCurves[+S.ease.slice(4)]; if (c) return c.mode === "spring" ? spring(c.spring || {}) : bezier(...c.b); }
  return E[S.ease] || E.outCubic;
}

// ------------------------------------------------------------------ props for templates
const tpl = () => byId(S.tpl) || TEMPLATES[0];
const dur = () => (src ? src.total : S.durs[S.tpl] ?? tpl().dur);
const size = () => (S.size === "custom" ? [X.even(S.cw), X.even(S.ch)] : S.size.split("x").map(Number));
function props(transparent) {
  const T = tpl();
  return {
    text: S.texts[T.id] ?? "", sub: S.subs[T.id] ?? "", c1: S.c1, c2: S.c2, c3: S.c3, ink: S.ink,
    bg: transparent ? null : S.bgc, font: fontCSS(S.font), font2: fontCSS(S.font2), logo, dur: dur(), ease: easeFn(),
    tintLogo: S.tint, three, palette: [S.c1, S.c2, S.c3, S.ink, S.bgc],
  };
}
const DEFAULT_TEXT = { kinetic: "Make it move", typewriter: "Hello, world.", letters: "POP!", gradient: "Gradient", glitch: "GLITCH", counter: "12,500+", highlight: "Design that works", outline: "OUTLINE", lowerthird: "Alex Morgan", caption: "This is how captions should look", quote: "Simplicity is the ultimate sophistication.", cta: "Get started →", toast: "New message", live: "LIVE", logoReveal: "", typeSpecimen: "", paletteReveal: "", blurIn: "Into focus", scramble: "DECODED", wave: "Good vibes", barWipe: "Breaking news", splitLine: "Split the line", neon: "OPEN LATE", wordStack: "Think. Make. Ship.", letterFlip: "FLIP", tracking: "Breathe", underline: "Underlined", rotator: "Brands, Motion, Interfaces, Stories", strokeDraw: "Draw", countdown: "", subscribe: "Subscribe", zoomText: "IMPACT", shadowPop: "RETRO", boxReveal: "Revealed", dropLetters: "Bouncy", echo: "ECHO", marquee: "New collection", liquid: "FILL UP", stackRepeat: "REPEAT", slideLines: "Two lines", circleText: "Made with care", endCard: "Thanks for watching", poll: "Which do you prefer?", stats: "120K, 4.9★, 35+", chat: "Hey! Did you see the new site?|Yes — the motion templates are wild|Sending it to the team now 🚀", story: "New drop this Friday", saleBadge: "-50%", follow: "@eternldraft", stars: "4.5", steps: "Upload, Customize, Export", bell: "3" };
const DEFAULT_SUB = { lowerthird: "Creative Director", toast: "Your export is ready to download", counter: "happy customers", quote: "Leonardo da Vinci", blurIn: "A short subtitle", tracking: "Less is more", splitLine: "and come back together", rotator: "We design", slideLines: "that cross paths", poll: "Light mode, Dark mode, Both", stats: "Downloads, Rating, Countries", story: "@eternldraft", saleBadge: "SALE", follow: "eternldraft Studio" };

// ------------------------------------------------------------------ rendering
let busy = false;
async function renderAt(c, x, time, W, H, transparent) {
  if (src) return renderSource(x, time, W, H, transparent);
  const P = props(transparent);
  if (!P.text && DEFAULT_TEXT[S.tpl] !== undefined && S.texts[S.tpl] === undefined) P.text = DEFAULT_TEXT[S.tpl];
  if (!P.sub && S.subs[S.tpl] === undefined && DEFAULT_SUB[S.tpl]) P.sub = DEFAULT_SUB[S.tpl];
  x.save(); tpl().draw(x, time, W, H, P); x.restore();
}
function fitRect(sw, sh, W, H, mode) {
  if (mode === "native") return [0, 0, W, H];
  const k = mode === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh), w = sw * k, h = sh * k;
  return [(W - w) / 2, (H - h) / 2, w, h];
}
function srcTime(time) {
  const A = src.a, D = Math.max(1 / 60, src.b - src.a), L = src.pingpong ? 2 * D : D;
  let u = ((time % L) + L) % L; if (src.pingpong && u > D) u = 2 * D - u;
  return A + Math.min(u, D - 1e-4);
}
let keyCanvas = null;
async function renderSource(x, time, W, H, transparent) {
  x.clearRect(0, 0, W, H); if (!transparent) { x.fillStyle = S.bgc; x.fillRect(0, 0, W, H); }
  const st = srcTime(time); let img = null, sw = src.w, sh = src.h;
  if (src.type === "lottie") { src.anim.goToAndStop(Math.min(src.frames - 1, st * src.fps), true); img = src.canvas; }
  else if (src.type === "frames") img = src.imgs[Math.min(src.imgs.length - 1, Math.floor(st * src.fps))];
  else if (src.type === "video") img = await src.v.frameAt(st);
  if (!img) return;
  if (src.key && src.key !== "none") img = chroma(img, sw, sh);
  const [dx, dy, dw, dh] = fitRect(sw, sh, W, H, src.fit);
  x.drawImage(img, dx, dy, dw, dh);
}
// green / blue / black / white / custom keying with soft edges and spill suppression
function chroma(img, w, h) {
  if (!keyCanvas || keyCanvas.width !== w || keyCanvas.height !== h) keyCanvas = new OffscreenCanvas(w, h);
  const k = keyCanvas.getContext("2d", { willReadFrequently: true }); k.clearRect(0, 0, w, h); k.drawImage(img, 0, 0, w, h);
  const id = k.getImageData(0, 0, w, h), d = id.data, tol = src.tol, soft = Math.max(0.001, src.soft), mode = src.key;
  const kc = mode === "green" ? [0, 255, 0] : mode === "blue" ? [0, 0, 255] : hexRGB(src.keyCol);
  const ycc = (r, g, b) => [-0.1687 * r - 0.3313 * g + 0.5 * b, 0.5 * r - 0.4187 * g - 0.0813 * b];
  const [kb, kr] = ycc(...kc), kn = Math.hypot(kb, kr) || 1;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]; let a;
    if (mode === "black") { const m = Math.max(r, g, b) / 255; a = Math.min(1, m / Math.max(0.02, 1 - tol)); if (a > 0) { d[i] = Math.min(255, r / a); d[i + 1] = Math.min(255, g / a); d[i + 2] = Math.min(255, b / a); } }
    else if (mode === "white") { const m = 1 - Math.min(r, g, b) / 255; a = Math.min(1, m / Math.max(0.02, 1 - tol)); }
    else {
      const [cb, cr] = ycc(r, g, b), dist = Math.hypot(cb - kb, cr - kr) / (kn * 1.6);
      a = Math.min(1, Math.max(0, (dist - tol) / soft));
      if (a < 1 && mode === "green") d[i + 1] = Math.min(g, Math.max(r, b) * 1.05);
      if (a < 1 && mode === "blue") d[i + 2] = Math.min(b, Math.max(r, g) * 1.05);
    }
    d[i + 3] = Math.round(d[i + 3] * a);
  }
  k.putImageData(id, 0, 0); return keyCanvas;
}
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

// ------------------------------------------------------------------ preview loop
function setCanvasSize() {
  const [W, H] = size();
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const st = $("#mstage").getBoundingClientRect(), maxW = st.width, maxH = Math.max(260, Math.min(st.height || 520, innerHeight - 260));
  const k = Math.min(maxW / W, maxH / H); frame.style.width = Math.round(W * k) + "px"; frame.style.height = Math.round(H * k) + "px";
}
new ResizeObserver(setCanvasSize).observe($("#mstage"));
let drawing = false;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (busy) return;
  const D = dur();
  if (playing) t = (t + dt) % D;
  if (drawing) return;
  drawing = true;
  renderAt(cv, ctx, t, cv.width, cv.height, S.bgmode === "none").catch((e) => console.warn(e)).finally(() => { drawing = false; });
  $("#scrub").value = Math.round((t / D) * 1000);
  $("#tcode").textContent = `${t.toFixed(2)} / ${D.toFixed(2)}s`;
}
requestAnimationFrame(loop);
function setPlaying(p) { playing = p; $("#playIco").setAttribute("d", p ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"); $("#play").setAttribute("aria-label", p ? "Pause" : "Play"); }
$("#play").addEventListener("click", () => setPlaying(!playing));
$("#scrub").addEventListener("input", (e) => { setPlaying(false); t = (+e.target.value / 1000) * dur(); });

// ------------------------------------------------------------------ template gallery with live thumbnails
let cat = "All";
function buildCats() {
  $("#cats").innerHTML = ["All", ...CATEGORIES].map((c) => `<button class="chip" data-cat="${c}" aria-pressed="${c === cat}">${c}</button>`).join("");
  $$("#cats .chip").forEach((b) => b.addEventListener("click", () => { cat = b.dataset.cat; buildCats(); buildGrid(); }));
}
const thumbs = [];
function buildGrid() {
  const list = TEMPLATES.filter((x) => cat === "All" || x.cat === cat);
  $("#tgrid").innerHTML = list.map((x) => `<button class="tcard" role="option" data-tpl="${x.id}" aria-selected="${x.id === S.tpl && !src}"><canvas width="240" height="150" aria-hidden="true"></canvas><b>${x.name}</b><small>${x.desc || ""}</small></button>`).join("");
  thumbs.length = 0;
  $$("#tgrid .tcard").forEach((b) => { const c = b.querySelector("canvas"); thumbs.push({ id: b.dataset.tpl, c, hover: false }); b.addEventListener("click", () => pickTemplate(b.dataset.tpl)); b.addEventListener("pointerenter", () => (thumbs.find((x) => x.c === c).hover = true)); b.addEventListener("pointerleave", () => (thumbs.find((x) => x.c === c).hover = false)); });
  drawThumbs(true);
}
function drawThumbs(all) {
  for (const th of thumbs) {
    if (!all && !th.hover) continue;
    const T = byId(th.id), x = th.c.getContext("2d"), P = { ...props(false), dur: T.dur, ease: E.outCubic, text: DEFAULT_TEXT[T.id] ?? "", sub: DEFAULT_SUB[T.id] ?? "", three: null };
    if (T.needs3d) { x.fillStyle = S.bgc; x.fillRect(0, 0, 240, 150); x.fillStyle = S.c1; x.font = "700 26px system-ui"; x.textAlign = "center"; x.fillText("3D", 120, 84); x.textAlign = "start"; continue; }
    const tt = th.hover ? (performance.now() / 1000) % T.dur : T.dur * (T.loop ? 0.3 : 0.5);
    try { x.save(); T.draw(x, tt, 240, 150, P); x.restore(); } catch (e) { x.restore(); }
  }
}
(function thumbLoop() { drawThumbs(false); setTimeout(() => requestAnimationFrame(thumbLoop), 33); })();
async function pickTemplate(id) {
  src = null; $("#srcOpts").hidden = true; S.tpl = id; const T = tpl();
  if (T.size && S.autoSize !== false) { S.size = T.size.join("x"); S.autoSize = true; }
  else if (!T.size && S.autoSize) { S.size = "1920x1080"; }
  if (T.needs3d) await ensure3D();
  t = 0; setPlaying(true); save(); sync(); buildGrid();
}

// ------------------------------------------------------------------ 3D (lazy)
let L3D = null, logoShapes = null;
async function ensure3D() {
  if (three) return;
  try {
    L3D ||= await import("/assets/kit/logo3d.js");
    three = new L3D.Logo3D(); three.setLook("holo", { c1: S.c1, c2: S.c2 });
    await shapes3D();
  } catch (e) { console.error(e); toast("3D needs WebGL — try another template"); }
}
async function shapes3D() {
  if (!three) return;
  try {
    if (logoFile) logoShapes = (await L3D.readLogo(logoFile)).shapes;
    else { const svg = await (await fetch("/logo.svg")).text(); logoShapes = L3D.shapesFromSVG(svg); }
    three.setShapes(logoShapes, { depth: 0.16, bevel: 0.03 });
  } catch (e) { console.warn(e); toast("Couldn’t turn this logo into 3D — " + e.message); }
}

// ------------------------------------------------------------------ content, logo, fonts
let logoFile = null;
async function setLogo(file, quiet) {
  try {
    const url = await new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = j; fr.readAsDataURL(file); });
    const img = new Image(); img.src = url; await img.decode();
    logo = img; logoFile = file; $("#logoPrev").src = url; $("#logoClear").hidden = false;
    await sset("motion-logo", file);
    if (three) await shapes3D();
    if (!quiet) { toast("Logo added — try the Logo templates"); if (tpl().cat !== "Logo" && !src) { cat = "Logo"; buildCats(); buildGrid(); } }
  } catch (e) { toast("Couldn’t read that image"); }
}
dropZone($("#logoDrop"), "image/svg+xml,image/png,image/webp,image/jpeg,.svg", (f) => setLogo(f));
$("#logoClear").addEventListener("click", async () => { logo = null; logoFile = null; $("#logoPrev").src = "/logo.svg"; $("#logoClear").hidden = true; await sdel("motion-logo"); if (three) shapes3D(); });
$("#tintLogo").addEventListener("change", (e) => { S.tint = e.target.value === "1"; save(); });
function fontOptions(saved) {
  const opts = [...Object.keys(SYSTEM_FONTS), ...saved];
  for (const id of ["font", "font2"]) { const sel = $("#" + id); sel.innerHTML = opts.map((o) => `<option${o === S[id] ? " selected" : ""}>${o}</option>`).join(""); if (!opts.includes(S[id])) S[id] = "System Sans"; sel.value = S[id]; }
}
let savedFonts = [];
dropZone($("#fontDrop"), ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2", async (f) => {
  try { const name = await saveFont(f); if (!savedFonts.includes(name)) savedFonts.push(name); S.font = name; fontOptions(savedFonts); save(); toast(`“${name}” added — it stays on this device`); }
  catch (e) { toast("Couldn’t load that font file"); }
});
["font", "font2"].forEach((id) => $("#" + id).addEventListener("change", (e) => { S[id] = e.target.value; save(); }));
$("#txt").addEventListener("input", (e) => { S.texts[S.tpl] = e.target.value; save(); });
$("#sub").addEventListener("input", (e) => { S.subs[S.tpl] = e.target.value; save(); });

// colours
["c1", "c2", "c3", "ink", "bgc"].forEach((id) => $("#" + id).addEventListener("input", (e) => { S[id] = e.target.value; save(); thumbsSoon(); if (three && id === "c1") three.setLook(three.look, { c1: S.c1, c2: S.c2 }); }));
let thT; const thumbsSoon = () => { clearTimeout(thT); thT = setTimeout(() => drawThumbs(true), 120); };
$("#bgmode").addEventListener("change", (e) => { S.bgmode = e.target.value; save(); });
$("#pals").innerHTML = Object.entries(PALETTES).map(([n, p]) => `<button class="chip" data-pal="${n}"><span style="display:inline-flex;gap:2px;margin-right:6px">${p.slice(0, 3).map((c) => `<i style="width:9px;height:9px;border-radius:50%;background:${c};display:inline-block"></i>`).join("")}</span>${n}</button>`).join("");
$$("#pals .chip").forEach((b) => b.addEventListener("click", () => { [S.c1, S.c2, S.c3, S.ink, S.bgc] = PALETTES[b.dataset.pal]; save(); sync(); thumbsSoon(); }));

// timing & canvas
$("#dur").addEventListener("input", (e) => { if (src) return; S.durs[S.tpl] = +e.target.value; $("#durV").textContent = (+e.target.value).toFixed(1) + "s"; save(); });
$("#ease").addEventListener("change", (e) => { S.ease = e.target.value; save(); });
$("#size").addEventListener("change", (e) => { S.size = e.target.value; S.autoSize = false; $("#customSize").hidden = S.size !== "custom"; save(); setCanvasSize(); updateEmbed(); });
["cw", "ch"].forEach((id) => $("#" + id).addEventListener("change", (e) => { S[id] = Math.max(64, Math.min(3840, +e.target.value || 1080)); save(); setCanvasSize(); updateEmbed(); }));
$("#fps").addEventListener("change", (e) => { S.fps = +e.target.value; save(); });

function sync() {
  const T = tpl();
  $("#txt").value = S.texts[T.id] ?? ""; $("#txt").placeholder = DEFAULT_TEXT[T.id] || "Your words";
  $("#sub").value = S.subs[T.id] ?? ""; $("#sub").placeholder = DEFAULT_SUB[T.id] || "Optional";
  $("#txtL").textContent = T.fields?.text || "Text"; $("#subL").textContent = T.fields?.sub || "Subtext";
  ["c1", "c2", "c3", "ink", "bgc"].forEach((id) => ($("#" + id).value = S[id]));
  $("#bgmode").value = S.bgmode; $("#tintLogo").value = S.tint ? "1" : "0";
  $("#dur").value = dur(); $("#dur").disabled = !!src; $("#durV").textContent = dur().toFixed(1) + "s";
  $("#ease").innerHTML = Object.entries(EASES).map(([k, v]) => `<option value="${k}">${v}</option>`).join("") + (myCurves.length ? `<optgroup label="My curves">${myCurves.map((c, i) => `<option value="lib:${i}">${esc(c.name)}</option>`).join("")}</optgroup>` : "");
  $("#ease").value = S.ease; if ($("#ease").value !== S.ease) { S.ease = "outCubic"; $("#ease").value = S.ease; }
  if (![...$("#size").options].some((o) => o.value === S.size)) { const [w, h] = S.size.split("x"); S.cw = +w; S.ch = +h; S.size = "custom"; }
  $("#size").value = S.size; $("#customSize").hidden = S.size !== "custom"; $("#cw").value = S.cw; $("#ch").value = S.ch; $("#fps").value = String(S.fps);
  $("#srcBadge").textContent = src ? { lottie: "Lottie", frames: "PNG sequence", video: "Video" }[src.type] + " · " + src.name : "Template · " + T.name;
  setCanvasSize(); paintAll(); updateEmbed();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ------------------------------------------------------------------ After Effects imports
let lottieLib = null;
const loadLottie = () => lottieLib || (lottieLib = new Promise((res, rej) => { if (window.lottie) return res(window.lottie); const s = document.createElement("script"); s.src = "/vendor/lottie/lottie_canvas.min.js"; s.onload = () => res(window.lottie); s.onerror = () => rej(new Error("Couldn’t load the Lottie player")); document.head.append(s); }));
async function importFiles(files) {
  files = [...files]; if (!files.length) return;
  const f = files[0], n = f.name.toLowerCase();
  try {
    if (files.length > 1 && files.every((x) => /\.(png|webp|jpe?g)$/i.test(x.name))) return importFrames(files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((x) => ({ name: x.name, blob: x })), "Frames");
    if (n.endsWith(".json") || n.endsWith(".lottie")) return importLottie(f);
    if (n.endsWith(".zip")) { const ent = (await X.readZip(f)).filter((e) => /\.(png|webp|jpe?g)$/i.test(e.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); if (!ent.length) throw new Error("No PNG frames in this ZIP"); return importFrames(ent.map((e) => ({ name: e.name, blob: new Blob([e.data], { type: /\.png$/i.test(e.name) ? "image/png" : "image/jpeg" }) })), f.name); }
    if (/^video\//.test(f.type) || /\.(mp4|webm|mov|m4v|mkv)$/i.test(n)) return importVideo(f);
    if (/\.(ttf|otf|woff2?)$/i.test(n)) { const name = await saveFont(f); savedFonts.push(name); S.font = name; fontOptions(savedFonts); save(); return toast(`Font “${name}” added`); }
    if (/^image\//.test(f.type) || n.endsWith(".svg")) return setLogo(f);
    toast("Drop a Lottie .json, a PNG sequence .zip, a video, a logo or a font");
  } catch (e) { console.error(e); toast(e.message || "Couldn’t import that file"); }
}
async function importLottie(f) {
  const data = JSON.parse(await f.text());
  if (!data.layers || !data.fr) throw new Error("That JSON isn’t a Lottie animation — export it with Bodymovin or LottieFiles");
  const lottie = await loadLottie(), c = document.createElement("canvas"); c.width = data.w; c.height = data.h;
  const anim = lottie.loadAnimation({ renderer: "canvas", loop: false, autoplay: false, animationData: data, rendererSettings: { context: c.getContext("2d"), clearCanvas: true, preserveAspectRatio: "xMidYMid meet" } });
  await new Promise((r) => { if (anim.isLoaded) r(); else { anim.addEventListener("DOMLoaded", r); setTimeout(r, 1500); } });
  const frames = data.op - data.ip, fps = data.fr;
  setSource({ type: "lottie", anim, canvas: c, w: data.w, h: data.h, fps, frames, len: frames / fps, name: f.name.replace(/\.\w+$/, "") });
}
async function importFrames(list, name) {
  toast(`Reading ${list.length} frames…`);
  const imgs = [];
  for (const it of list) imgs.push(await createImageBitmap(it.blob));
  setSource({ type: "frames", imgs, w: imgs[0].width, h: imgs[0].height, fps: S.fps, len: imgs.length / S.fps, name: name.replace(/\.\w+$/, "") });
}
async function importVideo(f) {
  toast("Opening " + f.name + "…");
  const v = await X.openVideo(f);
  setSource({ type: "video", v, w: v.width, h: v.height, fps: v.fps, len: v.duration, name: f.name.replace(/\.\w+$/, ""), alphaIn: v.alpha });
  if (v.fps && [24, 30, 60].includes(v.fps)) { S.fps = v.fps; }
}
function setSource(s) {
  src?.anim?.destroy?.(); src?.v?.dispose?.();
  src = Object.assign(s, { a: 0, b: s.len, pingpong: false, fit: "native", key: "none", tol: 0.22, soft: 0.1, keyCol: "#00ff00" });
  src.total = src.len;
  S.size = "custom"; S.cw = X.even(Math.min(3840, s.w)); S.ch = X.even(Math.min(3840, s.h)); S.autoSize = false;
  $("#srcOpts").hidden = false; $("#fit").value = "native"; $("#loopMode").value = "loop"; $("#key").value = "none";
  $("#trimA").max = $("#trimB").max = s.len.toFixed(2); $("#trimA").value = 0; $("#trimB").value = s.len.toFixed(2);
  $$("[data-src]").forEach((r) => (r.style.display = r.dataset.src.split(" ").includes(s.type) ? "" : "none"));
  keyRows(); outputsSrc(); t = 0; setPlaying(true); save(); sync(); buildGrid();
  $("#importSec").scrollIntoView({ behavior: "smooth", block: "start" });
  toast(`${s.name}: ${s.w} × ${s.h}, ${s.len.toFixed(2)}s — ready to export`);
}
function keyRows() { const k = $("#key").value; $$("[data-key]").forEach((r) => (r.style.display = k === "none" ? "none" : "")); $$("[data-key-pick]").forEach((r) => (r.style.display = k === "pick" ? "" : "none")); }
function outputsSrc() { if (!src) return; $("#trimAV").textContent = src.a.toFixed(2) + "s"; $("#trimBV").textContent = src.b.toFixed(2) + "s"; $("#keyTolV").textContent = src.tol.toFixed(2); $("#keySoftV").textContent = src.soft.toFixed(2); src.total = (src.b - src.a) * (src.pingpong ? 2 : 1); $("#durV").textContent = src.total.toFixed(2) + "s"; paintAll($("#srcOpts")); }
$("#fit").addEventListener("change", (e) => { if (!src) return; src.fit = e.target.value; if (src.fit === "native") { S.size = "custom"; S.cw = X.even(src.w); S.ch = X.even(src.h); sync(); } });
$("#trimA").addEventListener("input", (e) => { if (!src) return; src.a = Math.min(+e.target.value, src.b - 0.05); outputsSrc(); });
$("#trimB").addEventListener("input", (e) => { if (!src) return; src.b = Math.max(+e.target.value, src.a + 0.05); outputsSrc(); });
$("#loopMode").addEventListener("change", (e) => { if (!src) return; src.pingpong = e.target.value === "pingpong"; outputsSrc(); });
$("#key").addEventListener("change", (e) => { if (!src) return; src.key = e.target.value === "pick" ? "pick" : e.target.value; keyRows(); if (src.key !== "none" && S.bgmode === "solid") { S.bgmode = "none"; $("#bgmode").value = "none"; } });
$("#keyTol").addEventListener("input", (e) => { if (src) { src.tol = +e.target.value; outputsSrc(); } });
$("#keySoft").addEventListener("input", (e) => { if (src) { src.soft = +e.target.value; outputsSrc(); } });
$("#keyCol").addEventListener("input", (e) => { if (src) src.keyCol = e.target.value; });
$("#srcClose").addEventListener("click", () => { src?.anim?.destroy?.(); src?.v?.dispose?.(); src = null; $("#srcOpts").hidden = true; S.size = "1920x1080"; save(); sync(); buildGrid(); });
const srcInput = Object.assign(document.createElement("input"), { type: "file", multiple: true, hidden: true, accept: ".json,.lottie,.zip,.png,.webp,.jpg,.jpeg,.mp4,.webm,.mov,.m4v,video/*" });
$("#srcDrop").after(srcInput); $("#srcDrop").tabIndex = 0; $("#srcDrop").setAttribute("role", "button");
srcInput.addEventListener("change", () => { importFiles(srcInput.files); srcInput.value = ""; });
$("#srcDrop").addEventListener("click", () => srcInput.click());
$("#srcDrop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); srcInput.click(); } });
["dragenter", "dragover"].forEach((ty) => $("#srcDrop").addEventListener(ty, (e) => { e.preventDefault(); $("#srcDrop").classList.add("over"); }));
["dragleave", "drop"].forEach((ty) => $("#srcDrop").addEventListener(ty, (e) => { e.preventDefault(); $("#srcDrop").classList.remove("over"); }));
$("#srcDrop").addEventListener("drop", (e) => importFiles(e.dataTransfer.files));
$("#tbImport").addEventListener("click", () => srcInput.click());
["dragenter", "dragover"].forEach((ty) => frame.addEventListener(ty, (e) => { e.preventDefault(); frame.classList.add("over"); }));
["dragleave", "drop"].forEach((ty) => frame.addEventListener(ty, (e) => { e.preventDefault(); frame.classList.remove("over"); }));
frame.addEventListener("drop", (e) => importFiles(e.dataTransfer.files));

// ------------------------------------------------------------------ export
const FORMATS = {
  webm: { name: "WebM", ext: "webm", kind: "video", alpha: true, note: "Best for websites. Keeps transparency when the background is transparent (Chrome, Edge, Firefox)." },
  mp4: { name: "MP4", ext: "mp4", kind: "video", note: "H.264 — plays everywhere: Safari, iPhone, Instagram, Premiere, Keynote. No transparency." },
  gif: { name: "GIF", ext: "gif", kind: "gif", alpha: true, note: "For email, Slack, Notion, GitHub. 256 colours, hard-edged transparency." },
  seq: { name: "PNG sequence", ext: "zip", kind: "seq", alpha: true, note: "Every frame as a transparent PNG — back into After Effects, Premiere or Resolve." },
  png: { name: "Poster PNG", ext: "png", kind: "still", alpha: true, note: "The current frame — use it as the video’s poster image." },
  pack: { name: "Web pack", ext: "zip", kind: "pack", alpha: true, note: "WebM + MP4 + poster + ready-to-paste HTML in one ZIP." },
};
const slug = () => ((src ? src.name : (S.texts[S.tpl] || tpl().name)) || "animation").toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "animation";
function updateEmbed() { const [W, H] = size(); $("#embed").textContent = X.videoEmbed({ base: slug(), alpha: S.bgmode === "none", w: W, h: H, poster: true }); }
$("#embedCopy").addEventListener("click", () => copy($("#embed").textContent, "Embed code copied"));
let ctl = null;
function exportSheet(fmt) {
  if (fmt === "webma") { fmt = "webm"; S.exp.alpha = true; }
  if (fmt) S.exp.fmt = fmt;
  const [W, H] = size();
  const { el } = sheet(`<h3>Export</h3><p class="note">${W} × ${H} · ${dur().toFixed(2)}s · rendered on your device.</p>
  <div class="fmtgrid" role="radiogroup" aria-label="Format">${Object.entries(FORMATS).map(([k, f]) => `<button class="fmt" role="radio" data-fmt="${k}" aria-checked="${k === S.exp.fmt}"><b>${f.name}</b><small>.${f.ext}</small></button>`).join("")}</div>
  <p class="note" id="fmtNote"></p>
  <div class="stack">
    <label class="row two" id="alphaRow"><span>Transparent background</span><select id="exAlpha"><option value="1">Yes — keep transparency</option><option value="0">No — fill with the background colour</option></select></label>
    <div class="row two" id="gifRow"><label for="exGifW">GIF width</label><select id="exGifW"><option>320</option><option>480</option><option>640</option><option>800</option></select></div>
    <div class="row two"><label for="exScale">Resolution</label><select id="exScale"><option value="1">100% · ${W} × ${H}</option><option value="0.5">50% · ${X.even(W / 2)} × ${X.even(H / 2)}</option><option value="2"${W * 2 > 3840 || H * 2 > 3840 ? " disabled" : ""}>200% · ${W * 2} × ${H * 2}</option></select></div>
  </div>
  <div class="exbar" hidden><i></i></div>
  <div style="display:flex;gap:8px;align-items:center;margin-top:14px"><button class="btn pri" id="exGo">Export</button><button class="btn" id="exCancel" hidden>Cancel</button><span class="msg" id="exMsg" aria-live="polite"></span></div>`, "Export");
  const f0 = () => FORMATS[S.exp.fmt];
  const syncS = () => {
    $$(".fmt", el).forEach((b) => b.setAttribute("aria-checked", String(b.dataset.fmt === S.exp.fmt)));
    $("#fmtNote", el).textContent = f0().note;
    $("#alphaRow", el).style.display = f0().alpha ? "" : "none"; $("#gifRow", el).style.display = f0().kind === "gif" ? "" : "none";
    $("#exAlpha", el).value = S.exp.alpha ? "1" : "0"; $("#exGifW", el).value = String(S.exp.gifW);
  };
  $$(".fmt", el).forEach((b) => b.addEventListener("click", () => { S.exp.fmt = b.dataset.fmt; save(); syncS(); }));
  $("#exAlpha", el).addEventListener("change", (e) => { S.exp.alpha = e.target.value === "1"; save(); });
  $("#exGifW", el).addEventListener("change", (e) => { S.exp.gifW = +e.target.value; save(); });
  $("#exGo", el).addEventListener("click", () => runExport(el));
  $("#exCancel", el).addEventListener("click", () => ctl?.abort());
  syncS();
}
async function runExport(el) {
  if (busy) return;
  const f = FORMATS[S.exp.fmt], msg = (s) => ($("#exMsg", el).textContent = s), fill = $(".exbar i", el);
  const prog = (p) => { $(".exbar", el).hidden = false; fill.style.width = (p * 100).toFixed(1) + "%"; };
  const scale = +$("#exScale", el).value, [W0, H0] = size(), alpha = f.alpha && S.exp.alpha;
  let W = X.even(W0 * scale), H = X.even(H0 * scale);
  if (f.kind === "gif") { const k = Math.min(1, S.exp.gifW / W); W = X.even(W * k); H = X.even(H * k); }
  const fps = f.kind === "gif" ? Math.min(25, S.fps) : S.fps, D = dur(), N = Math.max(1, Math.round(D * fps));
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d", { willReadFrequently: f.kind === "gif" });
  busy = true; ctl = new AbortController(); $("#exGo", el).disabled = true; $("#exCancel", el).hidden = f.kind === "still";
  const t0 = performance.now(), draw = (i, tt) => renderAt(c, x, tt, W, H, alpha);
  try {
    if (three) three.render(0, D, W, H);
    let blob, name = `${slug()}-${W}x${H}`;
    const opts = { canvas: c, fps, frames: N, draw, onProgress: prog, signal: ctl.signal };
    if (f.kind === "still") { await draw(0, t); blob = await X.canvasBlob(c, "image/png"); name += ".png"; }
    else if (f.kind === "video") { msg(`Encoding ${N} frames…`); blob = await X.encodeVideo({ ...opts, format: f.ext, alpha }); name += "." + f.ext; }
    else if (f.kind === "gif") { msg(`Encoding ${N} GIF frames…`); blob = await X.encodeGIF({ ...opts, alpha }); name += ".gif"; }
    else if (f.kind === "seq") { msg(`Rendering ${N} PNG frames…`); blob = await X.encodePNGSequence({ ...opts, name: slug() }); name += `-${fps}fps.zip`; }
    else if (f.kind === "pack") {
      const caps = await X.capabilities(), files = [], b = slug();
      if (caps.webm) { msg("Encoding WebM…"); const v = await X.encodeVideo({ ...opts, onProgress: (p) => prog(p * 0.5), format: "webm", alpha }); files.push({ name: b + ".webm", data: new Uint8Array(await v.arrayBuffer()) }); }
      if (caps.mp4) { msg("Encoding MP4…"); const v = await X.encodeVideo({ ...opts, draw: (i, tt) => renderAt(c, x, tt, W, H, false), onProgress: (p) => prog(0.5 + p * 0.45), format: "mp4" }); files.push({ name: b + ".mp4", data: new Uint8Array(await v.arrayBuffer()) }); }
      await renderAt(c, x, D * 0.5, W, H, false); files.push({ name: b + ".png", data: new Uint8Array(await (await X.canvasBlob(c, "image/png")).arrayBuffer()) });
      const snippet = X.videoEmbed({ base: b, alpha, w: W, h: H, poster: true });
      files.push({ name: "embed.html", data: `<!doctype html>\n<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${b}</title>\n<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:${alpha ? "repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/24px 24px" : "#111"}}</style>\n${snippet}\n` });
      files.push({ name: "README.txt", data: `Made with eternldraft Motion Studio.\n\nUpload ${b}.webm, ${b}.mp4 and ${b}.png next to your page and paste this where the animation goes:\n\n${snippet}\n\nWebM first: Chrome, Edge and Firefox play it${alpha ? " with transparency" : ""}. Safari and iPhone play the MP4.\n` });
      blob = X.makeZip(files); name = b + "-web-pack.zip";
    }
    download(blob, name); prog(1);
    msg(`Saved ${name} · ${X.bytes(blob.size)} · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) { if (e.name === "AbortError") msg("Cancelled"); else { console.error(e); msg("Export failed: " + (e.message || e)); } }
  finally { busy = false; ctl = null; $("#exGo", el).disabled = false; $("#exCancel", el).hidden = true; }
}
$("#tbExport").addEventListener("click", () => exportSheet());
$$("[data-export]").forEach((b) => b.addEventListener("click", () => exportSheet(b.dataset.export)));

// ------------------------------------------------------------------ Brand Kit hand-off
async function brandAvailable() {
  const b = await sget("brand"); if (!b) return;
  $("#useBrand").hidden = false;
  const apply = async () => {
    const p = b.palette || []; if (p.length) { [S.c1, S.c2, S.c3] = [p[0], p[1] || p[0], p[2] || p[0]]; S.bgc = b.bg || S.bgc; S.ink = b.ink || readable(S.bgc); }
    if (b.fontHead) S.font = b.fontHead; if (b.fontBody) S.font2 = b.fontBody;
    if (b.name) { S.texts.logoReveal = b.name; S.texts.logo3d = b.name; S.texts.kinetic = b.name; }
    if (b.tagline) { S.subs.logoReveal = b.tagline; }
    const lf = await sget("brand-logo"); if (lf) await setLogo(lf, true);
    fontOptions(savedFonts); save(); sync(); thumbsSoon(); toast("Brand Kit applied");
  };
  $("#useBrand").addEventListener("click", apply);
  if (new URLSearchParams(location.search).has("brand")) await apply();
}

// ------------------------------------------------------------------ keys, commands, start
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.code === "Space") { e.preventDefault(); setPlaying(!playing); }
  else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); t = Math.max(0, Math.min(dur() - 1e-3, t + (e.key === "ArrowRight" ? 1 : -1) / S.fps)); }
  else if (e.key === "Home") { t = 0; }
  else if (e.key === "e" || e.key === "E") exportSheet();
});
shortcut("Space", "Play / pause"); shortcut("← →", "Step one frame"); shortcut("E", "Export");
command({ t: "Export animation…", i: "⤓", k: "webm mp4 gif render", run: () => exportSheet() });
command({ t: "Export transparent WebM", i: "●", k: "alpha video website", run: () => exportSheet("webma") });
command({ t: "Export web pack (WebM + MP4 + code)", i: "▤", k: "zip embed video", run: () => exportSheet("pack") });
command({ t: "Import from After Effects", i: "↑", k: "lottie json bodymovin png sequence video", run: () => srcInput.click() });
TEMPLATES.forEach((x) => command({ t: "Template: " + x.name, i: "▶", k: x.cat + " animation " + x.id, run: () => pickTemplate(x.id) }));

(async () => {
  savedFonts = await loadSavedFonts(); fontOptions(savedFonts);
  const lf = await sget("motion-logo"); if (lf) await setLogo(lf, true);
  const q = new URLSearchParams(location.search).get("tpl"); if (q && byId(q)) S.tpl = q;
  buildCats(); sync(); buildGrid();
  if (tpl().needs3d) ensure3D();
  await brandAvailable();
})();
