// Video Captions — eternldraft. Speech to captions on the visitor's device (Whisper tiny in a worker), an editor for
// the text and timing, animated caption styles (word highlight, pop, boxed words, karaoke), and exports: SRT, VTT,
// text, word-timed JSON, the video with captions burned in, or a transparent caption overlay.
import * as X from "/assets/kit/export.js";
import { get as sget, set as sset, SYSTEM_FONTS, fontCSS, loadSavedFonts, saveFont } from "/assets/kit/store.js";
const { $, $$, toast, download, command, shortcut } = window.ED;

// ================================================================== styles
const PRESETS = {
  pop: { name: "Bold pop", font: "Grotesk Black", weight: 900, size: 6.4, words: 3, y: 70, width: 84, upper: true, color: "#ffffff", hl: "#ffe14d", outline: 16, box: "none", boxCol: "#000000", boxOp: 60, anim: "pop", reveal: false, karaoke: false, shadow: true },
  boxed: { name: "Boxed word", font: "Grotesk Black", weight: 900, size: 6, words: 3, y: 72, width: 84, upper: true, color: "#ffffff", hl: "#7c4dff", outline: 0, box: "word", boxCol: "#7c4dff", boxOp: 100, anim: "pop", reveal: false, karaoke: false, shadow: true },
  one: { name: "One word", font: "Impact", weight: 400, size: 9.5, words: 1, y: 62, width: 90, upper: true, color: "#ffffff", hl: "#ffffff", outline: 14, box: "none", boxCol: "#000000", boxOp: 60, anim: "pop", reveal: false, karaoke: false, shadow: true },
  karaoke: { name: "Karaoke", font: "Rounded", weight: 800, size: 5, words: 0, y: 80, width: 86, upper: false, color: "#ffffff", hl: "#4de1ff", outline: 12, box: "none", boxCol: "#000000", boxOp: 60, anim: "fade", reveal: false, karaoke: true, shadow: true },
  clean: { name: "Clean", font: "System Sans", weight: 600, size: 4.2, words: 0, y: 84, width: 80, upper: false, color: "#ffffff", hl: "#ffffff", outline: 0, box: "block", boxCol: "#000000", boxOp: 62, anim: "fade", reveal: false, karaoke: false, shadow: false },
  type: { name: "Typewriter", font: "Monospace", weight: 600, size: 4.2, words: 0, y: 82, width: 82, upper: false, color: "#ffffff", hl: "#ffffff", outline: 0, box: "block", boxCol: "#111111", boxOp: 80, anim: "none", reveal: true, karaoke: false, shadow: false },
  minimal: { name: "Minimal", font: "Humanist", weight: 500, size: 3.8, words: 0, y: 88, width: 76, upper: false, color: "#ffffff", hl: "#ffffff", outline: 0, box: "none", boxCol: "#000000", boxOp: 60, anim: "fade", reveal: false, karaoke: false, shadow: true },
};
const KEY = "ed-captions-v1";
const DEF = { model: "en", lang: "auto", task: "transcribe", preset: "pop", style: { ...PRESETS.pop }, vfmt: "mp4" };
let S = { ...DEF }; try { const o = JSON.parse(localStorage.getItem(KEY) || "{}"); S = { ...S, ...o, style: { ...PRESETS.pop, ...(o.style || {}) } }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// ================================================================== media + captions state
let MEDIA = null;        // { file, url, isVideo, dur, W, H, env: Float32Array (RMS per 20 ms), envRef }
let CAPS = [];           // [{ s, e, text }]
let PAGES = [];          // derived: [{ s, e, words: [{ w, s, e }] }]
const HIST = [], REDO = [];
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const vid = $("#vid"), ov = $("#ov");
const tfmt = (t, ms = true) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${(ms ? s.toFixed(2) : Math.floor(s).toString()).padStart(ms ? 5 : 2, "0")}`; };
const tparse = (v) => { const p = String(v).trim().split(":").map(Number); if (p.some((x) => !Number.isFinite(x))) return null; return p.reduce((a, b) => a * 60 + b, 0); };

async function open(file) {
  if (!/^(video|audio)\//.test(file.type) && !/\.(mp4|mov|m4v|webm|mkv|mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(file.name)) return toast(`${file.name} isn’t a video or audio file`);
  cancelRun(); if (MEDIA) URL.revokeObjectURL(MEDIA.url);
  const url = URL.createObjectURL(file), isVideo = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name);
  MEDIA = { file, url, isVideo, dur: 0, W: 1280, H: 720, env: null, audio: null };
  vid.src = url; $("#empty").hidden = true; $("#work").hidden = false; $("#mname").textContent = file.name; busy("Reading the audio…", 0);
  await new Promise((r) => { vid.onloadedmetadata = r; vid.onerror = r; });
  MEDIA.dur = vid.duration || 0; if (vid.videoWidth) { MEDIA.W = vid.videoWidth; MEDIA.H = vid.videoHeight; } else MEDIA.isVideo = false;
  $("#capview").classList.toggle("audio", !MEDIA.isVideo); $("#burnBtn").disabled = !MEDIA.isVideo;
  try {
    const ab = await new OfflineAudioContext(1, 16000, 16000).decodeAudioData(await file.arrayBuffer()); const a = new Float32Array(ab.length);
    for (let c = 0; c < ab.numberOfChannels; c++) { const d = ab.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] += d[i] / ab.numberOfChannels; }
    MEDIA.audio = a; if (!MEDIA.dur) MEDIA.dur = ab.duration;
    const F = 320, env = new Float32Array(Math.ceil(a.length / F)); for (let i = 0; i < env.length; i++) { let s = 0; const o = i * F, n = Math.min(F, a.length - o); for (let j = 0; j < n; j++) s += a[o + j] * a[o + j]; env[i] = Math.sqrt(s / Math.max(1, n)); }
    MEDIA.env = env; MEDIA.envRef = [...env].sort((p, q) => q - p)[Math.floor(env.length * 0.1)] || 0.01;
  } catch (e) { console.warn(e); MEDIA.audio = null; toast("Can’t read this file’s audio — you can still import or type captions"); }
  busy(null);
  const saved = await sget("cap:" + file.name + ":" + file.size).catch(() => null);
  if (saved && saved.length) { CAPS = saved; toast("Restored your captions for this file"); } else CAPS = [];
  HIST.length = REDO.length = 0; changed(false); layoutView(); drawWave();
  if (!CAPS.length && MEDIA.audio && $("#autoRun").checked) transcribe();
}

// ================================================================== words + pages
// word times: spread a caption's words over its voiced 20 ms frames, weighted by length
function wordsOf(c) {
  const ws = c.text.trim().split(/\s+/).filter(Boolean); if (!ws.length) return [];
  let s = c.s, e = c.e, T = [];
  if (MEDIA?.env) { const env = MEDIA.env, th = MEDIA.envRef * 0.18; for (let i = Math.floor(s * 50); i < Math.min(env.length, Math.ceil(e * 50)); i++) if (env[i] > th) T.push(i / 50);
    if (T.length >= 4) { if (T[0] - s < 0.8) s = T[0]; if (e - T[T.length - 1] < 0.8) e = Math.min(c.e, T[T.length - 1] + 0.1); } }
  const wt = ws.map((w) => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, "").length + 1)), tot = wt.reduce((a, b) => a + b, 0);
  const map = T.length >= 4 ? (f) => T[Math.min(T.length - 1, Math.floor(f * (T.length - 1)))] : (f) => s + f * (e - s);
  let acc = 0; return ws.map((w, i) => { const a = map(acc / tot); acc += wt[i]; const b = i === ws.length - 1 ? e : map(acc / tot); return { w, s: a, e: Math.max(a + 0.05, b) }; });
}
function paginate() {
  const st = S.style, out = []; ctxM.font = font(st, 100);
  for (const c of CAPS) {
    const ws = wordsOf(c); let cur = [];
    const flush = () => { if (cur.length) out.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur }); cur = []; };
    for (const w of ws) {
      if (st.words > 0) { if (cur.length >= st.words) flush(); }
      else { const txt = [...cur, w].map((x) => tx(x.w)).join(" "), wid = ctxM.measureText(txt).width / 100, lim = (st.width / 100) * 1.9 / (st.size / 100) * (MEDIA ? Math.min(1, MEDIA.W / MEDIA.H) : 1); if (cur.length && wid > lim) flush(); }
      cur.push(w);
      if (st.words === 0 && /[.!?]$/.test(w.w) && cur.length > 3) flush();
    }
    flush();
  }
  for (let i = 0; i < out.length - 1; i++) if (out[i + 1].s - out[i].e < 0.35) out[i].e = out[i + 1].s;     // no flicker between pages
  PAGES = out;
}
const ctxM = canvas(4, 4).getContext("2d");
const tx = (w) => (S.style.upper ? w.toLocaleUpperCase() : w);
const font = (st, px) => `${st.weight} ${px}px ${fontCSS(st.font)}`;

// ================================================================== caption renderer (preview + export share it)
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
function drawCaptions(x, W, H, t, st = S.style, pages = PAGES) {
  const p = pages.find((g) => t >= g.s && t < g.e + 0.05); if (!p) return;
  const base = Math.min(W, H) * (st.size / 100), px = Math.max(6, base), maxW = (W * st.width) / 100, gap = px * 0.28, lh = px * 1.18;
  x.save(); x.font = font(st, px); x.textBaseline = "middle"; x.lineJoin = "round"; x.miterLimit = 2;
  const sp = x.measureText(" ").width, words = p.words.map((w) => ({ ...w, t: tx(w.w), wd: x.measureText(tx(w.w)).width }));
  const lines = [[]]; let lw = 0;
  for (const w of words) { const add = (lines[lines.length - 1].length ? sp : 0) + w.wd; if (lines[lines.length - 1].length && lw + add > maxW) { lines.push([]); lw = 0; } lines[lines.length - 1].push(w); lw += (lines[lines.length - 1].length > 1 ? sp : 0) + w.wd; }
  const blockH = lines.length * lh, age = t - p.s; let cy = (H * st.y) / 100 - blockH / 2 + lh / 2;
  let alpha = 1, dy = 0; if (st.anim === "fade") alpha = ease(age / 0.18); if (st.anim === "rise") { alpha = ease(age / 0.2); dy = (1 - ease(age / 0.25)) * px * 0.6; }
  x.globalAlpha = alpha; cy += dy;
  const visible = (w) => !st.reveal || t >= w.s;
  if (st.box === "block") {          // one rounded box per line, sized to the words shown so far
    x.fillStyle = hexA(st.boxCol, st.boxOp / 100); const padX = px * 0.45, padY = px * 0.14; let by = cy;
    lines.forEach((l, k) => { const full = l.reduce((a, w, i) => a + w.wd + (i ? sp : 0), 0), vw = l.filter(visible).reduce((a, w, i) => a + w.wd + (i ? sp : 0), 0), t0 = k ? 0 : padY, b0 = k === lines.length - 1 ? padY : 0;
      if (vw > 0) { rr(x, W / 2 - full / 2 - padX, by - lh / 2 - t0, vw + padX * 2, lh + t0 + b0, px * 0.24); x.fill(); } by += lh; });
  }
  for (const l of lines) {
    const lwid = l.reduce((a, w, i) => a + w.wd + (i ? sp : 0), 0); let lx = W / 2 - lwid / 2;
    for (const w of l) {
      const cur = t >= w.s && t < w.e, past = t >= w.e;
      if (visible(w)) {
        let sc = 1; if (st.anim === "pop" && cur) sc = 1 + 0.12 * (1 - ease((t - w.s) / 0.14)) + 0.04;
        const cx = lx + w.wd / 2; x.save(); x.translate(cx, cy); x.scale(sc, sc);
        if (st.box === "word" && cur) { x.fillStyle = hexA(st.boxCol, st.boxOp / 100); rr(x, -w.wd / 2 - px * 0.2, -lh * 0.46, w.wd + px * 0.4, lh * 0.92, px * 0.18); x.fill(); }
        const col = st.karaoke ? (cur || past ? st.hl : st.color) : cur && st.box !== "word" ? st.hl : st.color;
        if (st.shadow) { x.shadowColor = "rgba(0,0,0,.45)"; x.shadowBlur = px * 0.18; x.shadowOffsetY = px * 0.06; }
        if (st.outline > 0) { x.lineWidth = (px * st.outline) / 100 * 2; x.strokeStyle = "#000"; x.strokeText(w.t, -w.wd / 2, 0); x.shadowColor = "transparent"; }
        x.fillStyle = col; x.textAlign = "left"; x.fillText(w.t, -w.wd / 2, 0); x.restore();
      }
      lx += w.wd + sp;
    }
    cy += lh;
  }
  x.restore();
}
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
function rr(x, X0, Y0, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(X0 + r, Y0); x.arcTo(X0 + w, Y0, X0 + w, Y0 + h, r); x.arcTo(X0 + w, Y0 + h, X0, Y0 + h, r); x.arcTo(X0, Y0 + h, X0, Y0, r); x.arcTo(X0, Y0, X0 + w, Y0, r); x.closePath(); }

// ================================================================== preview
function layoutView() {
  if (!MEDIA) return; const box = $("#capview"), BW = box.clientWidth, BH = box.clientHeight, ar = MEDIA.isVideo ? MEDIA.W / MEDIA.H : 16 / 9;
  const w = Math.min(BW, BH * ar), h = w / ar, dpr = devicePixelRatio || 1;
  ov.style.cssText = `width:${w}px;height:${h}px;left:${(BW - w) / 2}px;top:${(BH - h) / 2}px`; ov.width = Math.round(w * dpr); ov.height = Math.round(h * dpr); draw();
}
function draw() {
  if (!MEDIA) return; const x = ov.getContext("2d"), t = vid.currentTime; x.clearRect(0, 0, ov.width, ov.height);
  // preview at the real output size's proportions: scale the overlay as the burned-in video would be
  const k = ov.width / MEDIA.W; x.save(); x.scale(k, k); drawCaptions(x, MEDIA.W, MEDIA.isVideo ? MEDIA.H : MEDIA.W * 9 / 16, t); x.restore();
  $("#tnow").textContent = tfmt(t, false); if (!scrubbing) $("#scrub").value = String(MEDIA.dur ? (t / MEDIA.dur) * 1000 : 0);
  $("#playhead").style.left = (MEDIA.dur ? (t / MEDIA.dur) * 100 : 0) + "%";
  const i = CAPS.findIndex((c) => t >= c.s && t < c.e); if (i !== activeRow) { activeRow = i; $$("#list .caprow").forEach((r) => r.classList.toggle("on", +r.dataset.i === i));
    if (i >= 0 && !vid.paused && !$("#list").contains(document.activeElement)) $(`#list .caprow[data-i="${i}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
}
let activeRow = -2, scrubbing = false, loop = 0;
const tickLoop = () => { draw(); if (!vid.paused) loop = requestAnimationFrame(tickLoop); };
vid.addEventListener("play", () => { $("#playBtn").textContent = "❚❚"; $("#playBtn").setAttribute("aria-label", "Pause"); cancelAnimationFrame(loop); tickLoop(); });
vid.addEventListener("pause", () => { $("#playBtn").textContent = "▶"; $("#playBtn").setAttribute("aria-label", "Play"); draw(); });
vid.addEventListener("seeked", draw); vid.addEventListener("timeupdate", () => vid.paused && draw());
vid.addEventListener("loadedmetadata", () => { $("#tdur").textContent = tfmt(vid.duration, false); });
$("#playBtn").addEventListener("click", () => (vid.paused ? vid.play() : vid.pause()));
$("#scrub").addEventListener("input", (e) => { scrubbing = true; vid.currentTime = (+e.target.value / 1000) * (MEDIA?.dur || 0); });
$("#scrub").addEventListener("change", () => (scrubbing = false));
new ResizeObserver(() => layoutView()).observe($("#capview"));
function drawWave() {
  const c = $("#wave"), env = MEDIA?.env, dpr = devicePixelRatio || 1; c.width = Math.round(c.clientWidth * dpr); c.height = Math.round(c.clientHeight * dpr);
  const x = c.getContext("2d"); x.clearRect(0, 0, c.width, c.height); if (!env) return;
  x.fillStyle = getComputedStyle(c).color; const n = c.width, mid = c.height / 2;
  for (let i = 0; i < n; i++) { const a = Math.floor((i / n) * env.length), b = Math.max(a + 1, Math.floor(((i + 1) / n) * env.length)); let m = 0; for (let j = a; j < b; j++) m = Math.max(m, env[j]); const h = Math.min(1, m / (MEDIA.envRef * 1.4)) * mid; x.fillRect(i, mid - h, 1, h * 2 || 1); }
}
new ResizeObserver(() => drawWave()).observe($("#wave"));

// ================================================================== caption list editor
function renderList() {
  const L = $("#list"); $("#ccount").textContent = CAPS.length ? `${CAPS.length} caption${CAPS.length > 1 ? "s" : ""}` : "";
  L.innerHTML = CAPS.map((c, i) => `<li class="caprow" data-i="${i}"><div class="captimes"><input class="ts" value="${tfmt(c.s)}" aria-label="Caption ${i + 1} start" spellcheck="false"><span>→</span><input class="te" value="${tfmt(c.e)}" aria-label="Caption ${i + 1} end" spellcheck="false"></div>
    <textarea rows="1" aria-label="Caption ${i + 1} text">${c.text.replace(/[&<]/g, (m) => (m === "&" ? "&amp;" : "&lt;"))}</textarea>
    <div class="capacts"><button class="icon-btn" data-a="split" aria-label="Split caption ${i + 1} at the cursor" title="Split at the cursor">✂︎</button><button class="icon-btn" data-a="merge" aria-label="Merge caption ${i + 1} with the next" title="Merge with the next"${i === CAPS.length - 1 ? " disabled" : ""}>⤓</button><button class="icon-btn" data-a="del" aria-label="Delete caption ${i + 1}" title="Delete">✕</button></div></li>`).join("")
    || `<li class="capnone">${MEDIA?.audio ? "No captions yet. Press <b>Transcribe</b>, import an SRT or VTT, or add one at the playhead." : "Import an SRT or VTT, or add captions at the playhead."}</li>`;
  $$("#list textarea").forEach(grow); activeRow = -2;
  $("#track").innerHTML = MEDIA?.dur ? CAPS.map((c, i) => `<i data-i="${i}" style="left:${(c.s / MEDIA.dur) * 100}%;width:${Math.max(0.2, ((c.e - c.s) / MEDIA.dur) * 100)}%"></i>`).join("") : "";
  const has = CAPS.length > 0; $$(".needcaps").forEach((b) => (b.disabled = !has || (b.id === "burnBtn" && !MEDIA?.isVideo)));
}
const grow = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
function changed(snapshot = true, list = true) {
  if (snapshot) { HIST.push(lastJSON); if (HIST.length > 80) HIST.shift(); REDO.length = 0; }
  CAPS.sort((a, b) => a.s - b.s); lastJSON = JSON.stringify(CAPS); paginate(); if (list) renderList(); else { $("#track").innerHTML = MEDIA?.dur ? CAPS.map((c, i) => `<i data-i="${i}" style="left:${(c.s / MEDIA.dur) * 100}%;width:${Math.max(0.2, ((c.e - c.s) / MEDIA.dur) * 100)}%"></i>`).join("") : ""; }
  draw(); autosave();
}
let lastJSON = "[]", saveT = 0;
const autosave = () => { clearTimeout(saveT); saveT = setTimeout(() => MEDIA && sset("cap:" + MEDIA.file.name + ":" + MEDIA.file.size, CAPS), 600); };
const undo = () => { if (!HIST.length) return; REDO.push(lastJSON); CAPS = JSON.parse(HIST.pop()); changed(false); };
const redo = () => { if (!REDO.length) return; HIST.push(lastJSON); CAPS = JSON.parse(REDO.pop()); changed(false); };
const L = $("#list");
L.addEventListener("focusin", (e) => { const r = e.target.closest(".caprow"); if (r && e.target.matches("textarea")) { const c = CAPS[+r.dataset.i]; if (c && vid.paused && (vid.currentTime < c.s || vid.currentTime >= c.e)) vid.currentTime = c.s + 0.01; } });
L.addEventListener("input", (e) => { const r = e.target.closest(".caprow"); if (!r) return; const c = CAPS[+r.dataset.i];
  if (e.target.matches("textarea")) { grow(e.target); if (!typing) { HIST.push(lastJSON); REDO.length = 0; typing = true; } c.text = e.target.value; clearTimeout(typT); typT = setTimeout(() => (typing = false), 800); lastJSON = JSON.stringify(CAPS); paginate(); draw(); autosave(); } });
let typing = false, typT = 0;
L.addEventListener("change", (e) => { const r = e.target.closest(".caprow"); if (!r || !e.target.matches("input")) return; const c = CAPS[+r.dataset.i], v = tparse(e.target.value);
  if (v == null) { e.target.value = tfmt(e.target.matches(".ts") ? c.s : c.e); return toast("Use minutes:seconds, like 1:23.40"); }
  if (e.target.matches(".ts")) c.s = Math.min(v, c.e - 0.1); else c.e = Math.max(v, c.s + 0.1); changed(); });
L.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"), r = e.target.closest(".caprow"); if (!r) return; const i = +r.dataset.i, c = CAPS[i];
  if (!b) { if (!e.target.closest("input,textarea")) { vid.currentTime = c.s + 0.01; draw(); } return; }
  if (b.dataset.a === "del") { CAPS.splice(i, 1); changed(); }
  else if (b.dataset.a === "merge" && CAPS[i + 1]) { const n = CAPS[i + 1]; c.text = (c.text.trim() + " " + n.text.trim()).trim(); c.e = n.e; CAPS.splice(i + 1, 1); changed(); }
  else if (b.dataset.a === "split") { const ta = r.querySelector("textarea"), pos = ta.selectionStart > 0 && ta.selectionStart < c.text.length ? ta.selectionStart : Math.floor(c.text.length / 2);
    let k = c.text.lastIndexOf(" ", pos); if (k <= 0) k = c.text.indexOf(" ", pos); if (k <= 0) return toast("Nothing to split — put the cursor between two words");
    const a = c.text.slice(0, k).trim(), bb = c.text.slice(k).trim(), ws = wordsOf(c), na = a.split(/\s+/).length, mid = ws[na] ? ws[na].s : c.s + (c.e - c.s) * (a.length / c.text.length);
    CAPS.splice(i + 1, 0, { s: mid, e: c.e, text: bb }); c.text = a; c.e = mid; changed(); } });
$("#track").addEventListener("click", (e) => { const b = e.target.closest("i"); const r = $("#track").getBoundingClientRect();
  vid.currentTime = b ? CAPS[+b.dataset.i].s + 0.01 : ((e.clientX - r.left) / r.width) * (MEDIA?.dur || 0); if (b) $(`#list .caprow[data-i="${b.dataset.i}"] textarea`)?.focus(); });
$("#addCap").addEventListener("click", () => { if (!MEDIA) return; const t = vid.currentTime, nx = CAPS.find((c) => c.s > t); CAPS.push({ s: t, e: Math.min(MEDIA.dur || t + 2, nx ? nx.s : t + 2, t + 2), text: "New caption" }); changed();
  const i = CAPS.findIndex((c) => c.s === t); const ta = $(`#list .caprow[data-i="${i}"] textarea`); ta?.focus(); ta?.select(); });
$$("#shift button").forEach((b) => b.addEventListener("click", () => { const d = +b.dataset.d; if (!CAPS.length) return; for (const c of CAPS) { c.s = Math.max(0, c.s + d); c.e = Math.max(c.s + 0.1, c.e + d); } changed(); toast(`Every caption moved ${d > 0 ? "later" : "earlier"} by ${Math.abs(d)} s`); }));
$("#replBtn").addEventListener("click", () => { const f = $("#findIn").value; if (!f) return; const r = $("#replIn").value; let n = 0;
  const re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"); for (const c of CAPS) c.text = c.text.replace(re, () => (n++, r));
  if (n) { changed(); toast(`Replaced ${n} time${n > 1 ? "s" : ""}`); } else toast("Not found"); });

// ================================================================== transcription (worker)
let W = null, running = false, runTimer = 0;
function worker() {
  if (W) return W; W = new Worker("/assets/whisper-worker.js", { type: "module" });
  W.onmessage = ({ data: m }) => {
    if (m.type === "progress") busy(m.text, m.p);
    else if (m.type === "segment") { CAPS.push({ s: m.s, e: m.e, text: m.text }); changed(false); }
    else if (m.type === "lang") { const n = langName(m.lang); $("#langNote").textContent = `Detected ${n}`; }
    else if (m.type === "done") { running = false; busy(null); HIST.push("[]"); const secs = ((performance.now() - runTimer) / 1000).toFixed(0); toast(`${CAPS.length} captions in ${secs} s — edit anything, then export`); runUI(); }
    else if (m.type === "error" || m.type === "cancelled") { running = false; busy(null); runUI(); if (m.type === "error") { console.warn(m.message); toast("Transcription failed: " + m.message); } }
  };
  W.onerror = (e) => { running = false; busy(null); runUI(); toast("The speech model couldn’t start in this browser"); console.warn(e); };
  return W;
}
function transcribe() {
  if (!MEDIA?.audio || running) return;
  if (CAPS.length && !confirm("Replace the current captions with a new transcription?")) return;
  HIST.push(lastJSON); CAPS = []; changed(false); running = true; runTimer = performance.now(); runUI(); busy("Loading the speech model…", 0);
  const a = MEDIA.audio.slice(); worker().postMessage({ cmd: "run", audio: a, key: S.model, lang: S.model === "en" ? "en" : S.lang, task: S.task }, [a.buffer]);
}
function cancelRun() { if (running && W) { W.postMessage({ cmd: "cancel" }); running = false; busy(null); runUI(); } }
function runUI() { $("#runBtn").hidden = running; $("#stopBtn").hidden = !running; $("#runBtn").disabled = !MEDIA?.audio; }
$("#runBtn").addEventListener("click", transcribe); $("#stopBtn").addEventListener("click", () => { cancelRun(); toast("Stopped — the captions so far are kept"); });
function busy(text, p) { const on = text != null; $("#prog").hidden = !on; if (!on) return; $("#progT").textContent = text; $("#progBar").value = p ?? 0; }
const DN = (() => { try { return new Intl.DisplayNames([navigator.language || "en"], { type: "language" }); } catch { return null; } })();
const langName = (c) => { try { return DN?.of(c) || c; } catch { return c; } };
const LANGS = ["en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it", "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur", "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn", "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si", "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo", "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha", "ba", "jw", "su"];
$("#lang").innerHTML = `<option value="auto">Detect automatically</option>` + LANGS.map((c) => [c, langName(c)]).sort((a, b) => a[1].localeCompare(b[1])).map(([c, n]) => `<option value="${c}">${n}</option>`).join("");

// ================================================================== import / export
function parseSubs(txt) {
  const out = []; txt = txt.replace(/\r/g, "").replace(/^\uFEFF/, "");
  for (const block of txt.split(/\n{2,}/)) {
    const lines = block.split("\n").filter((l) => l.trim() !== ""), ti = lines.findIndex((l) => /-->/.test(l)); if (ti < 0) continue;
    const m = lines[ti].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/); if (!m) continue; const s = tparse(m[1].replace(",", ".")), e = tparse(m[2].replace(",", "."));
    const text = lines.slice(ti + 1).join(" ").replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, "").trim(); if (s != null && e != null && text) out.push({ s, e, text });
  }
  return out;
}
$("#importBtn").addEventListener("click", () => $("#subIn").click());
$("#subIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const caps = parseSubs(await f.text()); if (!caps.length) return toast("No captions found in " + f.name);
  HIST.push(lastJSON); CAPS = caps; changed(false); toast(`Imported ${caps.length} captions`); });
const stamp = (t, sep) => { t = Math.max(0, t); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60), ms = Math.round((t - Math.floor(t)) * 1000) % 1000; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${sep}${String(ms).padStart(3, "0")}`; };
const name = (ext) => (MEDIA ? MEDIA.file.name.replace(/\.[^.]+$/, "") : "captions") + ext;
const EXP = {
  srt: () => CAPS.map((c, i) => `${i + 1}\n${stamp(c.s, ",")} --> ${stamp(c.e, ",")}\n${c.text.trim()}\n`).join("\n"),
  vtt: () => "WEBVTT\n\n" + CAPS.map((c) => `${stamp(c.s, ".")} --> ${stamp(c.e, ".")}\n${c.text.trim()}\n`).join("\n"),
  txt: () => CAPS.map((c) => c.text.trim()).join("\n") + "\n",
  json: () => JSON.stringify({ duration: MEDIA?.dur, captions: CAPS.map((c) => ({ start: +c.s.toFixed(3), end: +c.e.toFixed(3), text: c.text.trim(), words: wordsOf(c).map((w) => ({ word: w.w, start: +w.s.toFixed(3), end: +w.e.toFixed(3) })) })) }, null, 2),
};
$$("[data-exp]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.exp; download(new Blob([EXP[k]()], { type: k === "json" ? "application/json" : k === "vtt" ? "text/vtt" : "text/plain" }), name("." + k)); }));
$("#copyTxt").addEventListener("click", async () => { try { await navigator.clipboard.writeText(EXP.txt()); toast("Transcript copied"); } catch { toast("Your browser blocked copying"); } });

let burning = null;
async function burn() {
  if (!MEDIA?.isVideo || burning) return; const ctl = new AbortController(); burning = ctl; vid.pause(); exportUI(true, "Preparing…", 0);
  try {
    const M = await X.mediabunny(), input = new M.Input({ source: new M.BlobSource(MEDIA.file), formats: M.ALL_FORMATS }), fmt = S.vfmt;
    const vt = await input.getPrimaryVideoTrack(), Wd = vt.displayWidth, Hd = vt.displayHeight, c = canvas(Wd, Hd), x = c.getContext("2d"), pages = PAGES, st = { ...S.style };
    let codec = fmt === "webm" ? "vp9" : "avc";
    if (fmt === "webm" && !(await M.canEncodeVideo("vp9", { width: Wd, height: Hd }))) codec = "vp8";
    if (fmt === "mp4" && !(await M.canEncodeVideo("avc", { width: Wd, height: Hd }))) throw new Error("This browser can’t encode MP4 at this size — choose WebM");
    const output = new M.Output({ format: fmt === "webm" ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
    const conv = await M.Conversion.init({ input, output, video: { codec, bitrate: M.QUALITY_HIGH, forceTranscode: true, process: (sm) => { x.clearRect(0, 0, Wd, Hd); sm.drawWithFit ? sm.drawWithFit(x, { fit: "fill" }) : sm.draw(x, 0, 0, Wd, Hd); drawCaptions(x, Wd, Hd, sm.timestamp, st, pages); return c; } },
      audio: fmt === "webm" ? { codec: "opus" } : {} });
    if (!conv.isValid) throw new Error("Can’t convert this file: " + conv.discardedTracks.map((t) => `${t.track.type} ${t.reason.replace(/_/g, " ")}`).join(", "));
    conv.onProgress = (p) => exportUI(true, `Burning in captions · ${Math.round(p * 100)}%`, p); ctl.signal.addEventListener("abort", () => conv.cancel());
    await conv.execute(); input.dispose?.();
    const dropped = conv.discardedTracks.filter((t) => t.reason !== "discarded_by_user"); if (dropped.length) toast(`Saved without the ${dropped.map((t) => t.track.type).join(" and ")} track`);
    download(new Blob([output.target.buffer], { type: output.format.mimeType }), name("-captioned." + fmt)); toast("Video saved with captions");
  } catch (e) { if (!ctl.signal.aborted) { console.warn(e); toast(e.message || "Export failed"); } }
  burning = null; exportUI(false);
}
async function overlay() {
  if (!MEDIA || burning) return; const ctl = new AbortController(); burning = ctl; vid.pause();
  try {
    const caps = await X.capabilities(); if (!caps.webm) throw new Error("This browser can’t encode WebM");
    let Wd = MEDIA.isVideo ? MEDIA.W : 1920, Hd = MEDIA.isVideo ? MEDIA.H : 1080; const k = Math.min(1, 1920 / Math.max(Wd, Hd)); Wd = Math.round(Wd * k / 2) * 2; Hd = Math.round(Hd * k / 2) * 2;
    const c = canvas(Wd, Hd), x = c.getContext("2d"), fps = 30, frames = Math.ceil(MEDIA.dur * fps), pages = PAGES, st = { ...S.style };
    const blob = await X.encodeVideo({ canvas: c, fps, frames, format: "webm", alpha: true, signal: ctl.signal, onProgress: (p) => exportUI(true, `Rendering the overlay · ${Math.round(p * 100)}%`, p),
      draw: (i, t) => { x.clearRect(0, 0, Wd, Hd); drawCaptions(x, Wd, Hd, t, st, pages); } });
    download(blob, name("-captions-overlay.webm")); toast("Transparent overlay saved — put it on a track above your video");
  } catch (e) { if (!ctl.signal.aborted && e.name !== "AbortError") { console.warn(e); toast(e.message || "Export failed"); } }
  burning = null; exportUI(false);
}
function exportUI(on, text, p) { $("#xprog").hidden = !on; if (on) { $("#xprogT").textContent = text; $("#xprogBar").value = p || 0; } $("#burnBtn").disabled = on || !MEDIA?.isVideo || !CAPS.length; $("#overlayBtn").disabled = on || !CAPS.length; }
$("#burnBtn").addEventListener("click", burn); $("#overlayBtn").addEventListener("click", overlay); $("#xstop").addEventListener("click", () => burning?.abort());

// ================================================================== style panel
const FONTS = Object.keys(SYSTEM_FONTS);
function presetThumbs() {
  $("#presets").innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button class="cappre" data-p="${k}" aria-pressed="${S.preset === k}"><canvas width="240" height="96" aria-hidden="true"></canvas><span>${p.name}</span></button>`).join("");
  const words = [{ w: "Make", s: 0, e: 1 }, { w: "it", s: 1, e: 2 }, { w: "pop", s: 2, e: 3.2 }];
  for (const b of $$("#presets .cappre")) { const p = PRESETS[b.dataset.p], cv = b.querySelector("canvas"), x = cv.getContext("2d"), g = x.createLinearGradient(0, 0, 240, 96); g.addColorStop(0, "#3a3f4b"); g.addColorStop(1, "#1d2027"); x.fillStyle = g; x.fillRect(0, 0, 240, 96);
    const ws = p.words > 0 ? words.slice(-p.words) : words, old = S.style; S.style = p;
    drawCaptions(x, 240, 96, p.karaoke || p.reveal ? 1.5 : 2.5, { ...p, y: 52, size: p.words === 1 ? 44 : p.size >= 5 ? 32 : 28, width: 94, anim: "none" }, [{ s: 0, e: 3, words: ws }]); S.style = old; }
}
$("#presets").addEventListener("click", (e) => { const b = e.target.closest(".cappre"); if (!b) return; S.preset = b.dataset.p; S.style = { ...PRESETS[b.dataset.p] }; save(); syncStyle(); restyle(); });
const restyle = () => { paginate(); draw(); };
function bindStyle(id, key, fn = (v) => v, ev = "input") { $(id).addEventListener(ev, (e) => { S.style[key] = fn(e.target.type === "checkbox" ? e.target.checked : e.target.value); S.preset = "custom"; save(); $$("#presets .cappre").forEach((b) => b.setAttribute("aria-pressed", "false")); outs(); restyle(); }); }
bindStyle("#sFont", "font", String, "change"); bindStyle("#sSize", "size", Number); bindStyle("#sY", "y", Number); bindStyle("#sColor", "color"); bindStyle("#sHl", "hl"); bindStyle("#sOutline", "outline", Number);
bindStyle("#sBoxCol", "boxCol"); bindStyle("#sBoxOp", "boxOp", Number); bindStyle("#sUpper", "upper", Boolean, "change"); bindStyle("#sReveal", "reveal", Boolean, "change"); bindStyle("#sKaraoke", "karaoke", Boolean, "change"); bindStyle("#sWidth", "width", Number);
for (const [id, key, num] of [["#sWeight", "weight", 1], ["#sWords", "words", 1], ["#sBox", "box", 0], ["#sAnim", "anim", 0]]) $$(id + " button").forEach((b) => b.addEventListener("click", () => { S.style[key] = num ? +b.dataset.v : b.dataset.v; S.preset = "custom"; save(); syncStyle(); restyle(); }));
function outs() { const st = S.style; $("#sSizeV").textContent = st.size.toFixed(1); $("#sYV").textContent = st.y + "%"; $("#sOutlineV").textContent = st.outline; $("#sBoxOpV").textContent = st.boxOp + "%"; $("#sWidthV").textContent = st.width + "%"; $("#boxRow").hidden = st.box === "none"; }
function syncStyle() {
  const st = S.style; $$("#presets .cappre").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p === S.preset)));
  $("#sFont").value = st.font; $("#sSize").value = st.size; $("#sY").value = st.y; $("#sColor").value = st.color; $("#sHl").value = st.hl; $("#sOutline").value = st.outline; $("#sBoxCol").value = st.boxCol; $("#sBoxOp").value = st.boxOp; $("#sWidth").value = st.width;
  $("#sUpper").checked = st.upper; $("#sReveal").checked = st.reveal; $("#sKaraoke").checked = st.karaoke;
  for (const [id, key] of [["#sWeight", "weight"], ["#sWords", "words"], ["#sBox", "box"], ["#sAnim", "anim"]]) $$(id + " button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === String(st[key]))));
  outs();
}
async function fonts() { const saved = await loadSavedFonts().catch(() => []); const list = [...FONTS, ...saved.filter((f) => !FONTS.includes(f))]; if (!list.includes(S.style.font)) list.push(S.style.font);
  $("#sFont").innerHTML = list.map((f) => `<option>${f.replace(/</g, "")}</option>`).join(""); $("#sFont").value = S.style.font; }
$("#fontUp").addEventListener("click", () => $("#fontIn").click());
$("#fontIn").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { const n = await saveFont(f); await fonts(); S.style.font = n; save(); syncStyle(); restyle(); toast(`${n} added — it’s saved for every studio`); } catch { toast("That font file couldn’t be read"); } });

// transcribe panel
$$("#models button").forEach((b) => b.addEventListener("click", () => { S.model = b.dataset.v; save(); syncRun(); }));
$("#lang").addEventListener("change", (e) => { S.lang = e.target.value; save(); $("#langNote").textContent = ""; });
$("#translate").addEventListener("change", (e) => { S.task = e.target.checked ? "translate" : "transcribe"; save(); });
$$("#vfmts button").forEach((b) => b.addEventListener("click", () => { S.vfmt = b.dataset.v; save(); syncRun(); }));
function syncRun() { $$("#models button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.model))); $("#langRow").hidden = $("#trRow").hidden = S.model === "en"; $("#lang").value = S.lang; $("#translate").checked = S.task === "translate";
  $$("#vfmts button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.vfmt))); runUI(); }

// ================================================================== input + keys
const pick = () => $("#fileIn").click();
$("#drop").addEventListener("click", pick); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
$("#openBtn").addEventListener("click", pick); $("#fileIn").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) open(f); });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", (e) => { const fs = [...(e.dataTransfer?.files || [])]; document.body.classList.remove("svg-over"); if (!fs.length) return; e.preventDefault();
  const sub = fs.find((f) => /\.(srt|vtt)$/i.test(f.name)), med = fs.find((f) => !/\.(srt|vtt)$/i.test(f.name));
  (async () => { if (med) await open(med); if (sub) { const caps = parseSubs(await sub.text()); if (caps.length) { HIST.push(lastJSON); CAPS = caps; changed(false); toast(`Imported ${caps.length} captions`); } } })(); });
$("#sample").addEventListener("click", async () => { const b = await (await fetch("/assets/captions-sample.mp4")).blob(); open(new File([b], "sample-talk.mp4", { type: "video/mp4" })); });
addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.target.closest?.("input,textarea")) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (e.target.closest?.("input,select,textarea,button") || e.metaKey || e.ctrlKey || e.altKey || $(".sheet-ovl") || !MEDIA) return;
  if (e.key === " " || e.key === "k" || e.key === "K") { e.preventDefault(); vid.paused ? vid.play() : vid.pause(); }
  else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") { e.preventDefault(); vid.currentTime = Math.max(0, vid.currentTime - (e.shiftKey || e.key.toLowerCase() === "j" ? 5 : 1)); }
  else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") { e.preventDefault(); vid.currentTime = Math.min(MEDIA.dur, vid.currentTime + (e.shiftKey || e.key.toLowerCase() === "l" ? 5 : 1)); }
  else if (e.key === "n" || e.key === "N") $("#addCap").click();
  else if (e.key === "t" || e.key === "T") transcribe();
});
shortcut("Space / K", "Play or pause"); shortcut("← → / J L", "Back or forward 1 s / 5 s"); shortcut("N", "New caption at the playhead"); shortcut("T", "Transcribe"); shortcut("⌘Z ⇧⌘Z", "Undo, redo caption edits");
command({ t: "Captions: export SRT", i: "▤", k: "captions subtitles srt export download", run: () => CAPS.length ? $('[data-exp="srt"]').click() : toast("No captions yet") });
command({ t: "Captions: burn into the video", i: "▤", k: "captions subtitles burn in hardcode video export", run: () => burn() });

presetThumbs(); fonts().then(syncStyle); syncStyle(); syncRun(); renderList();
document.fonts?.ready.then(() => { presetThumbs(); draw(); });
