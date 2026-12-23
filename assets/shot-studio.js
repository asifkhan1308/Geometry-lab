// Screenshot Beautifier — eternldraft. Screenshot(s) in → framed on a gradient, ambient blur or solid background,
// with macOS / browser window chrome, rounded corners, shadow, padding and social sizes. Batch export, copy to clipboard.
import * as X from "/assets/kit/export.js";

const { $, $$, toast, download, command, shortcut } = window.ED;
const KEY = "ed-shots-v1";
const PRESETS = {
  Lagoon: ["#5e5ce6", [["#0a84ff", 0.15, 0.2], ["#5ac8fa", 0.85, 0.15], ["#30d158", 0.75, 0.85], ["#5e5ce6", 0.2, 0.8]]],
  Peach: ["#ffb3c6", [["#ff9f0a", 0.1, 0.1], ["#ff375f", 0.9, 0.3], ["#ffd6a5", 0.3, 0.9], ["#ffb3c6", 0.8, 0.85]]],
  Grape: ["#3a0ca3", [["#bf5af2", 0.15, 0.15], ["#5e5ce6", 0.85, 0.25], ["#ff375f", 0.8, 0.9], ["#3a0ca3", 0.1, 0.9]]],
  Ink: ["#0b0b0f", [["#1c1c3c", 0.8, 0.2], ["#3a0ca3", 0.6, 0.95], ["#0b0b0f", 0.1, 0.85], ["#0a2540", 0.2, 0.1]]],
  Mint: ["#d8f3dc", [["#30d158", 0.1, 0.9], ["#64d2ff", 0.9, 0.1], ["#b7e4c7", 0.2, 0.15], ["#e9f5db", 0.85, 0.85]]],
  Sunset: ["#5e2a84", [["#ffd60a", 0.5, 1.0], ["#ff9f0a", 0.2, 0.75], ["#ff375f", 0.8, 0.6], ["#5e2a84", 0.5, 0.0]]],
  Ocean: ["#001d3d", [["#0a84ff", 0.2, 0.8], ["#003566", 0.8, 0.2], ["#64d2ff", 0.9, 0.9], ["#001d3d", 0.1, 0.1]]],
  Mono: ["#e5e5ea", [["#ffffff", 0.2, 0.2], ["#d2d2d7", 0.8, 0.4], ["#f5f5f7", 0.4, 0.85], ["#c7c7cc", 0.9, 0.9]]],
};
const SIZES = { auto: "Fit to screenshot", "1920x1080": "16:9 · 1920 × 1080", "1600x900": "X / Twitter · 1600 × 900", "1200x630": "Link preview · 1200 × 630", "1080x1080": "Square · 1080 × 1080", "1080x1350": "Portrait post · 1080 × 1350", "1080x1920": "Story / Reel · 1080 × 1920", "1600x1200": "Dribbble · 1600 × 1200", "1270x760": "Product Hunt · 1270 × 760", "2560x1600": "Retina · 2560 × 1600" };
const DEF = { bg: "preset", preset: "Lagoon", c1: "#0a84ff", c2: "#bf5af2", solid: "#f5f5f7", grain: true, frame: "mac", theme: "light", title: "", url: "eternldraft.app", radius: 12, shadow: "soft", border: true, size: "auto", pad: 0.08, scale: 1, pos: "center" };
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// ================================================================== screenshots
let shots = [], cur = 0;
function sample() {
  const c = document.createElement("canvas"); c.width = 1440; c.height = 900; const g = c.getContext("2d");
  g.fillStyle = "#f5f5f7"; g.fillRect(0, 0, 1440, 900); g.fillStyle = "#fff"; g.fillRect(0, 0, 260, 900);
  g.fillStyle = "#1d1d1f"; g.font = "700 26px -apple-system, system-ui, sans-serif"; g.fillText("Dashboard", 300, 70);
  ["Overview", "Projects", "Analytics", "Team", "Settings"].forEach((t, i) => { g.fillStyle = i ? "#6e6e73" : "#0a84ff"; g.font = "500 17px -apple-system, system-ui, sans-serif"; g.fillText(t, 40, 90 + i * 46); });
  const card = (x, y, w, h) => { g.fillStyle = "#fff"; g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); };
  [["Revenue", "$48.2k", "#0a84ff"], ["Users", "12,940", "#30d158"], ["Churn", "1.8%", "#ff375f"]].forEach(([t, v, col], i) => {
    const x = 300 + i * 370; card(x, 110, 340, 150); g.fillStyle = "#6e6e73"; g.font = "500 16px system-ui"; g.fillText(t, x + 24, 150);
    g.fillStyle = "#1d1d1f"; g.font = "700 38px system-ui"; g.fillText(v, x + 24, 205); g.fillStyle = col; g.fillRect(x + 24, 228, 120 + i * 40, 6); });
  card(300, 290, 1080, 560); g.strokeStyle = "#0a84ff"; g.lineWidth = 5; g.lineJoin = "round"; g.beginPath();
  for (let i = 0; i <= 40; i++) { const x = 340 + i * 25, y = 700 - 180 * Math.sin(i / 6) * (0.6 + i / 80) - i * 4; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  g.fillStyle = "#1d1d1f"; g.font = "600 20px system-ui"; g.fillText("Growth", 330, 335);
  return c;
}
async function addFiles(files) {
  const list = [...files].filter((f) => f && f.type.startsWith("image/")); if (!list.length) return toast("Drop a PNG, JPG or WebP screenshot");
  const first = shots.length;
  for (const f of list) { try { const bmp = await createImageBitmap(f); shots.push({ name: (f.name || "screenshot").replace(/\.[^.]+$/, "") || "screenshot", img: bmp }); } catch { toast(`${f.name} couldn’t be opened`); } }
  cur = Math.min(first, shots.length - 1); strip(); render(); if (list.length > 1) toast(`${list.length} screenshots added — they share one style`);
}
function strip() {
  $("#strip").hidden = !shots.length; $("#zipAll").hidden = shots.length < 2; $("#shotCount").textContent = shots.length ? `${shots.length} screenshot${shots.length > 1 ? "s" : ""}` : "Sample screenshot";
  $("#strip").innerHTML = shots.map((s, i) => `<button class="sthumb" data-i="${i}" aria-pressed="${i === cur}" aria-label="Screenshot ${i + 1}: ${s.name}"><canvas width="96" height="60"></canvas><span data-rm="${i}" aria-label="Remove">×</span></button>`).join("");
  $$("#strip .sthumb").forEach((b, i) => { const g = b.querySelector("canvas").getContext("2d"), im = shots[i].img, k = Math.max(96 / im.width, 60 / im.height); g.drawImage(im, (96 - im.width * k) / 2, (60 - im.height * k) / 2, im.width * k, im.height * k); });
}
$("#strip").addEventListener("click", (e) => {
  const rm = e.target.closest("[data-rm]"); if (rm) { e.stopPropagation(); shots.splice(+rm.dataset.rm, 1); cur = Math.min(cur, Math.max(0, shots.length - 1)); strip(); render(); return; }
  const b = e.target.closest(".sthumb"); if (b) { cur = +b.dataset.i; strip(); render(); }
});
const fileIn = $("#fileIn");
fileIn.addEventListener("change", () => { addFiles(fileIn.files); fileIn.value = ""; });
$("#shotDrop").addEventListener("click", () => fileIn.click());
$("#shotDrop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileIn.click(); } });
for (const el of [$("#mstage"), $("#shotDrop")]) {
  ["dragenter", "dragover"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => el.addEventListener(t, (e) => { e.preventDefault(); el.classList.remove("over"); }));
  el.addEventListener("drop", (e) => addFiles(e.dataTransfer?.files || []));
}
addEventListener("paste", (e) => { const f = [...(e.clipboardData?.items || [])].filter((i) => i.type.startsWith("image/")).map((i) => i.getAsFile()); if (f.length) { e.preventDefault(); addFiles(f); } });

// ================================================================== layout & drawing
const shot = () => shots[cur]?.img || (sample.c ||= sample());
const barRel = () => (S.frame === "browser" ? 0.058 : S.frame === "mac" ? 0.04 : 0);
function layout(im) {
  const asp = im.width / (im.height + barRel() * im.width);
  if (S.size === "auto") {
    const w0 = Math.min(im.width, 2400) * S.scale, h0 = w0 / asp, pad = Math.round(S.pad * Math.min(im.width, 2400) * 1.2);
    return { W: Math.round(w0 + pad * 2), H: Math.round(S.pos === "peek" ? pad + h0 * 0.85 : h0 + pad * 2), pad, asp };
  }
  const [W, H] = S.size.split("x").map(Number); return { W, H, pad: Math.round(S.pad * Math.min(W, H) * 1.5), asp };
}
let noise = null;
function noisePattern(g) {
  if (!noise) { noise = document.createElement("canvas"); noise.width = noise.height = 160; const n = noise.getContext("2d"), d = n.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } n.putImageData(d, 0, 0); }
  return g.createPattern(noise, "repeat");
}
function background(g, W, H, im, s) {
  if (S.bg === "none") return;
  if (S.bg === "solid") { g.fillStyle = S.solid; g.fillRect(0, 0, W, H); }
  else if (S.bg === "duo") { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, S.c1); gr.addColorStop(1, S.c2); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  else if (S.bg === "ambient") {
    const k = Math.max(W / im.width, H / im.height) * 1.25; g.save(); g.filter = `blur(${Math.max(W, H) * 0.045 * s}px) saturate(1.5)`;
    g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k); g.restore();
    g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(0, 0, W, H);
  } else {
    const [base, pts] = PRESETS[S.preset] || PRESETS.Lagoon; g.fillStyle = base; g.fillRect(0, 0, W, H);
    for (const [c, x, y] of pts) { const r = Math.max(W, H) * 0.8, gr = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r); gr.addColorStop(0, c); gr.addColorStop(1, c + "00"); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  }
  if (S.grain) { g.save(); g.globalCompositeOperation = "overlay"; g.globalAlpha = 0.14; g.fillStyle = noisePattern(g); g.fillRect(0, 0, W, H); g.restore(); }
}
const SHADOWS = { none: null, soft: [0.22, 0.04, 0.015], deep: [0.45, 0.07, 0.035], float: [0.3, 0.12, 0.08] };
function scene(g, W, H, s, im) {
  const L = layout(im), pad = L.pad;
  let winW, winH, x, y;
  if (S.pos === "peek") { winW = Math.min(W - pad * 2, ((H - pad) / 0.85) * L.asp) * (S.size === "auto" ? 1 : S.scale); winH = winW / L.asp; x = (W - winW) / 2; y = H - winH * 0.85; }
  else { winW = Math.min(W - pad * 2, (H - pad * 2) * L.asp) * (S.size === "auto" ? 1 : S.scale); winH = winW / L.asp; x = (W - winW) / 2; y = (H - winH) / 2; }
  g.clearRect(0, 0, W, H); background(g, W, H, im, s);
  const dark = S.theme === "dark", bar = barRel() * winW, r = Math.min(S.radius * winW / 1000, winW / 2, winH / 2), sh = SHADOWS[S.shadow];
  g.save();
  if (sh) { g.shadowColor = `rgba(0,0,0,${sh[0]})`; g.shadowBlur = winW * sh[1] * s; g.shadowOffsetY = winW * sh[2] * s; }
  g.fillStyle = bar ? (dark ? "#1f1f22" : "#ffffff") : "#ffffff"; g.beginPath(); g.roundRect(x, y, winW, winH, r); g.fill(); g.restore();
  g.save(); g.beginPath(); g.roundRect(x, y, winW, winH, r); g.clip();
  if (bar) {
    g.fillStyle = dark ? "#2b2b2f" : "#ececef"; g.fillRect(x, y, winW, bar);
    g.fillStyle = dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.08)"; g.fillRect(x, y + bar - Math.max(1, winW * 0.0008), winW, Math.max(1, winW * 0.0008));
    const d = bar * (S.frame === "browser" ? 0.1 : 0.14);
    ["#ff5f57", "#febc2e", "#28c840"].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(x + bar * 0.62 + i * d * 3.2, y + bar / 2, d, 0, 7); g.fill(); });
    g.textAlign = "center"; g.textBaseline = "middle";
    if (S.frame === "browser") {
      const pw = Math.min(winW * 0.5, winW - bar * 6), ph = bar * 0.56; g.fillStyle = dark ? "#3a3a3f" : "#ffffff"; g.beginPath(); g.roundRect(x + (winW - pw) / 2, y + (bar - ph) / 2, pw, ph, ph * 0.3); g.fill();
      g.fillStyle = dark ? "#d0d0d5" : "#3a3a3c"; g.font = `500 ${ph * 0.46}px -apple-system, system-ui, sans-serif`; g.fillText((S.url ? "🔒 " : "") + (S.url || "Search or enter website"), x + winW / 2, y + bar / 2 + ph * 0.02, pw * 0.9);
    } else if (S.title) { g.fillStyle = dark ? "#d0d0d5" : "#3a3a3c"; g.font = `600 ${bar * 0.36}px -apple-system, system-ui, sans-serif`; g.fillText(S.title, x + winW / 2, y + bar / 2, winW * 0.6); }
  }
  g.imageSmoothingQuality = "high"; g.drawImage(im, x, y + bar, winW, winW * im.height / im.width);
  g.restore();
  if (S.border) {
    const lw = Math.max(1, winW * 0.0012); g.lineWidth = lw;
    g.strokeStyle = dark && bar ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.10)"; g.beginPath(); g.roundRect(x + lw / 2, y + lw / 2, winW - lw, winH - lw, Math.max(0, r - lw / 2)); g.stroke();
  }
}
/** draws the current style at output scale k into a new canvas */
function compose(im, k = 1) {
  const { W, H } = layout(im), c = document.createElement("canvas"); c.width = Math.round(W * k); c.height = Math.round(H * k);
  const g = c.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); scene(g, W, H, k, im); return c;
}

// ================================================================== preview
const cv = $("#cv"), frame = $("#mframe");
let rq = 0;
function render() { cancelAnimationFrame(rq); rq = requestAnimationFrame(draw); }
function draw() {
  const im = shot(), { W, H } = layout(im), st = $("#mstage").getBoundingClientRect(), maxH = Math.max(260, Math.min(st.height || 520, innerHeight - 260));
  const fit = Math.min(st.width / W, maxH / H, 1.5), cw = Math.round(W * fit), ch = Math.round(H * fit);
  frame.style.width = cw + "px"; frame.style.height = ch + "px"; frame.classList.toggle("checker", S.bg === "none");
  const dpr = Math.min(2, devicePixelRatio || 1), k = (cw * dpr) / W; cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  const g = cv.getContext("2d"); g.setTransform(k, 0, 0, k, 0, 0); scene(g, W, H, k, im);
  $("#outSize").textContent = `${W} × ${H}`; $("#ex2x").disabled = W * 2 > 8192 || H * 2 > 8192;
}
new ResizeObserver(render).observe($("#mstage"));

// ================================================================== controls
$("#size").innerHTML = Object.entries(SIZES).map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
$("#presets").innerHTML = Object.entries(PRESETS).map(([n, [b, p]]) => `<button class="pre" data-pre="${n}" style="background:radial-gradient(at 15% 20%,${p[0][0]},transparent 60%),radial-gradient(at 85% 20%,${p[1][0]},transparent 60%),radial-gradient(at 70% 90%,${p[2][0]},transparent 60%),${b}"><span>${n}</span></button>`).join("") +
  `<button class="pre" data-bg="ambient" style="background:linear-gradient(135deg,#888,#ccc);filter:saturate(.6)"><span>Ambient blur</span></button><button class="pre" data-bg="duo" id="duoBtn"><span>Two colours</span></button><button class="pre" data-bg="solid" id="solidBtn"><span>Solid</span></button><button class="pre checker" data-bg="none"><span style="color:#333;text-shadow:none">Transparent</span></button>`;
$("#presets").addEventListener("click", (e) => { const b = e.target.closest(".pre"); if (!b) return; if (b.dataset.pre) { S.bg = "preset"; S.preset = b.dataset.pre; } else S.bg = b.dataset.bg; save(); sync(); });
const TEXT = ["c1", "c2", "solid", "title", "url", "size"], NUM = ["radius", "pad", "scale"];
for (const k of TEXT) $("#" + k).addEventListener("input", (e) => { S[k] = e.target.value; save(); sync(); });
for (const k of NUM) $("#" + k).addEventListener("input", (e) => { S[k] = +e.target.value; save(); sync(); });
for (const k of ["grain", "border"]) $("#" + k).addEventListener("change", (e) => { S[k] = e.target.checked; save(); sync(); });
for (const [id, k] of [["#frames", "frame"], ["#themes", "theme"], ["#shadows", "shadow"], ["#poss", "pos"]]) $$(id + " button").forEach((b) => b.addEventListener("click", () => { S[k] = b.dataset.v; save(); sync(); }));
function sync() {
  for (const k of [...TEXT, ...NUM]) { const el = $("#" + k); if (document.activeElement !== el && el.value !== String(S[k])) el.value = String(S[k]); }
  $("#grain").checked = S.grain; $("#border").checked = S.border;
  for (const [id, k] of [["#frames", "frame"], ["#themes", "theme"], ["#shadows", "shadow"], ["#poss", "pos"]]) $$(id + " button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S[k])));
  $$("#presets .pre").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pre ? S.bg === "preset" && S.preset === b.dataset.pre : S.bg === b.dataset.bg)));
  $("#duoBtn").style.background = `linear-gradient(135deg,${S.c1},${S.c2})`; $("#solidBtn").style.background = S.solid;
  $("#duoRow").hidden = S.bg !== "duo"; $("#solidRow").hidden = S.bg !== "solid";
  $("#titleRow").hidden = S.frame !== "mac"; $("#urlRow").hidden = S.frame !== "browser"; $("#themeRow").hidden = S.frame === "none";
  $("#radiusV").textContent = S.radius; $("#padV").textContent = Math.round(S.pad * 100) + "%"; $("#scaleV").textContent = Math.round(S.scale * 100) + "%";
  render();
}
$("#reset").addEventListener("click", () => { S = { ...DEF }; save(); sync(); toast("Style reset"); });

// ================================================================== export
const fmtOf = () => $("#fmt").value, MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
async function blobFor(im, k, fmt) {
  let c = compose(im, k);
  if (fmt === "jpg" && S.bg === "none") { const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const g = o.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0); c = o; }
  return X.canvasBlob(c, MIME[fmt], 0.92);
}
const nameFor = (i, k, fmt) => `${shots[i]?.name || "screenshot"}-beautified${k > 1 ? "@2x" : ""}.${fmt}`;
async function save1(k) {
  const fmt = fmtOf(), b = await blobFor(shot(), k, fmt), n = nameFor(cur, k, fmt); download(b, n);
  const { W, H } = layout(shot()); $("#exMsg").textContent = `Saved ${n} · ${Math.round(W * k)} × ${Math.round(H * k)} · ${X.bytes(b.size)}`;
}
$("#ex1x").addEventListener("click", () => save1(1)); $("#ex2x").addEventListener("click", () => save1(2)); $("#tbPng").addEventListener("click", () => save1(2));
async function copyImg() {
  try { const b = await blobFor(shot(), 2, "png"); await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]); toast("Image copied — paste it anywhere"); }
  catch { toast("This browser won’t copy images; use Save instead"); }
}
$("#copyBtn").addEventListener("click", copyImg); $("#tbCopy").addEventListener("click", copyImg);
$("#zipAll").addEventListener("click", async () => {
  const fmt = fmtOf(), k = +$("#zipScale").value, files = [];
  for (let i = 0; i < shots.length; i++) { $("#exMsg").textContent = `Rendering ${i + 1} of ${shots.length}…`; await X.tick(); files.push({ name: nameFor(i, k, fmt), data: new Uint8Array(await (await blobFor(shots[i].img, k, fmt)).arrayBuffer()) }); }
  const z = X.makeZip(files); download(z, "screenshots-beautified.zip"); $("#exMsg").textContent = `Saved ${files.length} images · ${X.bytes(z.size)}`;
});

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "p" || e.key === "P") save1(2); else if (e.key === "c" || e.key === "C") copyImg();
  else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && shots.length > 1) { cur = (cur + (e.key === "ArrowRight" ? 1 : -1) + shots.length) % shots.length; strip(); render(); }
});
shortcut("⌘V", "Paste a screenshot"); shortcut("P", "Save PNG @2x"); shortcut("C", "Copy image"); shortcut("← →", "Previous / next screenshot");
command({ t: "Copy beautified screenshot", i: "▢", k: "screenshot copy clipboard image", run: copyImg });

strip(); sync();
