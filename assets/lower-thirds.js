// Lower Thirds & Captions — eternldraft. Animated name/title graphics (10 templates, 5 in/out animations) and styled
// captions from SRT / VTT / plain text (box, outline, pill, karaoke, word-by-word pop). Preview over transparent,
// sample, green-screen or your own image/video. Exports transparent WebM, PNG sequence, GIF, MP4 and PNG stills.
import * as X from "/assets/kit/export.js";
import { SYSTEM_FONTS, fontCSS, loadSavedFonts, saveFont, get as sget } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, dropZone, command, shortcut } = window.ED;
const KEY = "ed-lower-v1";
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const E = { out: (t) => 1 - (1 - t) ** 3, inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), back: (t) => { const c = 1.70158, c3 = c + 1; return 1 + c3 * (t - 1) ** 3 + c * (t - 1) ** 2; } };
const SAMPLE = `1
00:00:00,300 --> 00:00:02,400
Welcome back to the studio.

2
00:00:02,600 --> 00:00:05,200
Today we're designing motion graphics
that actually feel alive.

3
00:00:05,400 --> 00:00:07,800
Let's get started.`;
const STYLES = { bar: "Bar", panel: "Panel", pill: "Pill", underline: "Underline", news: "News", glass: "Glass", split: "Split", neon: "Neon", stack: "Eyebrow", corner: "Brackets" };
const ANIMS = { slide: "Slide", wipe: "Wipe", fade: "Fade", pop: "Pop", type: "Type" };
const CSTYLES = { box: "Box", outline: "Outline", pill: "Pill", karaoke: "Karaoke", pop: "Pop" };
const SIZES = { "1920x1080": "1080p · 1920 × 1080", "3840x2160": "4K · 3840 × 2160", "1280x720": "720p · 1280 × 720", "1080x1920": "Vertical · 1080 × 1920", "1080x1350": "Portrait · 1080 × 1350", "1080x1080": "Square · 1080 × 1080" };
const DEF = { mode: "lower", style: "bar", name: "Alex Morgan", title: "Creative Director, Northwind", line3: "", font: "System Sans", weight: "700", accent: "#0a84ff", ink: "#ffffff", panel: "#111114", pos: "bl", margin: 6, scale: 1, anim: "slide", tin: 0.8, hold: 3, tout: 0.6, fps: 30, canvas: "1920x1080", bg: "sample", srt: SAMPLE, cstyle: "box", cpos: "bottom", csize: 1, upper: false };
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const fromHash = () => { try { const h = location.hash.slice(1); if (h.startsWith("l=")) S = { ...S, ...JSON.parse(decodeURIComponent(escape(atob(h.slice(2))))) }; } catch {} };
fromHash();
if (S.bg === "image" || S.bg === "video") S.bg = "sample"; // footage is never stored
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const csize = () => S.canvas.split("x").map(Number);
const fam = () => fontCSS(S.font) + (SYSTEM_FONTS[S.font] ? ", sans-serif" : "");
const lum = (h) => { const n = parseInt(h.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const on = (h) => (lum(h) > 0.4 ? "#111114" : "#ffffff");
const rgba = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

// ================================================================== captions: parsing
const tm = (s) => s.trim().replace(",", ".").split(":").reduce((a, v) => a * 60 + parseFloat(v), 0);
function parseSubs(txt) {
  txt = (txt || "").replace(/\r/g, "").replace(/^WEBVTT[^\n]*\n/, "");
  if (/-->/.test(txt)) {
    const out = [];
    for (const blk of txt.split(/\n\s*\n/)) {
      const ls = blk.split("\n"), i = ls.findIndex((l) => l.includes("-->")); if (i < 0) continue;
      const [a, b] = ls[i].split("-->"), text = ls.slice(i + 1).join("\n").replace(/<[^>]+>/g, "").trim();
      const s = tm(a), e = tm(b.trim().split(/\s+/)[0]); if (text && e > s) out.push({ s, e, text });
    }
    return out.sort((x, y) => x.s - y.s);
  }
  // plain text: one caption per line, timed at reading speed
  let t = 0.3; const out = [];
  for (const line of txt.split("\n").map((l) => l.trim()).filter(Boolean)) { const d = Math.max(1.2, line.split(/\s+/).length * 0.36 + 0.4); out.push({ s: t, e: t + d, text: line }); t += d + 0.15; }
  return out;
}
const fmtT = (x, sep) => { const ms = Math.round(x * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${sep}${String(ms % 1000).padStart(3, "0")}`; };
const toSRT = (cs) => cs.map((c, i) => `${i + 1}\n${fmtT(c.s, ",")} --> ${fmtT(c.e, ",")}\n${c.text}`).join("\n\n") + "\n";
const toVTT = (cs) => "WEBVTT\n\n" + cs.map((c) => `${fmtT(c.s, ".")} --> ${fmtT(c.e, ".")}\n${c.text}`).join("\n\n") + "\n";
let CUES = parseSubs(S.srt);
const duration = () => S.mode === "captions" ? Math.max(1, (CUES.length ? CUES[CUES.length - 1].e : 0) + 0.3, BGV && S.bg === "video" ? BGV.dur : 0) : S.tin + S.hold + S.tout;

// ================================================================== lower-third drawing
let st = S.style; // style being drawn (thumbnails override it)
function text(g, L, s, x, y, size, weight, color, p, o = {}) {
  if (p <= 0 || !s) return;
  g.save(); g.font = `${weight} ${size}px ${L.fam}`; g.fillStyle = color; g.textBaseline = "alphabetic"; if (o.ls) g.letterSpacing = o.ls + "px"; if (o.alpha) g.globalAlpha *= o.alpha;
  const w = g.measureText(s).width, A = S.anim;
  if (A === "type") s = s.slice(0, Math.round(s.length * clamp(p)));
  else if (A === "fade") { g.globalAlpha *= p; y += (1 - p) * size * 0.4; }
  else if (A === "pop") { const k = Math.max(0, E.back(p)), cx = x + w / 2, cy = y - size * 0.35; g.globalAlpha *= clamp(p * 2); g.translate(cx, cy); g.scale(k, k); g.translate(-cx, -cy); }
  else { g.beginPath(); g.rect(x - size * 0.3, y - size * 1.05, w + size * 0.6, size * 1.4); g.clip(); if (A === "slide") y += (1 - p) * size * 1.25; else { g.beginPath(); g.rect(x - size * 0.3, y - size * 1.05, (w + size * 0.6) * p, size * 1.4); g.clip(); } }
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = size * 0.55; g.fillText(s, x, y); g.shadowBlur = size * 0.15; }
  g.fillText(s, x, y); g.restore();
}
function box(g, x, y, w, h, r, fill, p, o = {}) {
  if (p <= 0) return; g.save(); const A = S.anim;
  if (A === "fade") g.globalAlpha *= p;
  else if (A === "pop") { const k = Math.max(0, E.back(p)); g.translate(x + w / 2, y + h / 2); g.scale(k, k); g.translate(-x - w / 2, -y - h / 2); g.globalAlpha *= clamp(p * 2); }
  else if (o.vertical) { y += h * (1 - p); h *= p; } else w *= p;
  if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.lw; }
  g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.max(0, Math.min(r, w / 2, h / 2))); g.fill(); if (o.stroke) g.stroke(); g.restore();
}
function measure(g, L, s, size, weight, ls = 0) { if (!s) return 0; g.save(); g.font = `${weight} ${size}px ${L.fam}`; if (ls) g.letterSpacing = ls + "px"; const w = g.measureText(s).width; g.restore(); return w; }
// each template: size(L) → [w, h]; draw(g, L, x, y, P) with P = [background, name, title, extra] progresses
const T = {
  bar: { size: (L) => [L.u * 30 + Math.max(L.nw, L.tw, L.lw), L.n * 1.15 + L.t * 1.45 + (L.l3 ? L.l * 1.5 : 0)],
    draw: (g, L, x, y, P, h) => { box(g, x, y, 8 * L.u, h, 4 * L.u, S.accent, P[0], { vertical: true }); const X0 = x + 30 * L.u;
      text(g, L, S.name, X0, y + L.n * 0.92, L.n, S.weight, S.ink, P[1]); text(g, L, S.title, X0, y + L.n * 1.15 + L.t * 1.05, L.t, 500, S.ink, P[2], { alpha: 0.82 }); text(g, L, S.line3, X0, y + L.n * 1.15 + L.t * 1.45 + L.l * 1.1, L.l, 600, S.accent, P[3]); } },
  panel: { size: (L) => [Math.max(L.nw + L.pad * 2, L.sw + L.pad * 1.6), L.n * 1.5 + L.t * 1.7],
    draw: (g, L, x, y, P) => { box(g, x, y, L.nw + L.pad * 2, L.n * 1.5, 6 * L.u, S.panel, P[0]); text(g, L, S.name, x + L.pad, y + L.n * 1.08, L.n, S.weight, S.ink, P[1]);
      box(g, x, y + L.n * 1.5, L.sw + L.pad * 1.6, L.t * 1.7, 6 * L.u, S.accent, P[2]); text(g, L, L.sub, x + L.pad * 0.8, y + L.n * 1.5 + L.t * 1.18, L.t, 600, on(S.accent), P[3]); } },
  pill: { size: (L) => { const h = L.n * 1.1 + L.t * 1.3 + 32 * L.u; return [h + Math.max(L.nw, L.sw) + 40 * L.u, h]; },
    draw: (g, L, x, y, P, h, w) => { box(g, x, y, w, h, h / 2, S.panel, P[0]); const d = h - 16 * L.u;
      if (P[1] > 0) { g.save(); const k = S.anim === "fade" ? 1 : Math.max(0, E.back(P[1])); g.globalAlpha *= clamp(P[1] * 2); g.translate(x + 8 * L.u + d / 2, y + h / 2); g.scale(k, k); g.fillStyle = S.accent; g.beginPath(); g.arc(0, 0, d / 2, 0, 7); g.fill();
        g.fillStyle = on(S.accent); g.font = `700 ${d * 0.38}px ${L.fam}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(S.name.split(/\s+/).map((w) => w[0] || "").slice(0, 2).join("").toUpperCase(), 0, d * 0.03); g.restore(); }
      const X0 = x + h + 8 * L.u; text(g, L, S.name, X0, y + 16 * L.u + L.n * 0.95, L.n, S.weight, S.ink, P[2]); text(g, L, L.sub, X0, y + 16 * L.u + L.n * 1.1 + L.t * 1.05, L.t, 500, S.ink, P[3], { alpha: 0.75 }); } },
  underline: { size: (L) => [Math.max(L.nw, L.tw, L.lw), L.n * 1.1 + 22 * L.u + L.t * 1.2 + (L.l3 ? L.l * 1.5 : 0)],
    draw: (g, L, x, y, P) => { text(g, L, S.name, x, y + L.n * 0.92, L.n, S.weight, S.ink, P[1]); box(g, x, y + L.n * 1.1, L.nw, 6 * L.u, 3 * L.u, S.accent, P[0]);
      text(g, L, S.title, x, y + L.n * 1.1 + 22 * L.u + L.t * 0.9, L.t, 500, S.ink, P[2], { alpha: 0.85 }); text(g, L, S.line3, x, y + L.n * 1.1 + 22 * L.u + L.t * 1.2 + L.l * 1.15, L.l, 600, S.accent, P[3]); } },
  news: { size: (L) => [Math.max(L.nw + L.pad * 2, L.tw + L.pad * 2, 1), (L.l3 ? L.l * 1.8 + 8 * L.u : 0) + L.n * 1.45 + L.t * 1.8],
    draw: (g, L, x, y, P, h, w) => { let Y = y; if (L.l3) { const tw = measure(g, L, S.line3.toUpperCase(), L.l, 800, 2 * L.u) + L.l * 1.2; box(g, x, Y, tw, L.l * 1.8, 4 * L.u, "#e5262b", P[3]); text(g, L, S.line3.toUpperCase(), x + L.l * 0.6, Y + L.l * 1.27, L.l, 800, "#ffffff", P[3], { ls: 2 * L.u }); Y += L.l * 1.8 + 8 * L.u; }
      box(g, x, Y, L.nw + L.pad * 2, L.n * 1.45, 0, S.accent, P[0]); text(g, L, S.name, x + L.pad, Y + L.n * 1.05, L.n, S.weight, on(S.accent), P[1]);
      box(g, x, Y + L.n * 1.45, w, L.t * 1.8, 0, S.panel, P[0]); text(g, L, S.title, x + L.pad, Y + L.n * 1.45 + L.t * 1.24, L.t, 500, S.ink, P[2]); } },
  glass: { size: (L) => [Math.max(L.nw, L.sw) + L.pad * 2 + 18 * L.u, L.n * 1.2 + L.t * 1.3 + L.pad * 1.3],
    draw: (g, L, x, y, P, h, w) => { box(g, x, y, w, h, 22 * L.u, rgba(S.panel, 0.55), P[0], { stroke: "rgba(255,255,255,.22)", lw: 1.5 * L.u }); box(g, x + L.pad * 0.75, y + L.pad * 0.7, 6 * L.u, h - L.pad * 1.4, 3 * L.u, S.accent, P[1], { vertical: true });
      const X0 = x + L.pad + 18 * L.u; text(g, L, S.name, X0, y + L.pad * 0.65 + L.n * 0.95, L.n, S.weight, S.ink, P[2]); text(g, L, L.sub, X0, y + L.pad * 0.65 + L.n * 1.2 + L.t * 0.98, L.t, 500, S.ink, P[3], { alpha: 0.8 }); } },
  split: { size: (L) => [L.nw + 46 * L.u + measure(g0, L, L.sub, L.t * 1.15, 500), L.n * 1.3],
    draw: (g, L, x, y, P) => { text(g, L, S.name, x, y + L.n * 1.0, L.n, S.weight, S.ink, P[1]); box(g, x + L.nw + 20 * L.u, y + L.n * 0.2, 6 * L.u, L.n * 0.95, 3 * L.u, S.accent, P[0], { vertical: true });
      text(g, L, L.sub, x + L.nw + 46 * L.u, y + L.n * 0.98, L.t * 1.15, 500, S.ink, P[2], { alpha: 0.85 }); } },
  neon: { size: (L) => [Math.max(L.nw, L.sw), L.n * 1.2 + L.t * 1.45],
    draw: (g, L, x, y, P) => { text(g, L, S.name, x, y + L.n * 0.95, L.n, S.weight, S.ink, P[1], { glow: S.accent }); text(g, L, L.sub, x, y + L.n * 1.2 + L.t * 1.1, L.t, 600, S.ink, P[2], { glow: S.accent, alpha: 0.92 }); } },
  stack: { size: (L) => [Math.max(L.nw * 1.12, measure(g0, L, S.title.toUpperCase(), L.t * 0.8, 700, 4 * L.u) + 46 * L.u, L.lw), L.t * 1.3 + L.n * 1.3 + (L.l3 ? L.l * 1.5 : 0)],
    draw: (g, L, x, y, P) => { box(g, x, y + L.t * 0.42, 34 * L.u, 4 * L.u, 2 * L.u, S.accent, P[0]); text(g, L, S.title.toUpperCase(), x + 46 * L.u, y + L.t * 0.75, L.t * 0.8, 700, S.accent, P[2], { ls: 4 * L.u });
      text(g, L, S.name, x, y + L.t * 1.3 + L.n * 1.08, L.n * 1.12, Math.max(700, +S.weight), S.ink, P[1]); text(g, L, S.line3, x, y + L.t * 1.3 + L.n * 1.3 + L.l * 1.1, L.l, 500, S.ink, P[3], { alpha: 0.75 }); } },
  corner: { size: (L) => [Math.max(L.nw, L.sw) + L.pad * 2, L.n * 1.15 + L.t * 1.3 + L.pad * 1.5],
    draw: (g, L, x, y, P, h, w) => { const len = 26 * L.u * clamp(P[0]), lw = 4 * L.u; if (len > 0) { g.save(); g.strokeStyle = S.accent; g.lineWidth = lw; g.lineCap = "square"; g.beginPath();
        for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { g.moveTo(cx, cy + sy * len); g.lineTo(cx, cy); g.lineTo(cx + sx * len, cy); }
        g.stroke(); g.restore(); }
      text(g, L, S.name, x + L.pad, y + L.pad * 0.75 + L.n * 0.92, L.n, S.weight, S.ink, P[1]); text(g, L, L.sub, x + L.pad, y + L.pad * 0.75 + L.n * 1.15 + L.t * 0.98, L.t, 500, S.ink, P[2], { alpha: 0.85 }); } },
};
const g0 = document.createElement("canvas").getContext("2d");
function lower(g, W, H, t) {
  const u = (Math.min(W, H) / 1080) * S.scale, L = { u, fam: fam(), n: 56 * u, t: 30 * u, l: 24 * u, pad: 26 * u, l3: !!S.line3 };
  L.sub = S.title + (S.line3 && !["bar", "underline", "news", "stack"].includes(st) ? "  ·  " + S.line3 : "");
  L.nw = measure(g, L, S.name, L.n, S.weight); L.tw = measure(g, L, S.title, L.t, 500); L.sw = measure(g, L, L.sub, L.t, 500); L.lw = measure(g, L, S.line3, L.l, 600);
  const tpl = T[st] || T.bar, [w, h] = tpl.size(L), mx = (W * S.margin) / 100, my = (H * S.margin) / 100 * 1.3, p = S.pos;
  const x = p[1] === "l" ? mx : p[1] === "r" ? W - mx - w : (W - w) / 2, y = p[0] === "t" ? my : H - my - h;
  const stg = S.tin * 0.16, P = [0, 1, 2, 3].map((k) => { const a = E.out(clamp((t - k * stg) / Math.max(0.05, S.tin * 0.6))), b = E.inout(clamp((t - S.tin - S.hold - (3 - k) * stg * 0.5) / Math.max(0.05, S.tout * 0.7))); return a * (1 - b); });
  tpl.draw(g, L, x, y, P, h, w);
}

// ================================================================== captions drawing
function wrap(g, s, max) { const out = []; for (const para of s.split("\n")) { let line = ""; for (const w of para.split(/\s+/)) { const tt = line ? line + " " + w : w; if (g.measureText(tt).width > max && line) { out.push(line); line = w; } else line = tt; } if (line) out.push(line); } return out; }
function captions(g, W, H, t) {
  const c = CUES.find((q) => t >= q.s && t < q.e); if (!c) return;
  const u = (Math.min(W, H) / 1080) * S.csize, size = (H > W ? 62 : 54) * u, F = fam(), up = (s) => (S.upper ? s.toUpperCase() : s), cs = S.cstyle;
  const yC = S.cpos === "top" ? H * 0.14 : S.cpos === "middle" ? H * 0.5 : H > W ? H * 0.72 : H * 0.84, a = clamp(Math.min((t - c.s) / 0.12, (c.e - t) / 0.12));
  g.save(); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const words = c.text.replace(/\n/g, " ").split(/\s+/).filter(Boolean), chars = words.map((w) => w.length + 1), tot = chars.reduce((x, y) => x + y, 0);
  let acc = 0; const wt = words.map((w, i) => { const s0 = c.s + ((c.e - c.s) * acc) / tot; acc += chars[i]; return s0; });
  const cur = wt.findLastIndex((s0) => t >= s0);
  if (cs === "pop") {
    const gi = Math.floor(Math.max(0, cur) / 3), grp = words.slice(gi * 3, gi * 3 + 3), sz = size * 1.3; g.font = `900 ${sz}px ${F}`;
    const ws = grp.map((w) => g.measureText(up(w)).width), sp = sz * 0.42, total = ws.reduce((x, y) => x + y, 0) + sp * (grp.length - 1); let x = W / 2 - total / 2;
    grp.forEach((w, i) => { const k = gi * 3 + i, d = t - wt[k]; if (d < 0) { x += ws[i] + sp; return; } const s = k === cur ? E.back(clamp(d / 0.18)) : 1; g.save(); g.translate(x + ws[i] / 2, yC); g.scale(s, s);
      g.lineWidth = sz * 0.2; g.strokeStyle = "#000"; g.strokeText(up(w), 0, 0); g.fillStyle = k === cur ? S.accent : S.ink; g.fillText(up(w), 0, 0); g.restore(); x += ws[i] + sp; });
    g.restore(); return;
  }
  g.globalAlpha = a; g.font = `${S.weight} ${size}px ${F}`;
  const lines = wrap(g, up(c.text), W * 0.8), lh = size * 1.3, y0 = yC - ((lines.length - 1) * lh) / 2;
  if (cs === "pill") { const mw = Math.max(...lines.map((l) => g.measureText(l).width)), ph = lines.length * lh + size * 0.6; g.fillStyle = S.accent; g.beginPath(); g.roundRect(W / 2 - mw / 2 - size * 0.7, y0 - lh / 2 - size * 0.3 + size * 0.15, mw + size * 1.4, ph, size * 0.5); g.fill(); }
  let wi = 0;
  lines.forEach((l, i) => { const y = y0 + i * lh, w = g.measureText(l).width;
    if (cs === "box") { g.fillStyle = rgba(S.panel, 0.78); g.beginPath(); g.roundRect(W / 2 - w / 2 - size * 0.35, y - lh / 2 + size * 0.02, w + size * 0.7, lh, size * 0.16); g.fill(); }
    if (cs === "outline" || cs === "karaoke") { g.lineWidth = size * 0.17; g.strokeStyle = "#000"; g.strokeText(l, W / 2, y); }
    if (cs === "karaoke") { let x = W / 2 - w / 2; g.textAlign = "left"; for (const word of l.split(" ")) { const ww = g.measureText(word + " ").width; g.fillStyle = wi <= cur ? S.accent : S.ink; g.fillText(word, x, y); x += ww; wi++; } g.textAlign = "center"; }
    else { g.fillStyle = cs === "pill" ? on(S.accent) : S.ink; g.fillText(l, W / 2, y); } });
  g.restore();
}

// ================================================================== backgrounds
let BGI = null, BGV = null; // image bitmap; { el (video element), file, dur }
function sampleBg(g, W, H) {
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#1d2b4f"); gr.addColorStop(0.55, "#3b2a5c"); gr.addColorStop(1, "#151021"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (const [x, y, r, c] of [[0.72, 0.38, 0.32, "rgba(255,159,10,.55)"], [0.28, 0.25, 0.25, "rgba(100,210,255,.35)"], [0.58, 0.8, 0.3, "rgba(191,90,242,.4)"]]) { const rg = g.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * Math.max(W, H)); rg.addColorStop(0, c); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
}
function cover(g, src, sw, sh, W, H) { const k = Math.max(W / sw, H / sh); g.drawImage(src, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k); }
function checker(g, W, H) { const s = Math.max(8, Math.round(W / 60)); g.fillStyle = "#e9e9ec"; g.fillRect(0, 0, W, H); g.fillStyle = "#d4d4d8"; for (let y = 0; y < H; y += s) for (let x = (y / s) % 2 ? s : 0; x < W; x += 2 * s) g.fillRect(x, y, s, s); }
const transparent = () => S.bg === "none";
function drawBg(g, W, H, frame) {
  if (S.bg === "sample") sampleBg(g, W, H); else if (S.bg === "green") { g.fillStyle = "#00b140"; g.fillRect(0, 0, W, H); }
  else if (S.bg === "image" && BGI) cover(g, BGI, BGI.width, BGI.height, W, H);
  else if (S.bg === "video" && frame) cover(g, frame, frame.videoWidth || frame.width, frame.videoHeight || frame.height, W, H);
  else if (S.bg === "image" || S.bg === "video") sampleBg(g, W, H);
}
function render(g, W, H, t, { preview = false, frame = null, greenIfClear = false } = {}) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (transparent()) { if (preview) checker(g, W, H); else if (greenIfClear) { g.fillStyle = "#00b140"; g.fillRect(0, 0, W, H); } } else drawBg(g, W, H, frame);
  st = S.style; if (S.mode === "captions") captions(g, W, H, t); else lower(g, W, H, t);
}

// ================================================================== preview
const cv = $("#cv"), frameEl = $("#mframe"); let playing = true, t0 = performance.now(), T0 = 0, busy = false;
function fit() { const [W, H] = csize(), r = $("#mstage").getBoundingClientRect(), maxH = Math.max(240, Math.min(r.height || 540, innerHeight - 260)), s = Math.min(r.width / W, maxH / H); frameEl.style.width = Math.round(W * s) + "px"; frameEl.style.height = Math.round(H * s) + "px"; }
new ResizeObserver(fit).observe($("#mstage"));
const now = () => { const D = duration(), cyc = S.mode === "captions" ? D : D + 0.6; return playing ? (T0 + (performance.now() - t0) / 1000) % cyc : T0; };
function loop() {
  if (!busy) {
    const [W0, H0] = csize(), r = frameEl.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.max(2, Math.round(r.width * dpr)), H = Math.max(2, Math.round((r.width * dpr * H0) / W0));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const t = now(), D = duration(); let fr = null;
    if (S.bg === "video" && BGV) { const want = t % BGV.dur; if (!playing || Math.abs(BGV.el.currentTime - want) > 0.25) { try { BGV.el.currentTime = want; } catch {} } if (playing && BGV.el.paused) BGV.el.play().catch(() => {}); if (!playing && !BGV.el.paused) BGV.el.pause(); fr = BGV.el.readyState >= 2 ? BGV.el : null; }
    render(cv.getContext("2d"), W, H, t, { preview: true, frame: fr });
    if (document.activeElement !== $("#scrub")) $("#scrub").value = String(Math.round((Math.min(t, D) / D) * 1000));
    $("#tcode").textContent = `${Math.min(t, D).toFixed(2)} / ${D.toFixed(1)}s`;
  }
  requestAnimationFrame(loop);
}
$("#play").addEventListener("click", () => togglePlay());
function togglePlay() { T0 = now(); playing = !playing; t0 = performance.now(); $("#playIco").setAttribute("d", playing ? "M7 5h3v14H7zM14 5h3v14h-3z" : "M8 5v14l11-7z"); $("#play").setAttribute("aria-label", playing ? "Pause" : "Play"); }
$("#scrub").addEventListener("input", (e) => { if (playing) togglePlay(); T0 = (+e.target.value / 1000) * duration(); });

// ================================================================== thumbnails
let thumbT = 0;
function thumbs() { clearTimeout(thumbT); thumbT = setTimeout(() => { for (const b of $$("#styles .lstyle")) { const c = b.querySelector("canvas"), g = c.getContext("2d"), W = 1920, H = 1080, k = c.width / W;
  g.setTransform(k, 0, 0, k, 0, 0); sampleBg(g, W, H); const sv = { pos: S.pos, scale: S.scale, margin: S.margin, anim: S.anim }; Object.assign(S, { pos: "bl", scale: 1.5, margin: 6 }); st = b.dataset.s; lower(g, W, H, S.tin + S.hold * 0.5); Object.assign(S, sv); st = S.style; } }, 60); }
$("#styles").innerHTML = Object.entries(STYLES).map(([id, n]) => `<button class="lstyle" data-s="${id}"><canvas width="192" height="108"></canvas><b>${n}</b></button>`).join("");
$$("#styles .lstyle").forEach((b) => b.addEventListener("click", () => { S.style = b.dataset.s; save(); sync(); restart(); }));
const restart = () => { T0 = 0; t0 = performance.now(); if (!playing) togglePlay(); };

// ================================================================== controls
const segs = { "#modes": "mode", "#anims": "anim", "#bgs": "bg", "#cstyles": "cstyle", "#cposs": "cpos", "#poss": "pos" };
$("#anims").innerHTML = Object.entries(ANIMS).map(([v, n]) => `<button data-v="${v}">${n}</button>`).join("");
$("#cstyles").innerHTML = Object.entries(CSTYLES).map(([v, n]) => `<button data-v="${v}">${n}</button>`).join("");
for (const [sel, k] of Object.entries(segs)) $$(sel + " button").forEach((b) => b.addEventListener("click", () => { if (k === "bg" && b.dataset.v === "video") { if (!BGV && !BGI) { $("#bgIn").click(); return; } S.bg = BGV ? "video" : "image"; save(); sync(); restart(); return; } S[k] = b.dataset.v; save(); sync(); if (k !== "bg") restart(); }));
for (const k of ["name", "title", "line3"]) $("#" + k).addEventListener("input", (e) => { S[k] = e.target.value; save(); sync(); });
const NUM = { margin: (v) => v + "%", scale: (v) => Math.round(v * 100) + "%", tin: (v) => v + "s", hold: (v) => v + "s", tout: (v) => v + "s", csize: (v) => Math.round(v * 100) + "%" };
for (const k of Object.keys(NUM)) $("#" + k).addEventListener("input", (e) => { S[k] = +e.target.value; save(); sync(); });
const colId = (k) => (k === "panel" ? "#panelCol" : "#" + k);
for (const k of ["accent", "ink", "panel"]) $(colId(k)).addEventListener("input", (e) => { S[k] = e.target.value; save(); sync(); });
for (const k of ["font", "weight", "canvas", "fps"]) $("#" + k).addEventListener("change", (e) => { S[k] = k === "fps" ? +e.target.value : e.target.value; save(); sync(); if (k === "canvas") fit(); });
$("#upper").addEventListener("change", (e) => { S.upper = e.target.checked; save(); sync(); });
$("#srt").addEventListener("input", (e) => { S.srt = e.target.value; CUES = parseSubs(S.srt); save(); sync(); });
$("#srtFile").addEventListener("click", () => $("#srtIn").click());
$("#srtIn").addEventListener("change", async (e) => { const f = e.target.files[0]; if (!f) return; S.srt = await f.text(); CUES = parseSubs(S.srt); save(); sync(); restart(); toast(`${CUES.length} captions loaded from ${f.name}`); e.target.value = ""; });
$("#srtDl").addEventListener("click", () => download(new Blob([toSRT(CUES)], { type: "text/plain" }), "captions.srt"));
$("#vttDl").addEventListener("click", () => download(new Blob([toVTT(CUES)], { type: "text/vtt" }), "captions.vtt"));
$("#canvas").innerHTML = Object.entries(SIZES).map(([v, n]) => `<option value="${v}">${n}</option>`).join("");
let myFonts = [];
function fontOptions() { $("#font").innerHTML = `<optgroup label="System">${Object.keys(SYSTEM_FONTS).map((f) => `<option>${f}</option>`).join("")}</optgroup>${myFonts.length ? `<optgroup label="Your fonts">${myFonts.map((f) => `<option>${f}</option>`).join("")}</optgroup>` : ""}`; $("#font").value = S.font; }
$("#fontBtn").addEventListener("click", () => $("#fontIn").click());
$("#fontIn").addEventListener("change", async (e) => { for (const f of e.target.files) { try { const n = await saveFont(f); if (!myFonts.includes(n)) myFonts.push(n); S.font = n; toast(`${n} added`); } catch { toast(`${f.name} isn’t a font this browser can read`); } } e.target.value = ""; fontOptions(); save(); sync(); });
sget("brand").then((b) => { if (!b?.palette?.length) return; $("#useBrand").hidden = false; $("#useBrand").addEventListener("click", () => { const p = b.palette; S.accent = p[0]; S.panel = p.slice().sort((x, y) => lum(x) - lum(y))[0]; S.ink = lum(S.panel) > 0.4 ? "#111114" : "#ffffff"; if (b.name && S.name === DEF.name) S.name = b.name; save(); sync(); toast("Brand Kit colours applied"); }); });
async function setBg(f) {
  if (!f) return;
  if (f.type.startsWith("image/")) { BGI = await createImageBitmap(f); S.bg = "image"; toast("Background image set — it isn’t saved or uploaded"); }
  else if (f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name)) {
    const el = document.createElement("video"); el.muted = true; el.playsInline = true; el.loop = true; el.src = URL.createObjectURL(f);
    await new Promise((r, j) => { el.onloadedmetadata = r; el.onerror = () => j(new Error("This video can’t be played here")); }).catch((e) => toast(e.message));
    if (!el.duration) return; if (BGV) URL.revokeObjectURL(BGV.el.src); BGV = { el, file: f, dur: el.duration }; S.bg = "video"; toast(`Video set (${el.duration.toFixed(1)}s). Captions burn in over its full length.`);
  } else return toast("Drop an image or a video");
  save(); sync(); restart();
}
$("#bgIn").addEventListener("change", (e) => { setBg(e.target.files[0]); e.target.value = ""; });
dropZone($("#bgDrop"), "image/*,video/*", setBg);
function sync() {
  for (const [sel, k] of Object.entries(segs)) $$(sel + " button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S[k] || (k === "bg" && b.dataset.v === "video" && S.bg === "image"))));
  $$("#styles .lstyle").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === S.style)));
  for (const k of ["name", "title", "line3", "srt"]) { const el = $("#" + k); if (document.activeElement !== el) el.value = S[k]; }
  for (const k of Object.keys(NUM)) { const el = $("#" + k); if (document.activeElement !== el) el.value = String(S[k]); $("#" + k + "V").textContent = NUM[k](S[k]); }
  for (const k of ["accent", "ink", "panel", "weight", "canvas"]) $(colId(k)).value = S[k]; $("#fps").value = String(S.fps); $("#font").value = S.font; $("#upper").checked = S.upper;
  const cap = S.mode === "captions"; $("#ltPanel").hidden = cap; $("#capPanel").hidden = !cap; $("#animSec").hidden = cap;
  $("#capInfo").textContent = CUES.length ? `${CUES.length} caption${CUES.length > 1 ? "s" : ""} · ${(CUES[CUES.length - 1].e).toFixed(1)}s${/-->/.test(S.srt) ? "" : " · timed automatically at reading speed"}` : "No captions found — paste SRT, VTT or plain lines.";
  $("#capInfo").className = "help" + (CUES.length ? "" : " bad");
  const clear = transparent(); $("#exWebm").textContent = clear ? "WebM · transparent" : "WebM"; $("#exGif").textContent = clear ? "GIF · transparent" : "GIF";
  $("#exMp4").textContent = clear ? "MP4 · green screen" : "MP4"; $("#bgNote").textContent = clear ? "Exports keep transparency (WebM, PNG, GIF). MP4 can’t, so it uses a green screen to key out." : S.bg === "video" ? "Exports burn the graphics into your video (without its audio — add it back in your editor)." : "Exports include this background.";
  $("#exSize").textContent = S.canvas.replace("x", " × "); $(".stagebar h1 small").textContent = cap ? "13 / Video · captions" : "13 / Video · lower thirds";
  thumbs();
}

// ================================================================== export
function progress(p, m) { $("#exbar").hidden = p == null; if (p != null) $("#exbar i").style.width = (p * 100).toFixed(1) + "%"; if (m != null) $("#exMsg").textContent = m; }
let ctl = null;
async function exportAs(kind) {
  if (busy) return; if (S.mode === "captions" && !CUES.length) return toast("Add some captions first");
  busy = true; ctl = new AbortController(); $$("[data-ex]").forEach((b) => (b.disabled = true)); $("#exCancel").hidden = kind === "png";
  const [W0, H0] = csize(), t1 = performance.now(), D = duration(), base = S.mode === "captions" ? "captions" : `lower-third-${S.style}`;
  let src = null;
  try {
    if (S.bg === "video" && BGV && kind !== "png") { progress(0, "Opening your video…"); src = await X.openVideo(BGV.file); }
    const k = kind === "gif" ? Math.min(1, 960 / Math.max(W0, H0)) : 1, W = X.even(W0 * k), H = X.even(H0 * k), fps = kind === "gif" ? Math.min(25, S.fps) : S.fps, N = Math.max(1, Math.ceil(D * fps));
    const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: kind === "gif" });
    const draw = async (i) => { const t = i / fps; const fr = src ? await src.frameAt(t % src.duration) : null; render(g, W, H, t, { frame: fr, greenIfClear: kind === "mp4" }); };
    let blob, fn;
    if (kind === "png") { const t = S.mode === "captions" ? (CUES[0].s + CUES[0].e) / 2 : S.tin + S.hold / 2; if (S.bg === "video" && BGV) { src = await X.openVideo(BGV.file); } await draw(Math.round(t * fps)); blob = await X.canvasBlob(c, "image/png"); fn = `${base}-${W}x${H}.png`; }
    else {
      progress(0, `Rendering ${N} frames at ${W} × ${H}…`);
      const opts = { canvas: c, fps, frames: N, draw, onProgress: (p) => progress(p), signal: ctl.signal };
      if (kind === "seq") { blob = await X.encodePNGSequence({ ...opts, name: base }); fn = `${base}-png-sequence-${fps}fps.zip`; }
      else if (kind === "gif") { blob = await X.encodeGIF({ ...opts, alpha: transparent() }); fn = `${base}.gif`; }
      else { blob = await X.encodeVideo({ ...opts, format: kind, alpha: kind === "webm" && transparent() }); fn = `${base}${kind === "webm" && transparent() ? "-alpha" : ""}.${kind}`; }
    }
    download(blob, fn); progress(1, `Saved ${fn} · ${X.bytes(blob.size)} · ${((performance.now() - t1) / 1000).toFixed(1)}s`);
  } catch (e) { if (e.name === "AbortError") progress(null, "Cancelled"); else { console.error(e); progress(null, "Export failed: " + (e.message || e)); } }
  finally { src?.dispose(); busy = false; ctl = null; $$("[data-ex]").forEach((b) => (b.disabled = false)); $("#exCancel").hidden = true; capCheck(); }
}
const capCheck = () => X.capabilities().then((c) => { if (!c.mp4) $("#exMp4").disabled = true; if (!c.webm) $("#exWebm").disabled = true; });
capCheck();
$$("[data-ex]").forEach((b) => b.addEventListener("click", () => exportAs(b.dataset.ex)));
$("#exCancel").addEventListener("click", () => ctl?.abort());
$("#tbExport").addEventListener("click", () => exportAs("webm"));
$("#linkCopy").addEventListener("click", () => { const { ...o } = S; if (o.bg === "image" || o.bg === "video") o.bg = "sample"; history.replaceState(null, "", "#l=" + btoa(unescape(encodeURIComponent(JSON.stringify(o))))); copy(location.href, "Link copied — it opens this design"); });

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === " ") { e.preventDefault(); togglePlay(); }
  else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && S.mode === "lower") { e.preventDefault(); const ids = Object.keys(STYLES), i = ids.indexOf(S.style); S.style = ids[(i + (e.key === "ArrowRight" ? 1 : -1) + ids.length) % ids.length]; save(); sync(); restart(); }
  else if (e.key === "p" || e.key === "P") exportAs("png");
});
addEventListener("hashchange", () => { fromHash(); CUES = parseSubs(S.srt); save(); sync(); fit(); });
shortcut("Space", "Play / pause"); shortcut("← →", "Previous / next lower-third template"); shortcut("P", "Save a PNG still");
command({ t: "Export lower third as transparent WebM", i: "▭", k: "lower third name title animated alpha webm", run: () => exportAs("webm") });

fontOptions(); sync(); fit(); requestAnimationFrame(loop);
loadSavedFonts().then((n) => { myFonts = n; fontOptions(); sync(); });
document.fonts?.ready.then(thumbs);
