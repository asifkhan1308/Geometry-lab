// eternldraft motion templates — parametric canvas animations. Every template is a pure function of time,
// so a frame renders the same in the preview, in a WebM/MP4/GIF and in a PNG sequence, and loops are seamless.
//
// draw(ctx, t, W, H, P): t = seconds, P = { text, sub, c1, c2, c3, ink, bg, font, font2, logo, dur, ease, speed }
// logo is a CanvasImageSource (or null). bg null = transparent.

const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
/** progress of t through [a, b], clamped to 0…1 */
export const seg = (t, a, b) => clamp((t - a) / Math.max(1e-6, b - a));
export const E = {
  linear: (x) => x,
  outCubic: (x) => 1 - (1 - x) ** 3,
  inCubic: (x) => x ** 3,
  inOutCubic: (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2),
  outExpo: (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)),
  inExpo: (x) => (x <= 0 ? 0 : 2 ** (10 * x - 10)),
  outBack: (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; },
  outElastic: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  outQuint: (x) => 1 - (1 - x) ** 5,
  inOutSine: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
};
// in → hold → out envelope used by most intro/outro templates. Returns { a: 0…1 in, b: 0…1 out }.
function env(t, dur, inT = 0.18, outT = 0.82) {
  const u = t / dur;
  return { a: clamp(u / inT), b: clamp((u - outT) / (1 - outT)), u };
}
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ------------------------------------------------------------------ drawing helpers
export function font(P, size, weight = 700, body = false) { return `${weight} ${Math.round(size)}px ${quote(body ? P.font2 || P.font : P.font)}, system-ui, -apple-system, "Segoe UI", sans-serif`; }
const quote = (f) => (!f ? "system-ui" : /[\s]/.test(f) && !/^["']/.test(f) && !f.includes(",") ? `"${f}"` : f);
function fit(ctx, text, maxW, size, P, weight = 700, body = false) {
  ctx.font = font(P, size, weight, body);
  const w = ctx.measureText(text).width;
  if (w > maxW) { size *= maxW / w; ctx.font = font(P, size, weight, body); }
  return size;
}
export function rr(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function bg(ctx, W, H, P) { ctx.clearRect(0, 0, W, H); if (P.bg) { ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H); } }
const logoCache = new WeakMap();
/** draws the logo fitted into a box centred on (cx, cy). tint: colour string to recolour (mono), or null. */
export function drawLogo(ctx, logo, cx, cy, box, tint = null) {
  if (!logo) return 0;
  const lw = logo.naturalWidth || logo.width, lh = logo.naturalHeight || logo.height;
  if (!lw || !lh) return 0;
  const k = box / Math.max(lw, lh), w = lw * k, h = lh * k;
  let src = logo;
  if (tint) {
    let m = logoCache.get(logo); if (!m) logoCache.set(logo, (m = {}));
    const key = tint + "|" + Math.round(w);
    if (!m[key]) { const c = new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))), x = c.getContext("2d"); x.drawImage(logo, 0, 0, c.width, c.height); x.globalCompositeOperation = "source-in"; x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height); m[key] = c; }
    src = m[key];
  }
  ctx.drawImage(src, cx - w / 2, cy - h / 2, w, h);
  return h;
}
/** the eternldraft-style placeholder mark used when no logo is loaded */
export function placeholderLogo(color = "#fff") {
  const c = new OffscreenCanvas(400, 400), x = c.getContext("2d");
  x.strokeStyle = color; x.fillStyle = color; x.lineWidth = 26; x.lineJoin = "round";
  x.beginPath(); x.arc(200, 200, 150, 0, TAU); x.stroke();
  x.beginPath(); x.moveTo(200, 80); x.lineTo(304, 260); x.lineTo(96, 260); x.closePath(); x.stroke();
  x.beginPath(); x.arc(200, 210, 34, 0, TAU); x.fill();
  return c;
}
function logoOrMark(P) { return P.logo || (P._mark ||= placeholderLogo(P.ink || "#fff")); }
function shine(ctx, x, y, w, h, p, color = "rgba(255,255,255,.55)") {
  const g = ctx.createLinearGradient(x + (p * 2 - 1) * w, y, x + (p * 2 - 0.6) * w, y + h);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, color); g.addColorStop(1, "rgba(255,255,255,0)");
  return g;
}
// pixel samples of the logo, for particle templates (cached per logo)
const sampleCache = new WeakMap();
function logoPoints(logo, n = 900) {
  if (sampleCache.has(logo)) return sampleCache.get(logo);
  const S = 220, lw = logo.naturalWidth || logo.width, lh = logo.naturalHeight || logo.height, k = S / Math.max(lw, lh);
  const w = Math.max(1, Math.round(lw * k)), h = Math.max(1, Math.round(lh * k)), c = new OffscreenCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(logo, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, pts = [];
  for (let y = 0; y < h; y += 2) for (let i = 0; i < w; i += 2) { const o = (y * w + i) * 4; if (d[o + 3] > 120) pts.push([(i - w / 2) / S, (y - h / 2) / S, d[o], d[o + 1], d[o + 2]]); }
  const r = rng(7); for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  const out = pts.slice(0, n); sampleCache.set(logo, out); return out;
}

// ------------------------------------------------------------------ templates
const T = [];
const def = (o) => T.push(o);

// ============ TEXT
def({ id: "kinetic", name: "Kinetic headline", cat: "Text", dur: 4, desc: "Words rise out of a mask, hold, then lift away.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), words = (P.text || "Make it move").split(/\s+/).filter(Boolean);
    let size = fit(ctx, P.text || "Make it move", W * 0.84, S * 0.16, P, 800);
    ctx.textBaseline = "alphabetic"; ctx.fillStyle = P.ink;
    const sp = ctx.measureText(" ").width, widths = words.map((w) => ctx.measureText(w).width), total = widths.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
    let x = (W - total) / 2; const y = H / 2 + size * 0.34, d = P.dur;
    words.forEach((w, i) => {
      const a = P.ease(seg(t, 0.12 + i * 0.09, 0.12 + i * 0.09 + d * 0.16)), b = E.inCubic(seg(t, d * 0.78 + i * 0.05, d * 0.92 + i * 0.05));
      ctx.save(); ctx.beginPath(); ctx.rect(x - sp, y - size * 1.05, widths[i] + sp * 2, size * 1.35); ctx.clip();
      ctx.fillText(w, x, y + (1 - a) * size * 1.15 - b * size * 1.15); ctx.restore(); x += widths[i] + sp;
    });
    if (P.sub) { size = fit(ctx, P.sub, W * 0.7, S * 0.045, P, 500, true); ctx.fillStyle = P.c1; ctx.globalAlpha = clamp(seg(t, d * 0.3, d * 0.45)) * (1 - seg(t, d * 0.75, d * 0.88)); ctx.textAlign = "center"; ctx.fillText(P.sub, W / 2, y + S * 0.12); ctx.globalAlpha = 1; ctx.textAlign = "start"; }
  } });

def({ id: "typewriter", name: "Typewriter", cat: "Text", dur: 4, desc: "Types the line letter by letter with a blinking caret.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Hello, world.";
    const size = fit(ctx, s + "|", W * 0.86, S * 0.12, P, 600); ctx.fillStyle = P.ink; ctx.textBaseline = "middle";
    const d = P.dur, typeEnd = d * 0.55, eraseStart = d * 0.8;
    let n = Math.floor(s.length * P.ease(seg(t, d * 0.08, typeEnd)));
    if (t > eraseStart) n = Math.floor(s.length * (1 - seg(t, eraseStart, d * 0.97)));
    const shown = s.slice(0, n), full = ctx.measureText(s).width, x = (W - full) / 2;
    ctx.fillText(shown, x, H / 2);
    const cx = x + ctx.measureText(shown).width + size * 0.06;
    if (Math.floor(t * 2.2) % 2 === 0 || (t > d * 0.08 && t < typeEnd)) { ctx.fillStyle = P.c1; ctx.fillRect(cx, H / 2 - size * 0.5, Math.max(2, size * 0.07), size); }
  } });

def({ id: "letters", name: "Letter pop", cat: "Text", dur: 3.5, desc: "Each letter springs in, then drops out.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "POP!", d = P.dur;
    const size = fit(ctx, s, W * 0.8, S * 0.2, P, 900); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const ws = [...s].map((c) => ctx.measureText(c).width), total = ws.reduce((a, b) => a + b, 0); let x = (W - total) / 2;
    const cols = [P.c1, P.c2, P.c3, P.ink];
    [...s].forEach((ch, i) => {
      const a = E.outElastic(seg(t, 0.05 + i * 0.06, 0.05 + i * 0.06 + 0.7)), b = E.inCubic(seg(t, d * 0.8 + i * 0.03, d * 0.95 + i * 0.03));
      ctx.save(); ctx.translate(x + ws[i] / 2, H / 2 + b * H * 0.6); ctx.rotate((1 - a) * 0.6 * (i % 2 ? 1 : -1)); ctx.scale(a, a);
      ctx.fillStyle = cols[i % 3]; ctx.fillText(ch, 0, 0); ctx.restore(); x += ws[i];
    });
    ctx.textAlign = "start";
  } });

def({ id: "gradient", name: "Gradient sweep", cat: "Text", dur: 4, loop: true, desc: "A colour gradient glides through the type forever.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Gradient";
    const size = fit(ctx, s, W * 0.86, S * 0.18, P, 800); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const ph = (t / P.dur) % 1, w = ctx.measureText(s).width, g = ctx.createLinearGradient(W / 2 - w / 2 - ph * w * 2, 0, W / 2 - w / 2 - ph * w * 2 + w * 4, 0);
    [P.c1, P.c2, P.c3, P.c1, P.c2, P.c3, P.c1].forEach((c, i) => g.addColorStop(i / 6, c));
    ctx.fillStyle = g; ctx.fillText(s, W / 2, H / 2);
    if (P.sub) { fit(ctx, P.sub, W * 0.7, S * 0.045, P, 500, true); ctx.fillStyle = P.ink; ctx.globalAlpha = 0.7; ctx.fillText(P.sub, W / 2, H / 2 + size * 0.75); ctx.globalAlpha = 1; }
    ctx.textAlign = "start";
  } });

def({ id: "glitch", name: "Glitch", cat: "Text", dur: 3, loop: true, desc: "RGB split and slice glitches on a steady beat.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "GLITCH";
    const size = fit(ctx, s, W * 0.84, S * 0.2, P, 900); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const f = Math.floor(t * 24), r = rng(f + 3), u = (t / P.dur) % 1, burst = (u > 0.18 && u < 0.3) || (u > 0.62 && u < 0.7);
    const off = burst ? size * 0.06 : size * 0.012 * Math.sin(t * 9);
    ctx.globalCompositeOperation = P.bg ? "source-over" : "source-over";
    ctx.globalAlpha = 0.9; ctx.fillStyle = P.c1; ctx.fillText(s, W / 2 - off, H / 2);
    ctx.fillStyle = P.c2; ctx.fillText(s, W / 2 + off, H / 2 + off * 0.3); ctx.globalAlpha = 1;
    ctx.fillStyle = P.ink; ctx.fillText(s, W / 2, H / 2);
    if (burst) for (let i = 0; i < 6; i++) {
      const y = H / 2 + (r() - 0.5) * size, h = size * (0.04 + r() * 0.12), dx = (r() - 0.5) * size * 0.5;
      ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip(); ctx.clearRect(0, y, W, h); if (P.bg) { ctx.fillStyle = P.bg; ctx.fillRect(0, y, W, h); }
      ctx.fillStyle = i % 2 ? P.c1 : P.ink; ctx.fillText(s, W / 2 + dx, H / 2); ctx.restore();
    }
    ctx.textAlign = "start";
  } });

def({ id: "counter", name: "Counter", cat: "Text", dur: 3.5, desc: "Counts up to a number — stats, milestones, followers.",
  fields: { text: "Number (e.g. 12500+)", sub: "Label" },
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), raw = P.text || "12500+", m = raw.match(/^([^\d-]*)(-?[\d,.]+)(.*)$/);
    const pre = m ? m[1] : "", num = m ? parseFloat(m[2].replace(/,/g, "")) : 100, post = m ? m[3] : "", dec = m && m[2].includes(".") ? m[2].split(".")[1].length : 0;
    const a = P.ease(seg(t, 0.1, P.dur * 0.65)), v = num * a;
    const s = pre + v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + post;
    const full = pre + num.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + post;
    fit(ctx, full, W * 0.84, S * 0.22, P, 800); ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.fillStyle = P.ink;
    ctx.globalAlpha = seg(t, 0, 0.25); ctx.fillText(s, W / 2, H / 2 - S * 0.03); ctx.globalAlpha = 1;
    if (P.sub) { fit(ctx, P.sub, W * 0.7, S * 0.05, P, 500, true); ctx.fillStyle = P.c1; ctx.globalAlpha = seg(t, P.dur * 0.35, P.dur * 0.6); ctx.fillText(P.sub, W / 2, H / 2 + S * 0.12); ctx.globalAlpha = 1; }
    const bw = W * 0.3 * a; ctx.fillStyle = P.c1; rr(ctx, W / 2 - bw / 2, H / 2 + S * 0.2, bw, Math.max(3, S * 0.008), 4); ctx.fill();
    ctx.textAlign = "start";
  } });

def({ id: "highlight", name: "Marker highlight", cat: "Text", dur: 3.5, desc: "A marker swipes behind the last word.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Design that works", words = s.split(" "), last = words.pop(), first = words.join(" ");
    const size = fit(ctx, s, W * 0.86, S * 0.13, P, 800); ctx.textBaseline = "middle";
    const wF = first ? ctx.measureText(first + " ").width : 0, wL = ctx.measureText(last).width, x = (W - wF - wL) / 2;
    const a = P.ease(seg(t, P.dur * 0.25, P.dur * 0.5)), fade = 1 - seg(t, P.dur * 0.85, P.dur);
    ctx.globalAlpha = seg(t, 0, 0.35) * fade;
    ctx.fillStyle = P.c1; ctx.save(); ctx.translate(x + wF - size * 0.08, H / 2); ctx.rotate(-0.02); rr(ctx, 0, -size * 0.42, (wL + size * 0.16) * a, size * 0.84, size * 0.12); ctx.fill(); ctx.restore();
    ctx.fillStyle = P.ink; ctx.fillText(first, x, H / 2); ctx.fillStyle = a > 0.5 ? P.c3 || P.ink : P.ink; ctx.fillText(last, x + wF, H / 2);
    ctx.globalAlpha = 1;
  } });

def({ id: "outline", name: "Outline fill", cat: "Text", dur: 3.5, desc: "Outlined type fills with colour from left to right.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "OUTLINE";
    const size = fit(ctx, s, W * 0.86, S * 0.2, P, 900); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    const w = ctx.measureText(s).width, a = P.ease(seg(t, P.dur * 0.2, P.dur * 0.6)), o = seg(t, 0, P.dur * 0.15) * (1 - seg(t, P.dur * 0.85, P.dur));
    ctx.globalAlpha = o; ctx.lineWidth = Math.max(1.5, size * 0.025); ctx.strokeStyle = P.ink; ctx.strokeText(s, W / 2, H / 2);
    ctx.save(); ctx.beginPath(); ctx.rect(W / 2 - w / 2 - 4, 0, (w + 8) * a, H); ctx.clip(); ctx.fillStyle = P.c1; ctx.fillText(s, W / 2, H / 2); ctx.restore();
    ctx.globalAlpha = 1; ctx.textAlign = "start";
  } });

// ============ SOCIAL & VIDEO
def({ id: "lowerthird", name: "Lower third", cat: "Social & video", dur: 5, desc: "Name and title bar for interviews and talking heads.", alphaFirst: true,
  fields: { text: "Name", sub: "Title" },
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, x0 = W * 0.06, y0 = H * 0.72;
    const a = P.ease(seg(t, 0.1, 0.8)), b = E.inCubic(seg(t, d - 0.7, d - 0.1)), k = a * (1 - b);
    const name = P.text || "Alex Morgan", title = P.sub || "Creative Director";
    const n1 = fit(ctx, name, W * 0.5, S * 0.065, P, 700), w1 = ctx.measureText(name).width, n2 = fit(ctx, title, W * 0.5, S * 0.034, P, 500, true), w2 = ctx.measureText(title).width;
    const bw = Math.max(w1, w2) + S * 0.09;
    ctx.fillStyle = P.c1; ctx.fillRect(x0, y0 - n1 * 0.95, S * 0.012, (n1 + n2) * 1.6 * k);
    ctx.save(); ctx.beginPath(); ctx.rect(x0 + S * 0.02, y0 - n1 * 1.2, bw * k, n1 * 2 + n2 * 2); ctx.clip();
    ctx.fillStyle = P.c3 || "rgba(0,0,0,.55)"; rr(ctx, x0 + S * 0.02, y0 - n1 * 1.05, bw, n1 * 1.35, S * 0.008); ctx.fill();
    ctx.fillStyle = P.ink; ctx.textBaseline = "middle"; ctx.font = font(P, n1, 700); ctx.fillText(name, x0 + S * 0.045, y0 - n1 * 0.38);
    ctx.fillStyle = P.c2; ctx.font = font(P, n2, 500, true); ctx.fillText(title, x0 + S * 0.045, y0 + n1 * 0.62);
    ctx.restore();
  } });

def({ id: "caption", name: "Karaoke caption", cat: "Social & video", dur: 4, desc: "Subtitle pill that highlights each word as it’s spoken.", alphaFirst: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "This is how captions should look", words = s.split(/\s+/).filter(Boolean), d = P.dur;
    const size = fit(ctx, s, W * 0.8, S * 0.06, P, 800); ctx.textBaseline = "middle";
    const sp = ctx.measureText(" ").width, ws = words.map((w) => ctx.measureText(w).width), total = ws.reduce((a, b) => a + b, 0) + sp * (words.length - 1);
    const pad = size * 0.5, x0 = (W - total) / 2, y = H * 0.78, a = P.ease(seg(t, 0, 0.35)) * (1 - seg(t, d - 0.3, d));
    ctx.globalAlpha = a; ctx.fillStyle = P.c3 || "rgba(0,0,0,.6)"; rr(ctx, x0 - pad, y - size * 0.8, total + pad * 2, size * 1.6, size * 0.4); ctx.fill();
    const cur = Math.floor(seg(t, 0.3, d * 0.85) * words.length - 1e-6); let x = x0;
    words.forEach((w, i) => {
      if (i === cur) { ctx.fillStyle = P.c1; rr(ctx, x - size * 0.14, y - size * 0.62, ws[i] + size * 0.28, size * 1.24, size * 0.2); ctx.fill(); }
      ctx.fillStyle = i <= cur ? P.ink : P.ink + "99"; ctx.save(); const k = i === cur ? 1.06 : 1; ctx.translate(x + ws[i] / 2, y); ctx.scale(k, k); ctx.textAlign = "center"; ctx.fillText(w, 0, 0); ctx.restore(); x += ws[i] + sp;
    });
    ctx.globalAlpha = 1;
  } });

def({ id: "quote", name: "Quote card", cat: "Social & video", dur: 5, desc: "Big quote marks and a line that fades in word by word.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Simplicity is the ultimate sophistication.", d = P.dur;
    ctx.fillStyle = P.c1; ctx.globalAlpha = P.ease(seg(t, 0, 0.6)); ctx.font = font(P, S * 0.32, 800); ctx.textBaseline = "alphabetic"; ctx.fillText("“", W * 0.12, H * 0.42); ctx.globalAlpha = 1;
    const maxW = W * 0.72; let size = S * 0.075; ctx.font = font(P, size, 700);
    const lines = wrap(ctx, s, maxW); while (lines.length > 4 && size > 10) { size *= 0.88; ctx.font = font(P, size, 700); lines.splice(0, lines.length, ...wrap(ctx, s, maxW)); }
    let wi = 0; const allW = s.split(/\s+/).length; const y0 = H / 2 - (lines.length * size * 1.25) / 2 + size;
    lines.forEach((ln, li) => { let x = W * 0.16; ln.split(" ").forEach((w) => { const a = P.ease(seg(t, 0.4 + (wi / allW) * d * 0.4, 0.4 + (wi / allW) * d * 0.4 + 0.5)) * (1 - seg(t, d - 0.5, d)); ctx.globalAlpha = a; ctx.fillStyle = P.ink; ctx.fillText(w, x, y0 + li * size * 1.25 + (1 - a) * size * 0.3); x += ctx.measureText(w + " ").width; wi++; }); });
    if (P.sub) { ctx.globalAlpha = seg(t, d * 0.55, d * 0.7) * (1 - seg(t, d - 0.5, d)); ctx.fillStyle = P.c2; ctx.font = font(P, S * 0.038, 500, true); ctx.fillText("— " + P.sub, W * 0.16, y0 + lines.length * size * 1.25 + S * 0.05); }
    ctx.globalAlpha = 1;
  } });
function wrap(ctx, s, maxW) { const out = []; let ln = ""; for (const w of s.split(/\s+/)) { const tryL = ln ? ln + " " + w : w; if (ctx.measureText(tryL).width > maxW && ln) { out.push(ln); ln = w; } else ln = tryL; } if (ln) out.push(ln); return out; }

def({ id: "cta", name: "Button shine", cat: "Social & video", dur: 3, loop: true, desc: "A call-to-action button with a light sweep and a tap.", alphaFirst: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Get started →", u = (t / P.dur) % 1;
    const size = fit(ctx, s, W * 0.5, S * 0.07, P, 700), w = ctx.measureText(s).width + size * 1.6, h = size * 2, x = W / 2 - w / 2, y = H / 2 - h / 2;
    const press = u > 0.62 && u < 0.72 ? 0.94 : 1, k = press * (1 + 0.02 * Math.sin(u * TAU));
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2);
    ctx.fillStyle = P.c1; rr(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip(); ctx.fillStyle = shine(ctx, x, y, w, h, (u * 1.6) % 1.6 - 0.3); ctx.fillRect(x, y, w, h); ctx.restore();
    ctx.fillStyle = P.ink; ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.fillText(s, W / 2, H / 2); ctx.restore(); ctx.textAlign = "start";
    // tap ripple
    const rp = seg(u, 0.64, 0.95); if (rp > 0 && rp < 1) { ctx.strokeStyle = P.c1; ctx.globalAlpha = 1 - rp; ctx.lineWidth = S * 0.006; ctx.beginPath(); ctx.arc(W / 2 + w * 0.25, H / 2 + h * 0.2, S * 0.02 + rp * S * 0.12, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
  } });

def({ id: "toast", name: "Notification", cat: "Social & video", dur: 4, desc: "An app notification slides in, holds, slides out.", alphaFirst: true,
  fields: { text: "Title", sub: "Message" },
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, a = P.ease(seg(t, 0.1, 0.7)), b = E.inCubic(seg(t, d - 0.7, d - 0.1));
    const w = Math.min(W * 0.86, S * 1.1), h = S * 0.19, x = (W - w) / 2, y = H * 0.12 - (1 - a) * (h + H * 0.2) - b * (h + H * 0.2);
    ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = S * 0.04; ctx.shadowOffsetY = S * 0.01;
    ctx.fillStyle = P.c3 || "#ffffff"; rr(ctx, x, y, w, h, h * 0.28); ctx.fill(); ctx.shadowColor = "transparent";
    const ic = h * 0.56; ctx.fillStyle = P.c1; rr(ctx, x + h * 0.22, y + (h - ic) / 2, ic, ic, ic * 0.24); ctx.fill();
    drawLogo(ctx, logoOrMark(P), x + h * 0.22 + ic / 2, y + h / 2, ic * 0.62, "#ffffff");
    ctx.textBaseline = "middle"; ctx.fillStyle = P.ink; ctx.font = font(P, h * 0.2, 700); ctx.fillText(P.text || "New message", x + h * 0.22 + ic + h * 0.2, y + h * 0.36);
    ctx.globalAlpha = 0.7; ctx.font = font(P, h * 0.17, 500, true); ctx.fillText(P.sub || "Your export is ready to download", x + h * 0.22 + ic + h * 0.2, y + h * 0.66); ctx.globalAlpha = 1;
  } });

// ============ UI LOOPS & LOADERS
def({ id: "spinner", name: "Gradient spinner", cat: "Loaders & UI", dur: 1.2, loop: true, size: [512, 512], alphaFirst: true, desc: "A smooth ring loader.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), u = (t / P.dur) % 1, r = S * 0.3, lw = S * 0.075;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(u * TAU);
    const g = ctx.createConicGradient(0, 0, 0); g.addColorStop(0, P.c1 + "00"); g.addColorStop(0.75, P.c1); g.addColorStop(1, P.c2);
    ctx.strokeStyle = g; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(0, 0, r, 0.15, TAU * 0.96); ctx.stroke(); ctx.restore();
  } });

def({ id: "dots", name: "Bouncing dots", cat: "Loaders & UI", dur: 1.2, loop: true, size: [512, 256], alphaFirst: true, desc: "Three dots — the classic typing indicator.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), u = (t / P.dur) % 1, r = S * 0.1, cols = [P.c1, P.c2, P.c3];
    for (let i = 0; i < 3; i++) { const p = Math.max(0, Math.sin((u - i * 0.15) * TAU)); ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * r * 3, H / 2 - p * r * 1.6, r * (1 + p * 0.15), 0, TAU); ctx.fill(); }
  } });

def({ id: "progress", name: "Progress bar", cat: "Loaders & UI", dur: 3, loop: true, size: [1024, 256], alphaFirst: true, desc: "Fills to 100 %, with a percentage.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), u = (t / P.dur) % 1, a = P.ease(seg(u, 0.05, 0.8)), fade = 1 - seg(u, 0.9, 1);
    const w = W * 0.7, h = S * 0.12, x = (W - w) / 2, y = H / 2 - h / 2 + S * 0.1;
    ctx.globalAlpha = fade; ctx.fillStyle = P.ink + "22"; rr(ctx, x, y, w, h, h / 2); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, P.c1); g.addColorStop(1, P.c2); ctx.fillStyle = g; rr(ctx, x, y, Math.max(h, w * a), h, h / 2); ctx.fill();
    ctx.fillStyle = P.ink; ctx.font = font(P, S * 0.16, 700); ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillText(Math.round(a * 100) + "%", W / 2, y - S * 0.08); ctx.textAlign = "start"; ctx.globalAlpha = 1;
  } });

def({ id: "live", name: "Live pulse", cat: "Loaders & UI", dur: 1.6, loop: true, size: [512, 256], alphaFirst: true, desc: "A recording / live badge with ripples.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), u = (t / P.dur) % 1, s = P.text || "LIVE";
    const size = S * 0.2; ctx.font = font(P, size, 800); const tw = ctx.measureText(s).width, r = size * 0.32, x0 = W / 2 - (tw + r * 3) / 2 + r;
    for (let k = 0; k < 2; k++) { const p = (u + k * 0.5) % 1; ctx.fillStyle = P.c1; ctx.globalAlpha = (1 - p) * 0.5; ctx.beginPath(); ctx.arc(x0, H / 2, r * (1 + p * 2.2), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.fillStyle = P.c1; ctx.beginPath(); ctx.arc(x0, H / 2, r, 0, TAU); ctx.fill();
    ctx.fillStyle = P.ink; ctx.textBaseline = "middle"; ctx.fillText(s, x0 + r * 2, H / 2 + size * 0.04);
  } });

def({ id: "check", name: "Success check", cat: "Loaders & UI", dur: 2, size: [512, 512], alphaFirst: true, desc: "Circle draws, tick draws, little burst.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), r = S * 0.3, lw = S * 0.05, d = P.dur;
    const a = P.ease(seg(t, 0, d * 0.4)), b = E.outCubic(seg(t, d * 0.3, d * 0.6)), c = seg(t, d * 0.55, d * 0.9), out = 1 - seg(t, d * 0.92, d);
    ctx.globalAlpha = out; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = lw;
    ctx.strokeStyle = P.c1; ctx.beginPath(); ctx.arc(W / 2, H / 2, r, -Math.PI / 2, -Math.PI / 2 + a * TAU); ctx.stroke();
    if (b > 0) { ctx.fillStyle = P.c1; ctx.globalAlpha = out * b; ctx.beginPath(); ctx.arc(W / 2, H / 2, r, 0, TAU); ctx.fill(); ctx.globalAlpha = out; }
    const p1 = [W / 2 - r * 0.42, H / 2 + r * 0.02], p2 = [W / 2 - r * 0.1, H / 2 + r * 0.32], p3 = [W / 2 + r * 0.45, H / 2 - r * 0.3], k = E.outCubic(seg(t, d * 0.42, d * 0.7));
    ctx.strokeStyle = P.ink; ctx.beginPath(); ctx.moveTo(...p1);
    if (k < 0.4) ctx.lineTo(lerp(p1[0], p2[0], k / 0.4), lerp(p1[1], p2[1], k / 0.4)); else { ctx.lineTo(...p2); ctx.lineTo(lerp(p2[0], p3[0], (k - 0.4) / 0.6), lerp(p2[1], p3[1], (k - 0.4) / 0.6)); }
    if (k > 0) ctx.stroke();
    for (let i = 0; i < 10; i++) { const ang = (i / 10) * TAU, rr2 = r * (1.15 + c * 0.45); ctx.fillStyle = i % 2 ? P.c2 : P.c3; ctx.globalAlpha = out * (c > 0 ? 1 - c : 0); ctx.beginPath(); ctx.arc(W / 2 + Math.cos(ang) * rr2, H / 2 + Math.sin(ang) * rr2, S * 0.018 * (1 - c), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
  } });

def({ id: "heart", name: "Like burst", cat: "Loaders & UI", dur: 1.6, size: [512, 512], alphaFirst: true, desc: "Heart pops with a ring and confetti.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, a = E.outElastic(seg(t, d * 0.15, d * 0.75)), ring = seg(t, 0, d * 0.35), c = E.outCubic(seg(t, d * 0.2, d * 0.75));
    if (ring < 1) { ctx.strokeStyle = P.c2; ctx.lineWidth = S * 0.08 * (1 - ring); ctx.beginPath(); ctx.arc(W / 2, H / 2, S * 0.3 * ring, 0, TAU); ctx.stroke(); }
    for (let i = 0; i < 14; i++) { const ang = (i / 14) * TAU + 0.2, r = S * (0.22 + c * 0.2); ctx.fillStyle = [P.c1, P.c2, P.c3][i % 3]; ctx.globalAlpha = c < 1 ? 1 - c : 0; ctx.beginPath(); ctx.arc(W / 2 + Math.cos(ang) * r, H / 2 + Math.sin(ang) * r, S * 0.022, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.save(); ctx.translate(W / 2, H / 2 + S * 0.02); ctx.scale(a * S * 0.0042, a * S * 0.0042); ctx.fillStyle = P.c1;
    ctx.beginPath(); ctx.moveTo(0, 30); ctx.bezierCurveTo(-60, -10, -40, -60, 0, -32); ctx.bezierCurveTo(40, -60, 60, -10, 0, 30); ctx.fill(); ctx.restore();
  } });

def({ id: "scroll", name: "Scroll hint", cat: "Loaders & UI", dur: 1.8, loop: true, size: [256, 512], alphaFirst: true, desc: "Mouse with a scroll wheel and chevrons.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), u = (t / P.dur) % 1, mw = S * 0.36, mh = mw * 1.55, x = W / 2 - mw / 2, y = H * 0.18;
    ctx.strokeStyle = P.ink; ctx.lineWidth = S * 0.035; rr(ctx, x, y, mw, mh, mw / 2); ctx.stroke();
    ctx.fillStyle = P.c1; ctx.globalAlpha = 1 - seg(u, 0.5, 0.9); rr(ctx, W / 2 - S * 0.02, y + mh * 0.18 + E.outCubic(seg(u, 0, 0.7)) * mh * 0.22, S * 0.04, mh * 0.16, S * 0.02); ctx.fill(); ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) { const p = (u + i / 3) % 1; ctx.globalAlpha = Math.sin(p * Math.PI); ctx.strokeStyle = P.c1; ctx.lineWidth = S * 0.03; ctx.lineCap = "round"; const cy = y + mh + S * 0.15 + i * S * 0.12; ctx.beginPath(); ctx.moveTo(W / 2 - S * 0.09, cy); ctx.lineTo(W / 2, cy + S * 0.07); ctx.lineTo(W / 2 + S * 0.09, cy); ctx.stroke(); }
    ctx.globalAlpha = 1;
  } });

// ============ BACKGROUNDS (seamless loops)
def({ id: "mesh", name: "Gradient mesh", cat: "Backgrounds", dur: 8, loop: true, opaque: true, desc: "Soft colour blobs drifting — hero backgrounds.",
  draw(ctx, t, W, H, P) {
    const u = ((t / P.dur) % 1) * TAU, S = Math.max(W, H);
    ctx.fillStyle = P.bg || P.c3; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.filter = `blur(${Math.round(S * 0.08)}px)`;
    [[P.c1, 0.3, 0.3, 0], [P.c2, 0.7, 0.4, 2], [P.c3, 0.45, 0.75, 4], [P.c1, 0.8, 0.8, 1]].forEach(([c, x, y, k]) => {
      ctx.fillStyle = c; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(W * (x + 0.16 * Math.cos(u + k)), H * (y + 0.16 * Math.sin(u * (k % 2 ? 1 : -1) + k)), S * 0.32, 0, TAU); ctx.fill();
    });
    ctx.restore(); ctx.globalAlpha = 1;
    if (P.text) { const s = Math.min(W, H); fit(ctx, P.text, W * 0.8, s * 0.12, P, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H / 2); ctx.textAlign = "start"; }
  } });

def({ id: "waves", name: "Layered waves", cat: "Backgrounds", dur: 6, loop: true, opaque: true, desc: "Smooth sine waves rolling forever.",
  draw(ctx, t, W, H, P) {
    const u = ((t / P.dur) % 1) * TAU; ctx.fillStyle = P.bg || "#0b1020"; ctx.fillRect(0, 0, W, H);
    [P.c3, P.c2, P.c1].forEach((c, i) => {
      ctx.fillStyle = c; ctx.globalAlpha = 0.55 + i * 0.15; ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += W / 60) ctx.lineTo(x, H * (0.55 + i * 0.1) + Math.sin((x / W) * TAU * (1 + i * 0.5) + u * (i % 2 ? -1 : 1) + i) * H * 0.06);
      ctx.lineTo(W, H); ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (P.text) { const s = Math.min(W, H); fit(ctx, P.text, W * 0.8, s * 0.12, P, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H * 0.35); ctx.textAlign = "start"; }
  } });

def({ id: "particles", name: "Floating particles", cat: "Backgrounds", dur: 8, loop: true, opaque: true, desc: "Bokeh dots drifting upward.",
  draw(ctx, t, W, H, P) {
    const u = (t / P.dur) % 1, S = Math.min(W, H); ctx.fillStyle = P.bg || "#07080d"; ctx.fillRect(0, 0, W, H);
    const r = rng(11), cols = [P.c1, P.c2, P.c3];
    for (let i = 0; i < 70; i++) { const x = r(), y0 = r(), sp = 1 + Math.floor(r() * 2), sz = (0.004 + r() * 0.02) * S, ph = r() * TAU; const y = (((y0 - u * sp) % 1) + 1) % 1; ctx.fillStyle = cols[i % 3]; ctx.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(u * TAU * sp + ph)); ctx.beginPath(); ctx.arc(W * x + Math.sin(u * TAU + ph) * S * 0.02, H * (y * 1.1 - 0.05), sz, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (P.text) { fit(ctx, P.text, W * 0.8, S * 0.12, P, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H / 2); ctx.textAlign = "start"; }
  } });

def({ id: "aurora", name: "Aurora", cat: "Backgrounds", dur: 10, loop: true, opaque: true, desc: "Ribbons of light swaying slowly.",
  draw(ctx, t, W, H, P) {
    const u = ((t / P.dur) % 1) * TAU, S = Math.max(W, H); ctx.fillStyle = P.bg || "#04060c"; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.filter = `blur(${Math.round(S * 0.03)}px)`; ctx.globalCompositeOperation = "lighter";
    [P.c1, P.c2, P.c3].forEach((c, i) => {
      ctx.strokeStyle = c; ctx.globalAlpha = 0.5; ctx.lineWidth = S * (0.06 + i * 0.02); ctx.beginPath();
      for (let x = -0.1; x <= 1.1; x += 0.02) { const y = 0.45 + 0.12 * Math.sin(x * 5 + u + i * 1.7) + 0.06 * Math.sin(x * 11 - u * 2 + i); x === -0.1 ? ctx.moveTo(W * x, H * y) : ctx.lineTo(W * x, H * y); }
      ctx.stroke();
    });
    ctx.restore(); ctx.globalAlpha = 1;
    if (P.text) { const s = Math.min(W, H); fit(ctx, P.text, W * 0.8, s * 0.12, P, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H / 2); ctx.textAlign = "start"; }
  } });

def({ id: "grid", name: "Retro grid", cat: "Backgrounds", dur: 4, loop: true, opaque: true, desc: "Perspective grid scrolling toward a horizon.",
  draw(ctx, t, W, H, P) {
    const u = (t / P.dur) % 1, hz = H * 0.5; const g = ctx.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, P.bg || "#0a0614"); g.addColorStop(1, P.c2); ctx.fillStyle = g; ctx.fillRect(0, 0, W, hz);
    ctx.fillStyle = P.bg || "#0a0614"; ctx.fillRect(0, hz, W, H - hz);
    ctx.fillStyle = P.c3; ctx.beginPath(); ctx.arc(W / 2, hz, Math.min(W, H) * 0.22, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = P.c1; ctx.lineWidth = Math.max(1, Math.min(W, H) * 0.004);
    for (let i = -12; i <= 12; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * W * 0.02, hz); ctx.lineTo(W / 2 + i * W * 0.22, H); ctx.stroke(); }
    for (let k = 0; k < 12; k++) { const z = (k + u) / 12, y = hz + (H - hz) * z * z; ctx.globalAlpha = z; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.globalAlpha = 1;
    if (P.text) { const s = Math.min(W, H); fit(ctx, P.text, W * 0.8, s * 0.12, P, 900); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H * 0.3); ctx.textAlign = "start"; }
  } });

// ============ LOGO
def({ id: "logoReveal", name: "Logo reveal", cat: "Logo", dur: 4, desc: "Logo scales in from a blur, a light sweep passes, the name appears.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P);
    const a = P.ease(seg(t, 0.1, d * 0.45)), out = 1 - E.inCubic(seg(t, d * 0.86, d)), box = S * (P.text ? 0.38 : 0.5), cy = H / 2 - (P.text ? S * 0.07 : 0);
    ctx.save(); ctx.globalAlpha = a * out; ctx.filter = a < 1 ? `blur(${((1 - a) * S * 0.03).toFixed(1)}px)` : "none";
    ctx.translate(W / 2, cy); ctx.scale(0.7 + 0.3 * a, 0.7 + 0.3 * a); ctx.translate(-W / 2, -cy);
    const lh = drawLogo(ctx, L, W / 2, cy, box, P.tintLogo ? P.ink : null); ctx.restore();
    const sp = seg(t, d * 0.4, d * 0.75);
    if (sp > 0 && sp < 1) { const c = new OffscreenCanvas(W, H), x = c.getContext("2d"); drawLogo(x, L, W / 2, cy, box, "#fff"); x.globalCompositeOperation = "source-in"; x.fillStyle = shine(x, W / 2 - box / 2, cy - box / 2, box, box, sp, "rgba(255,255,255,.9)"); x.fillRect(0, 0, W, H); ctx.globalAlpha = out * 0.8; ctx.drawImage(c, 0, 0); ctx.globalAlpha = 1; }
    if (P.text) { const s2 = fit(ctx, P.text, W * 0.8, S * 0.075, P, 700), k = P.ease(seg(t, d * 0.38, d * 0.62)); ctx.fillStyle = P.ink; ctx.globalAlpha = k * out; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, cy + lh / 2 + S * 0.08 + (1 - k) * s2 * 0.4); if (P.sub) { fit(ctx, P.sub, W * 0.7, S * 0.035, P, 500, true); ctx.fillStyle = P.c1; ctx.globalAlpha = seg(t, d * 0.5, d * 0.7) * out; ctx.fillText(P.sub, W / 2, cy + lh / 2 + S * 0.16); } ctx.globalAlpha = 1; ctx.textAlign = "start"; }
  } });

def({ id: "logoWipe", name: "Circle wipe", cat: "Logo", dur: 3.5, desc: "A colour circle grows, the logo cuts through, then it collapses.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), R = Math.hypot(W, H) / 2;
    const a = E.outExpo(seg(t, 0, d * 0.35)), b = E.inExpo(seg(t, d * 0.75, d)), r1 = R * a * (1 - b);
    ctx.fillStyle = P.c1; ctx.beginPath(); ctx.arc(W / 2, H / 2, r1, 0, TAU); ctx.fill();
    const r2 = R * E.outExpo(seg(t, d * 0.12, d * 0.45)) * (1 - E.inExpo(seg(t, d * 0.7, d * 0.95)));
    ctx.fillStyle = P.c2; ctx.beginPath(); ctx.arc(W / 2, H / 2, r2 * 0.9, 0, TAU); ctx.fill();
    const k = P.ease(seg(t, d * 0.3, d * 0.55)) * (1 - seg(t, d * 0.68, d * 0.78));
    ctx.save(); ctx.globalAlpha = k; ctx.translate(W / 2, H / 2); ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k); ctx.translate(-W / 2, -H / 2);
    drawLogo(ctx, L, W / 2, H / 2 - (P.text ? S * 0.05 : 0), S * 0.4, P.tintLogo ? P.ink : null);
    if (P.text) { fit(ctx, P.text, W * 0.7, S * 0.06, P, 700); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H / 2 + S * 0.24); ctx.textAlign = "start"; }
    ctx.restore();
  } });

def({ id: "logoSlices", name: "Slice assemble", cat: "Logo", dur: 3.5, desc: "The logo arrives in horizontal slices that lock together.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.5, n = 9;
    const c = new OffscreenCanvas(W, H), x = c.getContext("2d"); drawLogo(x, L, W / 2, H / 2, box, P.tintLogo ? P.ink : null);
    const top = H / 2 - box / 2, sh = box / n, out = 1 - seg(t, d * 0.85, d);
    for (let i = 0; i < n; i++) { const a = P.ease(seg(t, 0.05 + i * 0.05, 0.05 + i * 0.05 + d * 0.35)), dx = (1 - a) * W * 0.6 * (i % 2 ? 1 : -1); ctx.globalAlpha = a * out; ctx.drawImage(c, 0, top + i * sh, W, sh + 1, dx, top + i * sh, W, sh + 1); }
    ctx.globalAlpha = 1;
    if (P.text) { const k = seg(t, d * 0.5, d * 0.7) * out; fit(ctx, P.text, W * 0.7, S * 0.06, P, 700); ctx.globalAlpha = k; ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H / 2 + box / 2 + S * 0.08); ctx.globalAlpha = 1; ctx.textAlign = "start"; }
  } });

def({ id: "logoParticles", name: "Particle assemble", cat: "Logo", dur: 4.5, desc: "Hundreds of particles fly in and form the logo.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), pts = logoPoints(L, 1100), box = S * 0.55, r = rng(5);
    const a = seg(t, 0.1, d * 0.55), out = seg(t, d * 0.82, d), solid = seg(t, d * 0.5, d * 0.62) * (1 - out);
    for (let i = 0; i < pts.length; i++) {
      const [px, py, cr, cg, cb] = pts[i], ang = r() * TAU, dist = (0.6 + r()) * S, delay = r() * 0.35, k = P.ease(clamp((a - delay) / (1 - delay)));
      const sx = W / 2 + Math.cos(ang) * dist, sy = H / 2 + Math.sin(ang) * dist, tx = W / 2 + px * box, ty = H / 2 + py * box;
      const ox = W / 2 + Math.cos(ang + 1) * dist * 1.2, oy = H / 2 + Math.sin(ang + 1) * dist * 1.2, ko = E.inCubic(out);
      const x = lerp(lerp(sx, tx, k), ox, ko), y = lerp(lerp(sy, ty, k), oy, ko);
      ctx.fillStyle = P.tintLogo ? P.ink : `rgb(${cr},${cg},${cb})`; ctx.globalAlpha = (1 - ko) * (0.4 + 0.6 * k) * (1 - solid * 0.9);
      ctx.fillRect(x, y, S * 0.006, S * 0.006);
    }
    ctx.globalAlpha = solid; drawLogo(ctx, L, W / 2, H / 2, box, P.tintLogo ? P.ink : null); ctx.globalAlpha = 1;
  } });

def({ id: "logoGlitch", name: "Logo glitch", cat: "Logo", dur: 3, desc: "Logo stutters on with RGB split, then settles.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.5, f = Math.floor(t * 20), r = rng(f + 9);
    const on = t > d * 0.1 && (t > d * 0.45 || r() > 0.45), out = t > d * 0.88 && r() > 0.3;
    if (!on || out) return;
    const settle = seg(t, d * 0.45, d * 0.6), off = (1 - settle) * S * 0.03 * (r() - 0.5) * 2;
    ctx.globalAlpha = 0.85 * (1 - settle); drawLogo(ctx, L, W / 2 - off, H / 2, box, P.c1); drawLogo(ctx, L, W / 2 + off, H / 2, box, P.c2); ctx.globalAlpha = 1;
    drawLogo(ctx, L, W / 2, H / 2, box, P.tintLogo ? P.ink : null);
  } });

def({ id: "logoStamp", name: "Stamp & shake", cat: "Logo", dur: 2.5, desc: "Logo slams down with a squash, a shake and dust.", logo: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.5;
    const fall = seg(t, 0, d * 0.22), land = seg(t, d * 0.22, d * 0.5), out = seg(t, d * 0.86, d);
    const sc = fall < 1 ? 2.4 - 1.4 * E.inCubic(fall) : 1 + 0.12 * Math.sin(land * Math.PI * 3) * (1 - land), sh = fall >= 1 ? Math.sin(land * 40) * S * 0.01 * (1 - land) : 0;
    ctx.save(); ctx.globalAlpha = (fall < 1 ? E.inCubic(fall) : 1) * (1 - out); ctx.translate(W / 2 + sh, H / 2); ctx.scale(sc * (fall >= 1 ? 1 + 0.05 * (1 - land) : 1), sc * (fall >= 1 ? 1 - 0.05 * (1 - land) : 1)); ctx.translate(-W / 2, -H / 2);
    drawLogo(ctx, L, W / 2, H / 2, box, P.tintLogo ? P.ink : null); ctx.restore();
    if (fall >= 1 && land < 1) { const r = rng(3); for (let i = 0; i < 16; i++) { const ang = Math.PI + r() * Math.PI, dist = box * (0.4 + land * 0.6); ctx.fillStyle = P.c1; ctx.globalAlpha = (1 - land) * 0.7; ctx.beginPath(); ctx.arc(W / 2 + Math.cos(ang) * dist, H / 2 + box * 0.45 + Math.sin(ang) * dist * 0.25, S * 0.012 * (1 - land), 0, TAU); ctx.fill(); } ctx.globalAlpha = 1; }
  } });

def({ id: "logo3d", name: "3D logo reveal", cat: "Logo", dur: 4.5, desc: "Your logo extruded in 3D, spinning in under a moving light.", logo: true, needs3d: true,
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, hasText = !!P.text;
    if (!P.three) { ctx.fillStyle = P.ink; ctx.globalAlpha = 0.6; ctx.font = font(P, S * 0.04, 600); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("Preparing 3D…", W / 2, H / 2); ctx.globalAlpha = 1; ctx.textAlign = "start"; return; }
    const c = P.three.render(t, d, W, H, P.style3d || "spin");
    ctx.drawImage(c, 0, hasText ? -H * 0.06 : 0);
    if (hasText) { const k = P.ease(seg(t, d * 0.42, d * 0.62)) * (1 - seg(t, d * 0.86, d)); fit(ctx, P.text, W * 0.8, S * 0.07, P, 700); ctx.globalAlpha = k; ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H * 0.8 + (1 - k) * S * 0.03); if (P.sub) { fit(ctx, P.sub, W * 0.7, S * 0.032, P, 500, true); ctx.fillStyle = P.c1; ctx.fillText(P.sub, W / 2, H * 0.87); } ctx.globalAlpha = 1; ctx.textAlign = "start"; }
  } });

// ============ MORE TEXT
// lays out the characters of s centred on cx with the current font; returns [{ch, x (centre), w}], total width
function charLayout(ctx, s, cx, extra = 0) {
  const chars = [...s], ws = chars.map((c) => ctx.measureText(c).width), total = ws.reduce((a, b) => a + b, 0) + extra * (chars.length - 1);
  let x = cx - total / 2; return { total, items: chars.map((ch, i) => { const o = { ch, x: x + ws[i] / 2, w: ws[i] }; x += ws[i] + extra; return o; }) };
}
function subLine(ctx, P, t, W, y, S, a0, a1, out0, out1) {
  if (!P.sub) return; fit(ctx, P.sub, W * 0.7, S * 0.045, P, 500, true);
  ctx.globalAlpha = P.ease(seg(t, a0, a1)) * (1 - seg(t, out0, out1)); ctx.fillStyle = P.c1; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.sub, W / 2, y); ctx.globalAlpha = 1;
}
const outBounce = (x) => { const n = 7.5625, d = 2.75; if (x < 1 / d) return n * x * x; if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75; if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375; return n * (x -= 2.625 / d) * x + 0.984375; };

def({ id: "blurIn", name: "Blur focus", cat: "Text", dur: 3.5, desc: "Letters pull into focus one by one, then soften away.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Into focus", d = P.dur, size = fit(ctx, s, W * 0.84, S * 0.15, P, 700);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; const L = charLayout(ctx, s, W / 2);
    L.items.forEach((c, i) => {
      const a = P.ease(seg(t, 0.05 + i * 0.045, 0.05 + i * 0.045 + d * 0.3)), b = seg(t, d * 0.8 + i * 0.01, d * 0.96), k = a * (1 - b);
      if (k <= 0) return; ctx.filter = k < 0.999 ? `blur(${((1 - k) * size * 0.22).toFixed(1)}px)` : "none";
      ctx.globalAlpha = k; ctx.fillStyle = P.ink; ctx.fillText(c.ch, c.x, H / 2 + (1 - a) * size * 0.12);
    });
    ctx.filter = "none"; ctx.globalAlpha = 1; subLine(ctx, P, t, W, H / 2 + size * 0.85, S, d * 0.35, d * 0.55, d * 0.8, d * 0.92);
  } });

def({ id: "scramble", name: "Decode", cat: "Text", dur: 3.5, desc: "Random glyphs cycle and lock into your words — tech and data vibes.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "DECODING", d = P.dur, G = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*<>/";
    const size = fit(ctx, s, W * 0.84, S * 0.14, P, 700); ctx.textAlign = "center"; ctx.textBaseline = "middle"; const L = charLayout(ctx, s, W / 2), n = L.items.length;
    L.items.forEach((c, i) => {
      if (c.ch === " ") return; const start = d * 0.04 + (i / n) * d * 0.15, lock = d * 0.18 + (i / n) * d * 0.4, unlock = d * 0.78 + ((n - i) / n) * d * 0.1, gone = unlock + d * 0.06;
      if (t < start || t > gone) return; const r = rng(Math.floor(t * 26) * 131 + i * 7 + 1); r();
      const locked = t >= lock && t < unlock; ctx.fillStyle = locked ? P.ink : P.c1; ctx.globalAlpha = locked ? 1 : 0.85;
      ctx.fillText(locked ? c.ch : G[Math.floor(r() * G.length)], c.x, H / 2);
    });
    ctx.globalAlpha = 1; subLine(ctx, P, t, W, H / 2 + size * 0.85, S, d * 0.5, d * 0.62, d * 0.78, d * 0.88);
  } });

def({ id: "wave", name: "Wave", cat: "Text", dur: 2.4, loop: true, desc: "Letters ride a smooth wave — loops forever.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Good vibes", size = fit(ctx, s, W * 0.82, S * 0.15, P, 800);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; const L = charLayout(ctx, s, W / 2);
    L.items.forEach((c, i) => { const ph = TAU * (t / P.dur) - i * 0.45, y = Math.sin(ph); ctx.fillStyle = y < -0.55 ? P.c1 : P.ink; ctx.save(); ctx.translate(c.x, H / 2 - y * size * 0.18); ctx.rotate(Math.cos(ph) * 0.08); ctx.fillText(c.ch, 0, 0); ctx.restore(); });
  } });

def({ id: "barWipe", name: "Bar wipe", cat: "Text", dur: 4, desc: "A colour bar sweeps across and leaves the text behind it.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Bold reveal", d = P.dur, size = fit(ctx, s, W * 0.8, S * 0.14, P, 800);
    const tw = ctx.measureText(s).width, x0 = (W - tw) / 2, pad = size * 0.12, y = H / 2;
    const io = E.inOutCubic; let l, r, on;
    if (t < d * 0.75) { l = io(seg(t, d * 0.3, d * 0.55)); r = io(seg(t, d * 0.05, d * 0.3)); on = t >= d * 0.3; }
    else { l = io(seg(t, d * 0.88, d * 0.98)); r = io(seg(t, d * 0.75, d * 0.88)); on = t < d * 0.88; }
    if (on) { ctx.fillStyle = P.ink; ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillText(s, x0, y); }
    ctx.fillStyle = P.c1; if (r > l) ctx.fillRect(x0 - pad + (tw + pad * 2) * l, y - size * 0.62, (tw + pad * 2) * (r - l), size * 1.24);
    subLine(ctx, P, t, W, y + size * 0.95, S, d * 0.5, d * 0.62, d * 0.75, d * 0.85);
  } });

def({ id: "splitLine", name: "Split headline", cat: "Text", dur: 3.5, desc: "The top and bottom halves slide in from opposite sides and lock.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "SPLIT SECOND", d = P.dur, size = fit(ctx, s, W * 0.84, S * 0.16, P, 900);
    const a = P.ease(seg(t, 0.05, d * 0.4)), b = E.inCubic(seg(t, d * 0.8, d * 0.96)), y = H / 2, top = y - size * 0.6, mid = y;
    ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    [[top, mid - top, -1], [mid, size * 0.62, 1]].forEach(([y0, h, dir]) => { ctx.save(); ctx.beginPath(); ctx.rect(0, y0, W, h); ctx.clip(); ctx.fillText(s, W / 2 + dir * ((1 - a) * W * 0.7) - dir * b * W * 0.7, y); ctx.restore(); });
    const lw = W * 0.86 * seg(t, d * 0.25, d * 0.45) * (1 - seg(t, d * 0.75, d * 0.85)); ctx.fillStyle = P.c1; ctx.fillRect(W / 2 - lw / 2, mid - Math.max(1, size * 0.012), lw, Math.max(2, size * 0.024));
    subLine(ctx, P, t, W, y + size * 0.95, S, d * 0.4, d * 0.55, d * 0.78, d * 0.9);
  } });

def({ id: "neon", name: "Neon sign", cat: "Text", dur: 4, desc: "Flickers on like a neon tube, glows, then buzzes off.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Open late", d = P.dur, size = fit(ctx, s, W * 0.8, S * 0.15, P, 600);
    const f = Math.floor(t * 30), r = rng(f * 17 + 3); r();
    let on = t > d * 0.06 && (t > d * 0.32 || r() > 0.5); if (t > d * 0.55 && t < d * 0.58 && r() > 0.4) on = false; if (t > d * 0.86) on = r() > seg(t, d * 0.86, d * 0.98) * 1.2;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.strokeStyle = P.c1; ctx.lineWidth = Math.max(1, size * 0.035); ctx.globalAlpha = 0.25; ctx.strokeText(s, W / 2, H / 2);
    if (!on) { ctx.globalAlpha = 1; return; }
    const pulse = 0.85 + 0.15 * Math.sin(t * 9);
    ctx.globalAlpha = 1; ctx.shadowColor = P.c1; ctx.shadowBlur = size * 0.5 * pulse; ctx.lineWidth = Math.max(1, size * 0.05); ctx.strokeText(s, W / 2, H / 2);
    ctx.shadowBlur = size * 0.18; ctx.fillStyle = P.ink; ctx.fillText(s, W / 2, H / 2); ctx.shadowBlur = 0;
    if (P.sub) { fit(ctx, P.sub, W * 0.6, S * 0.045, P, 500, true); ctx.shadowColor = P.c2; ctx.shadowBlur = S * 0.02; ctx.fillStyle = P.c2; ctx.fillText(P.sub, W / 2, H / 2 + size * 0.95); ctx.shadowBlur = 0; }
  } });

def({ id: "wordStack", name: "Word punch", cat: "Text", dur: 3.2, desc: "One huge word at a time, cut to the beat — fast kinetic typography.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), words = (P.text || "Fast. Bold. Loud.").split(/\s+/).filter(Boolean), d = P.dur, n = words.length, slot = (d * 0.92) / n, i = Math.floor(t / slot);
    if (i >= n) return; const w = words[i], k = seg(t - i * slot, 0, slot * 0.35), sc = 1.25 - 0.25 * E.outExpo(k);
    fit(ctx, w, W * 0.82, S * 0.32, P, 900); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = i % 2 ? P.c1 : P.ink;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(sc, sc); ctx.globalAlpha = Math.min(1, k * 3); ctx.fillText(w, 0, 0); ctx.restore();
  } });

def({ id: "letterFlip", name: "Letter flip", cat: "Text", dur: 3.5, desc: "Each letter flips around in 3D, like a departure board.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "FLIP IT", d = P.dur, size = fit(ctx, s, W * 0.82, S * 0.16, P, 800);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; const L = charLayout(ctx, s, W / 2);
    L.items.forEach((c, i) => {
      const a = P.ease(seg(t, 0.05 + i * 0.07, 0.05 + i * 0.07 + d * 0.22)), b = E.inCubic(seg(t, d * 0.78 + i * 0.03, d * 0.9 + i * 0.03));
      const ang = (1 - a) * Math.PI * 0.5 + b * Math.PI * 0.5, sy = Math.cos(ang); if (sy <= 0.01) return;
      ctx.save(); ctx.translate(c.x, H / 2); ctx.scale(1, sy); ctx.fillStyle = P.ink; ctx.globalAlpha = 0.4 + 0.6 * sy; ctx.fillText(c.ch, 0, 0); ctx.restore();
    });
    subLine(ctx, P, t, W, H / 2 + size * 0.9, S, d * 0.45, d * 0.6, d * 0.8, d * 0.92);
  } });

def({ id: "tracking", name: "Cinematic title", cat: "Text", dur: 5, desc: "Wide-tracked letters drift together and fade, like a film title.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = (P.text || "The long road").toUpperCase(), d = P.dur, size = fit(ctx, s, W * 0.6, S * 0.09, P, 300);
    const a = E.outCubic(seg(t, 0, d * 0.75)), fade = seg(t, 0, d * 0.25) * (1 - seg(t, d * 0.78, d)), extra = size * (1.1 - 0.75 * a);
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; const L = charLayout(ctx, s, W / 2, extra);
    ctx.globalAlpha = fade; ctx.fillStyle = P.ink; L.items.forEach((c) => ctx.fillText(c.ch, c.x, H / 2)); ctx.globalAlpha = 1;
    if (P.sub) { fit(ctx, P.sub, W * 0.5, S * 0.03, P, 400, true); ctx.globalAlpha = seg(t, d * 0.3, d * 0.5) * (1 - seg(t, d * 0.75, d * 0.95)); ctx.fillStyle = P.c1; ctx.fillText(P.sub.toUpperCase(), W / 2, H / 2 + size * 1.3); ctx.globalAlpha = 1; }
  } });

def({ id: "underline", name: "Underline swoosh", cat: "Text", dur: 3.5, desc: "The line fades up and a hand-drawn swoosh underlines it.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Worth it", d = P.dur, size = fit(ctx, s, W * 0.8, S * 0.15, P, 800);
    const a = P.ease(seg(t, 0.05, d * 0.3)), out = 1 - seg(t, d * 0.85, d), tw = ctx.measureText(s).width, y = H / 2 - size * 0.1;
    ctx.globalAlpha = a * out; ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(s, W / 2, y + (1 - a) * size * 0.2); ctx.globalAlpha = out;
    const p = E.inOutCubic(seg(t, d * 0.3, d * 0.6)), x0 = W / 2 - tw * 0.52, x1 = W / 2 + tw * 0.52, yy = y + size * 0.62;
    ctx.beginPath(); ctx.moveTo(x0, yy + size * 0.06); ctx.bezierCurveTo(x0 + tw * 0.3, yy - size * 0.08, x1 - tw * 0.35, yy + size * 0.14, x1, yy - size * 0.04);
    ctx.lineCap = "round"; ctx.lineWidth = Math.max(2, size * 0.075); ctx.strokeStyle = P.c1; const len = tw * 1.3; ctx.setLineDash([len, len]); ctx.lineDashOffset = len * (1 - p); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 1; subLine(ctx, P, t, W, yy + size * 0.6, S, d * 0.5, d * 0.65, d * 0.85, d);
  } });

def({ id: "rotator", name: "Rotating words", cat: "Text", dur: 6, loop: true, fields: { text: "Words (comma separated)", sub: "Fixed line" }, desc: "A fixed line with words that roll through below it — hero headers.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), words = (P.text || "design, motion, brands").split(",").map((w) => w.trim()).filter(Boolean), sub = P.sub || "We make", n = words.length, slot = P.dur / n;
    const longest = words.reduce((a, b) => (b.length > a.length ? b : a), ""), size = fit(ctx, longest, W * 0.8, S * 0.16, P, 800), y = H / 2 + size * 0.35;
    fit(ctx, sub, W * 0.8, size * 0.5, P, 500, true); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.globalAlpha = 0.7; ctx.fillText(sub, W / 2, y - size * 0.95); ctx.globalAlpha = 1;
    const i = Math.floor(t / slot) % n, k = E.inOutCubic(seg(t % slot, slot * 0.78, slot)); ctx.font = font(P, size, 800);
    ctx.save(); ctx.beginPath(); ctx.rect(0, y - size * 0.62, W, size * 1.24); ctx.clip(); ctx.fillStyle = P.c1;
    ctx.fillText(words[i], W / 2, y - k * size * 1.2); ctx.fillText(words[(i + 1) % n], W / 2, y + (1 - k) * size * 1.2); ctx.restore();
  } });

def({ id: "strokeDraw", name: "Stroke draw", cat: "Text", dur: 4, desc: "The letter outlines draw themselves, then fill with colour.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), s = P.text || "Handmade", d = P.dur, size = fit(ctx, s, W * 0.82, S * 0.17, P, 800);
    const a = E.inOutCubic(seg(t, 0.05, d * 0.55)), fill = seg(t, d * 0.5, d * 0.68), out = 1 - seg(t, d * 0.85, d), len = size * 3;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.globalAlpha = out;
    ctx.globalAlpha = fill * out; ctx.fillStyle = P.c1; ctx.fillText(s, W / 2, H / 2);
    ctx.globalAlpha = out; ctx.strokeStyle = P.ink; ctx.lineWidth = Math.max(1.5, size * 0.025); ctx.lineJoin = "round"; ctx.setLineDash([len, len]); ctx.lineDashOffset = len * (1 - a); ctx.strokeText(s, W / 2, H / 2); ctx.setLineDash([]); ctx.globalAlpha = 1;
    subLine(ctx, P, t, W, H / 2 + size * 0.9, S, d * 0.55, d * 0.7, d * 0.85, d);
  } });

// ============ MORE SOCIAL & VIDEO
def({ id: "countdown", name: "Countdown", cat: "Social & video", dur: 3, size: [1080, 1080], alphaFirst: true, desc: "3 · 2 · 1 with a ring that empties each second.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), n = Math.max(1, Math.round(P.dur)), i = Math.min(n - 1, Math.floor(t)), f = t - i, R = S * 0.3;
    ctx.lineWidth = S * 0.025; ctx.strokeStyle = P.ink; ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.arc(W / 2, H / 2, R, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.strokeStyle = P.c1; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(W / 2, H / 2, R, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - f)); ctx.stroke();
    const k = E.outBack(seg(f, 0, 0.35)); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.font = font(P, S * 0.32, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(n - i), 0, S * 0.01); ctx.restore();
  } });

def({ id: "subscribe", name: "Subscribe button", cat: "Social & video", dur: 3.5, alphaFirst: true, fields: { text: "Button", sub: "After click" }, desc: "A button pops in, a cursor clicks it, it flips to “Subscribed”.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, a = E.outBack(seg(t, 0.05, d * 0.2)), out = E.inCubic(seg(t, d * 0.85, d)), clicked = t > d * 0.5;
    const label = clicked ? P.sub || "Subscribed" : P.text || "Subscribe", bh = S * 0.13; ctx.font = font(P, bh * 0.42, 700); const bw = Math.max(ctx.measureText(P.text || "Subscribe").width, ctx.measureText(P.sub || "Subscribed").width) + bh * 1.1;
    const press = 1 - 0.08 * Math.sin(Math.PI * seg(t, d * 0.45, d * 0.55)), sc = a * (1 - out) * press; if (sc <= 0) return;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(sc, sc); rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.fillStyle = clicked ? "#8e8e93" : P.c1; ctx.fill();
    ctx.fillStyle = clicked ? "#fff" : readable(P.c1); ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, 0, 0); ctx.restore();
    const m = E.inOutCubic(seg(t, d * 0.2, d * 0.45)), cx = lerp(W * 0.8, W / 2 + bw * 0.25, m), cy = lerp(H * 0.85, H / 2 + bh * 0.15, m), cs = S * 0.05 * (t > d * 0.45 && t < d * 0.55 ? 0.85 : 1);
    if (t > d * 0.15 && out < 1) { ctx.globalAlpha = 1 - out; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#111"; ctx.lineWidth = cs * 0.08; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + cs); ctx.lineTo(cx + cs * 0.28, cy + cs * 0.75); ctx.lineTo(cx + cs * 0.65, cy + cs * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; }
  } });

// ============ MORE LOGO
function logoLayer(W, H, L, box, tint, cx = W / 2, cy = H / 2) { const c = new OffscreenCanvas(Math.max(1, W), Math.max(1, H)), x = c.getContext("2d"); drawLogo(x, L, cx, cy, box, tint); return c; }
function logoName(ctx, P, t, W, y, S, a0, a1, out0, out1) {
  if (!P.text) return; fit(ctx, P.text, W * 0.8, S * 0.07, P, 700); const k = P.ease(seg(t, a0, a1)) * (1 - seg(t, out0, out1));
  ctx.globalAlpha = k; ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, y + (1 - k) * S * 0.02);
  if (P.sub) { fit(ctx, P.sub, W * 0.7, S * 0.032, P, 500, true); ctx.fillStyle = P.c1; ctx.fillText(P.sub, W / 2, y + S * 0.075); } ctx.globalAlpha = 1;
}
const tintOf = (P) => (P.tintLogo ? P.ink : null);

def({ id: "logoBounce", name: "Bounce drop", cat: "Logo", dur: 3.5, logo: true, desc: "Drops in from above, bounces with a squash and a soft shadow.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * (P.text ? 0.36 : 0.46), cy = H / 2 - (P.text ? S * 0.06 : 0);
    const f = outBounce(seg(t, 0.05, d * 0.5)), b = E.inCubic(seg(t, d * 0.84, d)), y = lerp(-box, cy, f) - b * H;
    const v = Math.abs(Math.sin(seg(t, 0.05, d * 0.5) * Math.PI * 3.2)) * (1 - seg(t, 0.05, d * 0.5)), sq = 1 - 0.12 * (1 - v) * (f > 0.97 ? 1 : 0) * (1 - seg(t, d * 0.3, d * 0.5));
    const shadowK = clamp(1 - Math.abs(cy - y) / H) * (1 - b); ctx.fillStyle = "rgba(0,0,0,.25)"; ctx.globalAlpha = shadowK; ctx.beginPath(); ctx.ellipse(W / 2, cy + box * 0.55, box * 0.35 * shadowK, box * 0.05, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(W / 2, y + box / 2); ctx.scale(1 / sq, sq); ctx.translate(-W / 2, -(y + box / 2)); drawLogo(ctx, L, W / 2, y, box, tintOf(P)); ctx.restore();
    logoName(ctx, P, t, W, cy + box * 0.5 + S * 0.09, S, d * 0.45, d * 0.62, d * 0.8, d * 0.9);
  } });

def({ id: "logoFlip", name: "Card flip", cat: "Logo", dur: 3.5, logo: true, desc: "A colour card flips over in 3D to show the logo.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.42, cy = H / 2 - (P.text ? S * 0.06 : 0);
    const a = P.ease(seg(t, 0.1, d * 0.5)), b = E.inCubic(seg(t, d * 0.82, d * 0.97)), ang = (1 - a) * Math.PI + b * Math.PI * 0.5, sx = Math.cos(ang), pop = E.outBack(seg(t, 0, d * 0.15));
    ctx.save(); ctx.translate(W / 2, cy); ctx.scale(Math.abs(sx) * pop, pop);
    if (sx < 0) { rr(ctx, -box * 0.6, -box * 0.6, box * 1.2, box * 1.2, box * 0.18); ctx.fillStyle = P.c1; ctx.fill(); ctx.fillStyle = "rgba(255,255,255,.15)"; ctx.fillRect(-box * 0.6, -box * 0.05, box * 1.2, box * 0.1); }
    else { ctx.translate(-W / 2, -cy); drawLogo(ctx, L, W / 2, cy, box, tintOf(P)); }
    ctx.restore(); logoName(ctx, P, t, W, cy + box * 0.62 + S * 0.08, S, d * 0.45, d * 0.6, d * 0.82, d * 0.92);
  } });

def({ id: "logoZoom", name: "Zoom punch", cat: "Logo", dur: 3, logo: true, desc: "Rushes in from the camera with motion blur and a shockwave.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.44, hit = d * 0.28;
    const a = E.outExpo(seg(t, 0, hit)), b = E.inCubic(seg(t, d * 0.84, d)), sc = lerp(7, 1, a) * (1 - b * 0.9);
    const ring = seg(t, hit * 0.8, hit + d * 0.3); if (ring > 0 && ring < 1) { ctx.strokeStyle = P.c1; ctx.lineWidth = S * 0.02 * (1 - ring); ctx.globalAlpha = 1 - ring; ctx.beginPath(); ctx.arc(W / 2, H / 2, box * (0.5 + ring * 1.4), 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
    const ghosts = a < 1 ? 5 : 1;
    for (let g = ghosts - 1; g >= 0; g--) { const s2 = sc * (1 + g * 0.08 * (1 - a)); ctx.save(); ctx.globalAlpha = (g ? 0.18 : 1) * Math.min(1, a * 3) * (1 - b); ctx.translate(W / 2, H / 2); ctx.scale(s2, s2); ctx.translate(-W / 2, -H / 2); drawLogo(ctx, L, W / 2, H / 2, box, tintOf(P)); ctx.restore(); }
    ctx.globalAlpha = 1; logoName(ctx, P, t, W, H / 2 + box * 0.5 + S * 0.08, S, hit, hit + d * 0.2, d * 0.8, d * 0.9);
  } });

def({ id: "logoNeon", name: "Neon glow", cat: "Logo", dur: 3.5, logo: true, desc: "The logo flickers on in glowing neon in your accent colour.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.42, cy = H / 2 - (P.text ? S * 0.05 : 0), r = rng(Math.floor(t * 30) * 11 + 5); r();
    let on = t > d * 0.05 && (t > d * 0.3 || r() > 0.5); if (t > d * 0.86) on = r() > seg(t, d * 0.86, d * 0.98) * 1.2;
    ctx.globalAlpha = 0.18; drawLogo(ctx, L, W / 2, cy, box, P.c1); ctx.globalAlpha = 1; if (!on) return;
    const pulse = 0.8 + 0.2 * Math.sin(t * 8); ctx.shadowColor = P.c1; ctx.shadowBlur = S * 0.06 * pulse; drawLogo(ctx, L, W / 2, cy, box, P.c1); ctx.shadowBlur = S * 0.02; drawLogo(ctx, L, W / 2, cy, box * 0.985, P.tintLogo ? P.ink : "#ffffff"); ctx.shadowBlur = 0;
    if (P.text) { fit(ctx, P.text, W * 0.8, S * 0.07, P, 600); ctx.fillStyle = P.ink; ctx.shadowColor = P.c1; ctx.shadowBlur = S * 0.03; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, cy + box * 0.5 + S * 0.09); ctx.shadowBlur = 0; }
  } });

def({ id: "logoPixel", name: "Pixel resolve", cat: "Logo", dur: 3, logo: true, desc: "Big chunky pixels sharpen step by step into the crisp logo.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = Math.round(S * 0.46), cy = H / 2 - (P.text ? S * 0.05 : 0);
    const steps = [4, 7, 12, 20, 34, 60, 0], inK = seg(t, d * 0.05, d * 0.5), outK = seg(t, d * 0.8, d * 0.96), k = outK > 0 ? 1 - outK : inK;
    if (k <= 0) return; const res = steps[Math.min(steps.length - 1, Math.floor(k * steps.length))];
    if (!res) drawLogo(ctx, L, W / 2, cy, box, tintOf(P));
    else { const c = new OffscreenCanvas(res, res), x = c.getContext("2d"); drawLogo(x, L, res / 2, res / 2, res, tintOf(P)); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = Math.min(1, k * 4); ctx.drawImage(c, W / 2 - box / 2, cy - box / 2, box, box); ctx.imageSmoothingEnabled = true; ctx.globalAlpha = 1; }
    logoName(ctx, P, t, W, cy + box * 0.5 + S * 0.08, S, d * 0.45, d * 0.6, d * 0.8, d * 0.9);
  } });

def({ id: "logoPulse", name: "Pulse rings", cat: "Logo", dur: 2.4, loop: true, logo: true, desc: "Rings ripple out from a gently breathing logo — loops forever.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.32;
    for (let i = 0; i < 3; i++) { const u = ((t / d + i / 3) % 1); ctx.strokeStyle = i % 2 ? P.c2 : P.c1; ctx.lineWidth = S * 0.012 * (1 - u); ctx.globalAlpha = (1 - u) * 0.8; ctx.beginPath(); ctx.arc(W / 2, H / 2, box * (0.55 + u * 0.9), 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1; const sc = 1 + 0.04 * Math.sin((TAU * t) / d); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(sc, sc); ctx.translate(-W / 2, -H / 2); drawLogo(ctx, L, W / 2, H / 2, box, tintOf(P)); ctx.restore();
  } });

def({ id: "logoSpin", name: "Spin in", cat: "Logo", dur: 3.5, logo: true, desc: "Spins and grows into place with a shine across it.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.42, cy = H / 2 - (P.text ? S * 0.05 : 0);
    const a = E.outBack(seg(t, 0.05, d * 0.45)), b = E.inCubic(seg(t, d * 0.84, d)), sc = Math.max(0, a) * (1 - b), rot = (1 - E.outCubic(seg(t, 0.05, d * 0.45))) * -Math.PI * 1.5 + b * Math.PI;
    if (sc <= 0) return; const layer = logoLayer(W, H, L, box, tintOf(P), W / 2, cy), sp = seg(t, d * 0.45, d * 0.7);
    if (sp > 0 && sp < 1) { const x = layer.getContext("2d"); x.globalCompositeOperation = "source-atop"; x.fillStyle = shine(x, W / 2 - box / 2, cy - box / 2, box, box, sp, "rgba(255,255,255,.8)"); x.fillRect(0, 0, W, H); }
    ctx.save(); ctx.translate(W / 2, cy); ctx.rotate(rot); ctx.scale(sc, sc); ctx.translate(-W / 2, -cy); ctx.drawImage(layer, 0, 0); ctx.restore();
    logoName(ctx, P, t, W, cy + box * 0.5 + S * 0.08, S, d * 0.4, d * 0.58, d * 0.8, d * 0.9);
  } });

def({ id: "logoBlinds", name: "Blinds", cat: "Logo", dur: 3.5, logo: true, desc: "Vertical blinds open one by one to reveal the logo.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.46, cy = H / 2 - (P.text ? S * 0.05 : 0), n = 10, layer = logoLayer(W, H, L, box, tintOf(P), W / 2, cy);
    const x0 = W / 2 - box / 2, sw = box / n;
    for (let i = 0; i < n; i++) { const a = P.ease(seg(t, 0.05 + i * 0.05, 0.05 + i * 0.05 + d * 0.3)), b = E.inCubic(seg(t, d * 0.78 + i * 0.02, d * 0.9 + i * 0.02)), k = a * (1 - b); if (k <= 0) continue; const w = sw * k, xs = x0 + i * sw + (sw - w) / 2;
      ctx.drawImage(layer, xs, cy - box / 2, w, box, xs, cy - box / 2, w, box); ctx.fillStyle = P.c1; ctx.globalAlpha = (1 - k) * 0.9; ctx.fillRect(xs, cy - box / 2, Math.max(1, w * 0.12), box); ctx.globalAlpha = 1; }
    logoName(ctx, P, t, W, cy + box * 0.5 + S * 0.08, S, d * 0.45, d * 0.6, d * 0.8, d * 0.9);
  } });

def({ id: "logoFloat", name: "Idle float", cat: "Logo", dur: 4, loop: true, logo: true, desc: "Gently floats with a soft shadow and a shine — seamless loop for sites.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.42, ph = (TAU * t) / d, y = H / 2 - Math.sin(ph) * S * 0.03;
    const sk = 0.75 + 0.25 * Math.sin(ph); ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.globalAlpha = 0.5 + 0.4 * (1 - sk); ctx.beginPath(); ctx.ellipse(W / 2, H / 2 + box * 0.62, box * 0.32 * (1.15 - sk * 0.3), box * 0.04, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    const layer = logoLayer(W, H, L, box, tintOf(P), W / 2, y), sp = seg(t / d, 0.35, 0.75);
    if (sp > 0 && sp < 1) { const x = layer.getContext("2d"); x.globalCompositeOperation = "source-atop"; x.fillStyle = shine(x, W / 2 - box / 2, y - box / 2, box, box, sp); x.fillRect(0, 0, W, H); }
    ctx.save(); ctx.translate(W / 2, y); ctx.rotate(Math.sin(ph + 0.6) * 0.03); ctx.translate(-W / 2, -y); ctx.drawImage(layer, 0, 0); ctx.restore();
  } });

def({ id: "logoInk", name: "Ink spread", cat: "Logo", dur: 4, logo: true, desc: "Blots of colour bloom like ink and the logo appears inside them.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.46, cy = H / 2 - (P.text ? S * 0.05 : 0), r = rng(21), blobs = [];
    for (let i = 0; i < 9; i++) blobs.push([W / 2 + (r() - 0.5) * box, cy + (r() - 0.5) * box, box * (0.35 + r() * 0.4), r() * 0.25]);
    const grow = (dl) => E.outCubic(seg(t, d * (0.05 + dl), d * (0.4 + dl))) * (1 - E.inCubic(seg(t, d * (0.8 + dl * 0.3), d * (0.95 + dl * 0.2))));
    [[P.c2, 1.25, 0], [P.c1, 1.1, 0.04]].forEach(([c, k, lag]) => { ctx.fillStyle = c; ctx.globalAlpha = 0.9; blobs.forEach(([x, y, R, dl]) => { const g = grow(dl + lag); if (g > 0) { ctx.beginPath(); ctx.arc(x, y, R * k * g, 0, TAU); ctx.fill(); } }); });
    ctx.globalAlpha = 1; ctx.save(); ctx.beginPath(); blobs.forEach(([x, y, R, dl]) => { const g = grow(dl + 0.08); if (g > 0) { ctx.moveTo(x + R * g, y); ctx.arc(x, y, R * g, 0, TAU); } }); ctx.clip();
    drawLogo(ctx, L, W / 2, cy, box, P.tintLogo ? P.ink : readable(P.c1)); ctx.restore();
    logoName(ctx, P, t, W, cy + box * 0.62 + S * 0.08, S, d * 0.5, d * 0.65, d * 0.8, d * 0.9);
  } });

def({ id: "logoSplit", name: "Split & lock", cat: "Logo", dur: 3, logo: true, desc: "Top and bottom halves slide in from opposite edges and snap with a flash.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.46, cy = H / 2 - (P.text ? S * 0.05 : 0), layer = logoLayer(W, H, L, box, tintOf(P), W / 2, cy);
    const a = E.outExpo(seg(t, 0.05, d * 0.4)), b = E.inExpo(seg(t, d * 0.82, d)), off = (1 - a) * H * 0.7 + b * H * 0.7;
    ctx.drawImage(layer, 0, 0, W, cy, 0, -off, W, cy); ctx.drawImage(layer, 0, cy, W, H - cy, 0, cy + off, W, H - cy);
    const fl = seg(t, d * 0.3, d * 0.45); if (fl > 0 && fl < 1) { ctx.fillStyle = P.c1; ctx.globalAlpha = 1 - fl; const w = box * (0.4 + fl * 1.2); ctx.fillRect(W / 2 - w / 2, cy - S * 0.004, w, S * 0.008); ctx.globalAlpha = 1; }
    logoName(ctx, P, t, W, cy + box * 0.5 + S * 0.08, S, d * 0.4, d * 0.55, d * 0.8, d * 0.9);
  } });

def({ id: "logoTrace", name: "Clock wipe", cat: "Logo", dur: 3.5, logo: true, desc: "A radial sweep draws the logo on like a clock hand, with a ring.",
  draw(ctx, t, W, H, P) {
    bg(ctx, W, H, P); const S = Math.min(W, H), d = P.dur, L = logoOrMark(P), box = S * 0.42, cy = H / 2 - (P.text ? S * 0.05 : 0);
    const a = E.inOutCubic(seg(t, 0.05, d * 0.5)), b = E.inOutCubic(seg(t, d * 0.8, d * 0.97)), st = -Math.PI / 2 + b * TAU, en = -Math.PI / 2 + a * TAU, R = box * 0.85;
    if (a <= 0 || b >= 1) return;
    ctx.save(); ctx.beginPath(); ctx.moveTo(W / 2, cy); ctx.arc(W / 2, cy, R * 1.2, st, en); ctx.closePath(); ctx.clip(); drawLogo(ctx, L, W / 2, cy, box, tintOf(P)); ctx.restore();
    ctx.strokeStyle = P.c1; ctx.lineWidth = S * 0.012; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(W / 2, cy, R, st, en); ctx.stroke();
    ctx.fillStyle = P.c1; ctx.beginPath(); ctx.arc(W / 2 + Math.cos(en) * R, cy + Math.sin(en) * R, S * 0.016, 0, TAU); ctx.fill();
    logoName(ctx, P, t, W, cy + R + S * 0.07, S, d * 0.45, d * 0.6, d * 0.8, d * 0.9);
  } });

// ============ TRANSITIONS (transparent overlays: cover the frame at the midpoint, clear by the end)
def({ id: "trSwipe", name: "Colour swipe", cat: "Transitions", dur: 1.4, alphaFirst: true, desc: "Three colour panels sweep across — cut your footage at the midpoint.",
  draw(ctx, t, W, H, P) {
    ctx.clearRect(0, 0, W, H); const d = P.dur, io = E.inOutCubic;
    [P.c3, P.c2, P.c1].forEach((c, i) => { const r = io(seg(t, i * d * 0.07, d * 0.5)), l = io(seg(t, d * 0.5, d * 0.93 - i * d * 0.07)); if (r > l) { ctx.fillStyle = c; ctx.fillRect(W * l - 1, 0, W * (r - l) + 2, H); } });
  } });
def({ id: "trIris", name: "Circle iris", cat: "Transitions", dur: 1.4, alphaFirst: true, desc: "A circle closes the shot, then opens on the next one.",
  draw(ctx, t, W, H, P) {
    ctx.clearRect(0, 0, W, H); const d = P.dur, R = Math.hypot(W, H) / 2 + 2, a = E.inOutCubic(seg(t, 0, d * 0.5)), b = E.inOutCubic(seg(t, d * 0.5, d));
    if (t < d * 0.5) { ctx.fillStyle = P.c2; ctx.beginPath(); ctx.arc(W / 2, H / 2, R * Math.min(1, a * 1.15), 0, TAU); ctx.fill(); ctx.fillStyle = P.c1; ctx.beginPath(); ctx.arc(W / 2, H / 2, R * a, 0, TAU); ctx.fill(); }
    else { ctx.fillStyle = P.c1; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(W / 2, H / 2, R * b, 0, TAU, true); ctx.fill("evenodd"); }
  } });
def({ id: "trDiagonal", name: "Diagonal wipe", cat: "Transitions", dur: 1.2, alphaFirst: true, desc: "A slanted band slides across the frame.",
  draw(ctx, t, W, H, P) {
    ctx.clearRect(0, 0, W, H); const d = P.dur, k = H * 0.5, io = E.inOutCubic, r = io(seg(t, 0, d * 0.5)) * (W + k), l = io(seg(t, d * 0.5, d)) * (W + k);
    [[P.c2, 0.06], [P.c1, 0]].forEach(([c, lead]) => { const R = Math.min(W + k, r + lead * W), Lf = l; if (R <= Lf) return; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(Lf - k, H); ctx.lineTo(Lf, 0); ctx.lineTo(R, 0); ctx.lineTo(R - k, H); ctx.closePath(); ctx.fill(); });
  } });
def({ id: "trShutter", name: "Shutter", cat: "Transitions", dur: 1.2, alphaFirst: true, desc: "Bars close from top and bottom, then open again.",
  draw(ctx, t, W, H, P) {
    ctx.clearRect(0, 0, W, H); const d = P.dur, k = t < d / 2 ? E.inOutCubic(seg(t, 0, d / 2)) : 1 - E.inOutCubic(seg(t, d / 2, d)), h = (H / 2 + 1) * k;
    ctx.fillStyle = P.c1; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h); ctx.fillStyle = P.c2; ctx.fillRect(0, h - H * 0.01, W, H * 0.01 * k); ctx.fillRect(0, H - h, W, H * 0.01 * k);
  } });
def({ id: "trLogo", name: "Logo stinger", cat: "Transitions", dur: 2, alphaFirst: true, logo: true, desc: "Colour fills the frame, your logo pops in the middle, then wipes away.",
  draw(ctx, t, W, H, P) {
    ctx.clearRect(0, 0, W, H); const d = P.dur, S = Math.min(W, H), io = E.inOutCubic, r = io(seg(t, 0, d * 0.3)), l = io(seg(t, d * 0.7, d));
    ctx.fillStyle = P.c2; ctx.fillRect(W * io(seg(t, d * 0.75, d)) - 1, 0, W * (io(seg(t, 0, d * 0.25)) - io(seg(t, d * 0.75, d))) + 2, H);
    if (r > l) { ctx.fillStyle = P.c1; ctx.fillRect(W * l - 1, 0, W * (r - l) + 2, H); }
    const k = E.outBack(seg(t, d * 0.25, d * 0.45)) * (1 - E.inCubic(seg(t, d * 0.62, d * 0.72)));
    if (k > 0) { ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-W / 2, -H / 2); drawLogo(ctx, logoOrMark(P), W / 2, H / 2, S * 0.36, P.tintLogo ? P.ink : readable(P.c1)); ctx.restore(); }
  } });

// ============ BRAND (used by Brand Kit; also available in Motion Studio)
def({ id: "paletteReveal", name: "Palette reveal", cat: "Brand", dur: 4, opaque: true, desc: "Brand colours sweep in as bars with their HEX codes.",
  draw(ctx, t, W, H, P) {
    const cols = (P.palette && P.palette.length ? P.palette : [P.c1, P.c2, P.c3, P.ink]).slice(0, 6), d = P.dur, n = cols.length, S = Math.min(W, H);
    ctx.fillStyle = P.bg || "#111"; ctx.fillRect(0, 0, W, H);
    cols.forEach((c, i) => {
      const a = P.ease(seg(t, 0.05 + i * 0.12, 0.05 + i * 0.12 + d * 0.3)), b = E.inCubic(seg(t, d * 0.8 + i * 0.03, d * 0.95 + i * 0.03)), w = W / n;
      ctx.fillStyle = c; ctx.fillRect(i * w, H * (1 - a) + H * b, w + 1, H);
      const k = seg(t, 0.4 + i * 0.12, 0.8 + i * 0.12) * (1 - b); ctx.globalAlpha = k; ctx.fillStyle = readable(c); ctx.font = font(P, S * 0.035, 600, true); ctx.textBaseline = "alphabetic";
      ctx.fillText(c.toUpperCase(), i * w + S * 0.03, H - S * 0.05); ctx.globalAlpha = 1;
    });
    if (P.text) { const k = seg(t, d * 0.5, d * 0.65) * (1 - seg(t, d * 0.8, d * 0.9)); ctx.globalAlpha = k; fit(ctx, P.text, W * 0.8, S * 0.1, P, 800); ctx.fillStyle = readable(cols[0]); ctx.textBaseline = "middle"; ctx.fillText(P.text, S * 0.05, H * 0.2); ctx.globalAlpha = 1; }
  } });

def({ id: "typeSpecimen", name: "Type specimen", cat: "Brand", dur: 5, opaque: true, desc: "Shows off the brand typeface: Aa, the alphabet, weights.",
  draw(ctx, t, W, H, P) {
    const d = P.dur, S = Math.min(W, H); ctx.fillStyle = P.bg || "#0d0d0f"; ctx.fillRect(0, 0, W, H);
    const a = P.ease(seg(t, 0.05, d * 0.3)), out = 1 - seg(t, d * 0.86, d);
    ctx.globalAlpha = a * out; ctx.fillStyle = P.c1; ctx.font = font(P, S * 0.42, 800); ctx.textBaseline = "alphabetic"; ctx.fillText("Aa", W * 0.07, H * 0.62 + (1 - a) * S * 0.1);
    const fam = (P.font || "System").replace(/["']/g, "").split(",")[0];
    ctx.fillStyle = P.ink; ctx.font = font(P, S * 0.05, 700); const k = seg(t, d * 0.2, d * 0.4) * out; ctx.globalAlpha = k; ctx.fillText(fam, W * 0.55, H * 0.3);
    const rows = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "abcdefghijklm", "nopqrstuvwxyz", "0123456789 !?&"];
    rows.forEach((r, i) => { const kk = P.ease(seg(t, d * 0.25 + i * 0.12, d * 0.45 + i * 0.12)) * out; ctx.globalAlpha = kk; ctx.font = font(P, S * 0.045, i < 2 ? 600 : 400, i >= 2); ctx.fillStyle = P.ink; ctx.fillText(r, W * 0.55 + (1 - kk) * S * 0.05, H * (0.42 + i * 0.08)); });
    ctx.globalAlpha = 1;
  } });

def({ id: "socialIntro", name: "Story intro", cat: "Brand", dur: 5, size: [1080, 1920], opaque: true, desc: "Vertical intro: colour panels, logo, name and tagline.", logo: true,
  draw(ctx, t, W, H, P) {
    const d = P.dur, S = Math.min(W, H), cols = [P.c1, P.c2, P.c3];
    ctx.fillStyle = P.bg || "#111"; ctx.fillRect(0, 0, W, H);
    cols.forEach((c, i) => { const a = E.outExpo(seg(t, i * 0.12, i * 0.12 + d * 0.3)), b = E.inExpo(seg(t, d * 0.55 + i * 0.08, d * 0.75 + i * 0.08)); ctx.fillStyle = c; ctx.fillRect(0, H * (1 - a) - H * b, W, H); });
    const k = P.ease(seg(t, d * 0.6, d * 0.85)), out = 1 - seg(t, d * 0.94, d);
    ctx.globalAlpha = k * out; ctx.save(); ctx.translate(W / 2, H * 0.42); ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k); ctx.translate(-W / 2, -H * 0.42);
    drawLogo(ctx, logoOrMark(P), W / 2, H * 0.42, S * 0.5, P.tintLogo ? P.ink : null); ctx.restore();
    if (P.text) { fit(ctx, P.text, W * 0.82, S * 0.1, P, 800); ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(P.text, W / 2, H * 0.6); }
    if (P.sub) { fit(ctx, P.sub, W * 0.8, S * 0.045, P, 500, true); ctx.fillStyle = P.ink; ctx.globalAlpha = seg(t, d * 0.72, d * 0.9) * out * 0.8; ctx.textAlign = "center"; ctx.fillText(P.sub, W / 2, H * 0.66); }
    ctx.globalAlpha = 1; ctx.textAlign = "start";
  } });

export const TEMPLATES = T;
export const CATEGORIES = [...new Set(T.map((x) => x.cat))];
export const byId = (id) => T.find((x) => x.id === id);

/** best text colour (black or white) on a background */
export function readable(hex) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || "#000"); if (!m) return "#fff";
  const l = [m[1], m[2], m[3]].map((h) => { const c = parseInt(h, 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const L = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2];
  return L > 0.36 ? "#111111" : "#ffffff";
}
