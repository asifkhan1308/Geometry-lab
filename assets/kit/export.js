// eternldraft export kit — everything renders and encodes on the visitor's own device (WebCodecs + GPU).
// Video: Mediabunny (MPL-2.0) muxes WebM (VP9, transparent or opaque) and MP4 (H.264).
// GIF: gifenc (MIT). ZIP and PDF: small writers below. Nothing is uploaded anywhere.

let MB = null;
export const mediabunny = async () => (MB ||= await import("/vendor/mediabunny/mediabunny.min.mjs"));
let GIF = null;
const gifenc = async () => (GIF ||= await import("/vendor/gifenc/gifenc.esm.js"));

export const tick = () => new Promise((r) => setTimeout(r, 0));
export const even = (n) => Math.max(2, Math.round(n / 2) * 2);
export const hasWebCodecs = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

/** Which formats this browser can write. Resolves to { webm, webmAlpha, mp4, gif:true, png:true }. */
let CAPS = null;
export async function capabilities() {
  if (CAPS) return CAPS;
  const out = { webm: false, webmAlpha: false, mp4: false, gif: true, png: true, realtimeOnly: false };
  if (hasWebCodecs()) {
    // ask WebCodecs directly, so pages don't download the 750 KB muxer just to grey out a button
    const sup = async (codec) => { try { return !!(await VideoEncoder.isConfigSupported({ codec, width: 1280, height: 720, bitrate: 6e6, framerate: 30 })).supported; } catch { return false; } };
    const any = async (list) => { for (const c of list) if (await sup(c)) return true; return false; };
    out.webm = await any(["vp09.00.31.08", "vp8"]);
    out.webmAlpha = out.webm;                     // alpha is written as a second VP8/VP9 stream (BlockAdditions)
    out.mp4 = await any(["avc1.640028", "avc1.4d0028", "avc1.42001f"]);
  }
  if (!out.webm && !out.mp4 && window.MediaRecorder) {
    out.realtimeOnly = true;
    out.webm = MediaRecorder.isTypeSupported("video/webm");
    out.mp4 = MediaRecorder.isTypeSupported("video/mp4");
  }
  return (CAPS = out);
}

/**
 * Renders `frames` frames through `draw(i, t)` (which must paint `canvas`) and encodes them.
 * format: "webm" | "mp4". alpha: keep transparency (WebM only).
 */
export async function encodeVideo({ canvas, fps = 30, frames, draw, format = "webm", alpha = false, bitrate, onProgress, signal }) {
  const caps = await capabilities();
  if (format === "mp4" && !caps.mp4) throw new Error("This browser can’t encode MP4 — choose WebM");
  if (format === "webm" && !caps.webm) throw new Error("This browser can’t encode WebM — choose MP4");
  if (caps.realtimeOnly) return recordRealtime({ canvas, fps, frames, draw, format, onProgress, signal });
  const M = await mediabunny();
  const W = canvas.width, H = canvas.height;
  let codec = format === "mp4" ? "avc" : "vp9";
  if (format === "webm" && !(await M.canEncodeVideo("vp9", { width: W, height: H }))) codec = "vp8";
  if (format === "mp4" && !(await M.canEncodeVideo("avc", { width: W, height: H }))) throw new Error(`MP4 at ${W} × ${H} isn’t supported here — try a smaller size`);
  const output = new M.Output({ format: format === "mp4" ? new M.Mp4OutputFormat({ fastStart: "in-memory" }) : new M.WebMOutputFormat(), target: new M.BufferTarget() });
  const src = new M.CanvasSource(canvas, { codec, bitrate: bitrate || Math.round(Math.min(40e6, Math.max(1.5e6, W * H * fps * (alpha ? 0.16 : 0.12)))), alpha: alpha && format === "webm" ? "keep" : "discard", keyFrameInterval: 2 });
  output.addVideoTrack(src, { frameRate: fps });
  await output.start();
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) { await output.cancel(); throw new DOMException("Cancelled", "AbortError"); }
    await draw(i, i / fps);
    await src.add(i / fps, 1 / fps);
    onProgress?.((i + 1) / frames);
    if (i % 4 === 3) await tick();
  }
  await output.finalize();
  return new Blob([output.target.buffer], { type: format === "mp4" ? "video/mp4" : "video/webm" });
}

// Fallback for browsers without WebCodecs: plays the animation once in real time and records it.
function recordRealtime({ canvas, fps, frames, draw, format, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    const mime = [format === "mp4" ? "video/mp4" : "video/webm;codecs=vp9", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const stream = canvas.captureStream(fps), chunks = [];
    const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: canvas.width * canvas.height * fps * 0.2 });
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); resolve(new Blob(chunks, { type: mime.split(";")[0] })); };
    mr.onerror = (e) => reject(e.error || e);
    let t0 = 0;
    const step = async (ms) => {
      if (signal?.aborted) { mr.stop(); return reject(new DOMException("Cancelled", "AbortError")); }
      if (!t0) { t0 = ms; mr.start(200); }
      const i = Math.min(frames - 1, Math.floor(((ms - t0) / 1000) * fps));
      await draw(i, i / fps); onProgress?.((i + 1) / frames);
      if (i >= frames - 1) return setTimeout(() => mr.stop(), 120);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Animated GIF. Transparent pixels stay transparent (1-bit) when alpha is true. */
export async function encodeGIF({ canvas, fps = 24, frames, draw, alpha = false, onProgress, signal }) {
  const { GIFEncoder, quantize, applyPalette } = await gifenc();
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext("2d", { willReadFrequently: true });
  const gif = GIFEncoder(), delay = Math.round(1000 / fps);
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    await draw(i, i / fps);
    const { data } = ctx.getImageData(0, 0, W, H);
    const palette = quantize(data, 256, alpha ? { format: "rgba4444", oneBitAlpha: true } : { format: "rgb565" });
    const index = applyPalette(data, palette, alpha ? "rgba4444" : "rgb565");
    const ti = alpha ? palette.findIndex((c) => c[3] === 0) : -1;
    gif.writeFrame(index, W, H, { palette, delay, repeat: 0, transparent: ti >= 0, transparentIndex: Math.max(0, ti), dispose: alpha ? 2 : -1 });
    onProgress?.((i + 1) / frames);
    if (i % 2) await tick();
  }
  gif.finish();
  return new Blob([gif.bytes()], { type: "image/gif" });
}

/** PNG frames in a ZIP — for After Effects, Premiere, Resolve. */
export async function encodePNGSequence({ canvas, fps = 30, frames, draw, name = "frame", onProgress, signal }) {
  const files = [];
  for (let i = 0; i < frames; i++) {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    await draw(i, i / fps);
    const b = await canvasBlob(canvas, "image/png");
    files.push({ name: `${name}_${String(i).padStart(4, "0")}.png`, data: new Uint8Array(await b.arrayBuffer()) });
    onProgress?.((i + 1) / frames);
  }
  return makeZip(files);
}

export const canvasBlob = (canvas, type = "image/png", q = 0.92) =>
  canvas.convertToBlob ? canvas.convertToBlob({ type, quality: q }) : new Promise((r) => canvas.toBlob(r, type, q));

// ------------------------------------------------------------------ ZIP (store) writer + reader
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
/** files: [{ name, data: Uint8Array | string }] */
export function makeZip(files) {
  const parts = [], central = []; let off = 0; const enc = new TextEncoder();
  for (const f of files) {
    const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
    const name = enc.encode(f.name), crc = crc32(data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name); off += 30 + name.length + data.length;
  }
  const csize = central.reduce((s, b) => s + (b.byteLength ?? b.length), 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: "application/zip" });
}
/** Reads a ZIP (stored or deflated). Returns [{ name, data: Uint8Array }]. */
export async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(buf.buffer);
  let eocd = -1; for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a ZIP file");
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const out = [], dec = new TextDecoder();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith("/") || name.startsWith("__MACOSX") || /(^|\/)\./.test(name)) continue;
    const ds = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = buf.subarray(ds, ds + csize);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    else continue;
    out.push({ name, data });
  }
  return out;
}

// ------------------------------------------------------------------ PDF (one JPEG per page)
/** pages: [{ canvas, wPt, hPt }] — each canvas becomes a full-bleed page. */
export async function makePDF(pages, { title = "Document", author = "eternldraft" } = {}) {
  const enc = new TextEncoder(), chunks = [], offs = []; let len = 0;
  const push = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; push(`${id} 0 obj\n`); body(); push("\nendobj\n"); };
  const esc = (s) => String(s).replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "");
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const N = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => push(`<< /Type /Catalog /Pages 2 0 R >>`));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${N} >>`));
  for (let i = 0; i < N; i++) {
    const { canvas, wPt, hPt } = pages[i], pid = 3 + i * 3, cid = pid + 1, iid = pid + 2;
    const jpg = new Uint8Array(await (await canvasBlob(canvas, "image/jpeg", 0.9)).arrayBuffer());
    obj(pid, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wPt} ${hPt}] /Resources << /XObject << /Im${i} ${iid} 0 R >> >> /Contents ${cid} 0 R >>`));
    const cs = `q ${wPt} 0 0 ${hPt} 0 0 cm /Im${i} Do Q`;
    obj(cid, () => push(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(iid, () => { push(`<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push("\nendstream"); });
    await tick();
  }
  const info = 3 + N * 3;
  obj(info, () => push(`<< /Title (${esc(title)}) /Author (${esc(author)}) /Producer (eternldraft Studio) >>`));
  const xref = len;
  push(`xref\n0 ${info + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= info; i++) push(String(offs[i]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${info + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}

// ------------------------------------------------------------------ video import (decode on device)
/** Opens MP4 / WebM / MOV (H.264, VP8, VP9, AV1 — including transparent WebM). */
export async function openVideo(file) {
  const M = await mediabunny();
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("No video track in this file");
  if (!(await track.canDecode())) throw new Error(`This browser can’t decode ${track.codec || "this codec"} — export H.264 MP4 or a PNG sequence from your editor`);
  const duration = await track.computeDuration(), start = await track.getFirstTimestamp?.() ?? 0;
  let fps = 30; try { const st = await track.computePacketStats(120); fps = Math.round(st.averagePacketRate) || 30; } catch {}
  const alpha = (await track.canBeTransparent?.()) || false;
  const sink = new M.CanvasSink(track, { alpha: true, poolSize: 2 });
  return {
    width: track.displayWidth, height: track.displayHeight, duration: duration - start, fps, alpha, codec: track.codec,
    /** canvas (OffscreenCanvas or HTMLCanvasElement) of the frame shown at time t (seconds from start) */
    async frameAt(t) { const w = await sink.getCanvas(start + Math.max(0, t)); return w?.canvas || null; },
    dispose() { try { input.dispose?.(); } catch {} },
  };
}

// ------------------------------------------------------------------ embed snippet for websites
export function videoEmbed({ base = "animation", webm = true, mp4 = true, alpha = false, w, h, poster = false }) {
  const attrs = `autoplay muted loop playsinline${w && h ? ` width="${w}" height="${h}"` : ""}${poster ? ` poster="${base}.png"` : ""}`;
  return `<!-- ${alpha ? "Transparent loop: WebM (VP9 alpha) plays transparent in Chrome, Edge, Firefox; Safari shows the MP4 fallback on a solid background." : "Muted autoplaying loop — works on every modern browser, including iOS."} -->
<video ${attrs} style="max-width:100%;height:auto${alpha ? ";background:transparent" : ""}">
${webm ? `  <source src="${base}.webm" type="video/webm">\n` : ""}${mp4 ? `  <source src="${base}.mp4" type="video/mp4">\n` : ""}</video>`;
}

/** Friendly byte size. */
export const bytes = (n) => (n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
