// Media Toolkit — eternldraft. Everyday image and video jobs, done on this device:
// batch compress / convert / resize / social-crop images (JPG, WebP, AVIF, PNG, target file size),
// and trim, compress, convert, crop, GIF, frame and audio extraction for video (WebCodecs via Mediabunny).
import * as X from "/assets/kit/export.js";

const { $, $$, toast, download, dropZone, command, shortcut } = window.ED;
const KEY = "ed-media-v1";
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const stem = (n) => (n || "file").replace(/\.[^.]+$/, "");
const slugify = (s) => stem(s).toLowerCase().replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "file";

const DEF = {
  mode: "image",
  img: { fmt: "webp", q: 0.82, target: 0, resize: "long", long: 2048, w: 1920, h: 1080, pct: 50, preset: "ig-portrait", anchor: "center", noUp: true, bg: "#ffffff", name: "{name}-{w}x{h}" },
  vid: { action: "compress", fmt: "mp4", res: "1080", aspect: "orig", quality: "MEDIUM", targetMB: 0, fps: "orig", audio: "keep", gifW: 480, gifFps: 15, every: 1, frameFmt: "png", audioFmt: "wav" },
};
let S = structuredClone(DEF);
try { const s = JSON.parse(localStorage.getItem(KEY) || "{}"); S = { ...S, ...s, img: { ...S.img, ...s.img }, vid: { ...S.vid, ...s.vid } }; } catch {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

// Social sizes — also used for the one-click "every social size" pack
export const SOCIAL = {
  "ig-square": ["Instagram post · square", 1080, 1080], "ig-portrait": ["Instagram post · portrait 4:5", 1080, 1350], "story": ["Story / Reel / TikTok 9:16", 1080, 1920],
  "yt-thumb": ["YouTube thumbnail", 1280, 720], "yt-banner": ["YouTube channel art", 2560, 1440], "x-post": ["X / Twitter post", 1600, 900], "x-header": ["X / Twitter header", 1500, 500],
  "li-post": ["LinkedIn post", 1200, 627], "li-banner": ["LinkedIn banner", 1584, 396], "fb-cover": ["Facebook cover", 1640, 624], "pin": ["Pinterest pin 2:3", 1000, 1500],
  "og": ["Link preview / Open Graph", 1200, 630], "dribbble": ["Dribbble shot", 1600, 1200], "avatar": ["Profile picture", 800, 800],
};
const MIME = { jpg: "image/jpeg", webp: "image/webp", avif: "image/avif", png: "image/png" };
const EXT = { "image/jpeg": "jpg", "image/webp": "webp", "image/avif": "avif", "image/png": "png" };

// ================================================================== mode switch
function setMode(m) {
  S.mode = m; save();
  $$("#modeSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
  $$("[data-mode-show]").forEach((el) => (el.hidden = el.dataset.modeShow !== m));
  $("#stageTitle").textContent = m === "image" ? "Images" : "Video";
}
$$("#modeSeg button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

// ================================================================== IMAGES
let encSupport = { avif: false, webp: true };
(async () => {
  const c = new OffscreenCanvas(2, 2); c.getContext("2d").fillRect(0, 0, 2, 2);
  for (const k of ["avif", "webp"]) { try { const b = await c.convertToBlob({ type: MIME[k], quality: 0.5 }); encSupport[k] = b.type === MIME[k]; } catch { encSupport[k] = false; } }
  const o = $('#imgFmt option[value="avif"]'); if (!encSupport.avif) { o.disabled = true; o.textContent += " (not in this browser)"; if (S.img.fmt === "avif") { S.img.fmt = "webp"; syncImg(); } }
})();

const items = []; // { id, file, name, url, bmp, w, h, out: { blob, url, w, h, name } }
let selId = null, gen = 0, uid = 0;

async function decode(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    const url = URL.createObjectURL(file), img = new Image(); img.src = url;
    try { await img.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    const k = /svg/.test(file.type) ? 2048 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1) : 1;
    const c = new OffscreenCanvas(Math.round((img.naturalWidth || 1024) * k), Math.round((img.naturalHeight || 1024) * k)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return createImageBitmap(c);
  }
}
async function addImages(files) {
  const list = [...files].filter((f) => f.type.startsWith("image/") || /\.(svg|avif|heic|webp|png|jpe?g|gif|bmp)$/i.test(f.name));
  if (!list.length) return toast("No images in that drop");
  let bad = 0;
  for (const file of list) {
    try { const bmp = await decode(file); items.push({ id: ++uid, file, name: file.name || `image-${uid}.png`, url: URL.createObjectURL(file), bmp, w: bmp.width, h: bmp.height, out: null }); }
    catch { bad++; }
  }
  if (bad) toast(`${bad} file${bad > 1 ? "s" : ""} couldn’t be opened${list.some((f) => /heic/i.test(f.name)) ? " — HEIC isn’t supported by browsers, export JPG from Photos" : ""}`);
  if (!selId && items.length) selId = items[0].id;
  renderList(); processAll();
}

// --- geometry: where the source goes on the output canvas
function plan(w, h, o = S.img) {
  let W = w, H = h, crop = null; // crop = [sx, sy, sw, sh]
  const fitCrop = (TW, TH) => {
    const k = Math.max(TW / w, TH / h), sw = TW / k, sh = TH / k;
    const ax = { left: 0, right: 1 }[o.anchor] ?? 0.5, ay = { top: 0, bottom: 1 }[o.anchor] ?? 0.5;
    crop = [(w - sw) * ax, (h - sh) * ay, sw, sh]; W = TW; H = TH;
  };
  switch (o.resize) {
    case "long": { const k = o.long / Math.max(w, h); if (!(o.noUp && k > 1)) { W = w * k; H = h * k; } break; }
    case "width": { const k = o.w / w; if (!(o.noUp && k > 1)) { W = o.w; H = h * k; } break; }
    case "height": { const k = o.h / h; if (!(o.noUp && k > 1)) { W = w * k; H = o.h; } break; }
    case "pct": W = (w * o.pct) / 100; H = (h * o.pct) / 100; break;
    case "exact": fitCrop(o.w, o.h); break;
    case "social": { const [, a, b] = SOCIAL[o.preset] || SOCIAL["ig-square"]; fitCrop(a, b); break; }
  }
  return { W: Math.max(1, Math.round(W)), H: Math.max(1, Math.round(H)), crop: crop || [0, 0, w, h] };
}
// high-quality downscale: halve in steps, then a final high-quality pass
function drawScaled(src, [sx, sy, sw, sh], W, H, bg) {
  let cur = src, cx = sx, cy = sy, cw = sw, ch = sh;
  while (cw / 2 >= W && ch / 2 >= H) {
    const t = new OffscreenCanvas(Math.round(cw / 2), Math.round(ch / 2)), g = t.getContext("2d");
    g.imageSmoothingQuality = "high"; g.drawImage(cur, cx, cy, cw, ch, 0, 0, t.width, t.height);
    cur = t; cx = cy = 0; cw = t.width; ch = t.height;
  }
  const out = new OffscreenCanvas(W, H), g = out.getContext("2d");
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
  g.imageSmoothingQuality = "high"; g.drawImage(cur, cx, cy, cw, ch, 0, 0, W, H);
  return out;
}
const outMime = (it, o = S.img) => (o.fmt === "keep" ? (["image/jpeg", "image/png", "image/webp", "image/avif"].includes(it.file.type) && (it.file.type !== "image/avif" || encSupport.avif) ? it.file.type : "image/png") : MIME[o.fmt]);
async function encode(it, o = S.img, sizeOverride) {
  const mime = outMime(it, o), lossy = mime !== "image/png";
  let { W, H, crop } = sizeOverride ? plan(it.w, it.h, { ...o, ...sizeOverride }) : plan(it.w, it.h, o);
  const bg = mime === "image/jpeg" ? o.bg : null;
  let cv = drawScaled(it.bmp, crop, W, H, bg), blob = await cv.convertToBlob({ type: mime, quality: o.q });
  const target = o.target * 1000;
  if (target && blob.size > target) {
    for (let shrink = 0; shrink < 6 && blob.size > target; shrink++) {
      if (lossy) { // binary-search the quality
        let lo = 0.2, hi = Math.min(o.q, 0.95), best = null;
        for (let i = 0; i < 7; i++) { const q = (lo + hi) / 2, b = await cv.convertToBlob({ type: mime, quality: q }); if (b.size <= target) { best = b; lo = q; } else hi = q; }
        if (best) { blob = best; break; }
        blob = await cv.convertToBlob({ type: mime, quality: 0.2 });
      }
      if (blob.size <= target) break;
      W = Math.max(16, Math.round(W * 0.82)); H = Math.max(16, Math.round(H * 0.82)); cv = drawScaled(it.bmp, crop, W, H, bg); blob = await cv.convertToBlob({ type: mime, quality: lossy ? Math.min(o.q, 0.8) : 1 });
    }
  }
  // re-encoding an already-optimised file can make it bigger: keep the original bytes then
  let kept = false;
  if (mime === it.file.type && W === it.w && H === it.h && blob.size >= it.file.size && (!target || it.file.size <= target)) { blob = it.file; kept = true; }
  const ext = EXT[mime], base = (o.name || "{name}").replace(/\{name\}/g, slugify(it.name)).replace(/\{w\}/g, W).replace(/\{h\}/g, H).replace(/\{format\}/g, ext).replace(/[\\/:*?"<>|]+/g, "-");
  return { blob, w: W, h: H, mime, kept, name: `${base}.${ext}` };
}
let procT = 0;
function processSoon() { clearTimeout(procT); procT = setTimeout(processAll, 250); }
async function processAll() {
  const my = ++gen; if (!items.length) return renderList();
  $("#imgStatus").textContent = `Processing ${items.length} image${items.length > 1 ? "s" : ""}…`;
  // selected first, so the preview updates quickly
  const order = [...items].sort((a, b) => (b.id === selId) - (a.id === selId));
  for (const it of order) {
    if (my !== gen) return;
    try { const o = await encode(it); if (my !== gen) return; if (it.out?.url) URL.revokeObjectURL(it.out.url); it.out = { ...o, url: URL.createObjectURL(o.blob) }; }
    catch (e) { console.error(e); it.out = { error: e.message || String(e) }; }
    renderCard(it); if (it.id === selId) renderCompare();
    await X.tick();
  }
  const tin = items.reduce((s, i) => s + i.file.size, 0), tout = items.reduce((s, i) => s + (i.out?.blob?.size || 0), 0);
  $("#imgStatus").textContent = `${items.length} image${items.length > 1 ? "s" : ""} · ${X.bytes(tin)} → ${X.bytes(tout)}${tin ? ` · ${tout <= tin ? Math.round((1 - tout / tin) * 100) + "% smaller" : Math.round((tout / tin - 1) * 100) + "% larger"}` : ""}`;
  $("#zipAll").disabled = $("#saveAll").disabled = false;
}
function saving(it) { if (!it.out?.blob) return ""; if (it.out.kept) return `<b class="good">kept — already optimal</b>`; const r = it.out.blob.size / it.file.size; return r <= 1 ? `<b class="good">−${Math.round((1 - r) * 100)}%</b>` : `<b class="bad">+${Math.round((r - 1) * 100)}%</b>`; }
function cardHTML(it) {
  const o = it.out;
  return `<img src="${it.url}" alt="" loading="lazy"><div class="mi"><b title="${it.name.replace(/"/g, "&quot;")}">${it.name.replace(/</g, "&lt;")}</b>
  <small>${it.w}×${it.h} · ${X.bytes(it.file.size)}</small>
  <small>${o?.error ? `<b class="bad">${o.error}</b>` : o ? `→ ${o.w}×${o.h} · ${EXT[o.mime].toUpperCase()} · ${X.bytes(o.blob.size)} ${saving(it)}` : "…"}</small></div>
  <div class="ma"><button class="icon-btn sm" data-dl="${it.id}" aria-label="Download ${it.name}" ${o?.blob ? "" : "disabled"}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4v12m-5-5 5 5 5-5M5 20h14"/></svg></button><button class="icon-btn sm" data-rm="${it.id}" aria-label="Remove ${it.name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
}
function renderCard(it) { const el = $(`#ilist [data-id="${it.id}"]`); if (el) el.innerHTML = cardHTML(it); }
function renderList() {
  $("#imgEmpty").hidden = !!items.length; $("#imgWork").hidden = !items.length;
  $("#ilist").innerHTML = items.map((it) => `<li class="mcard" data-id="${it.id}" aria-selected="${it.id === selId}" tabindex="0">${cardHTML(it)}</li>`).join("");
  $("#imgCount").textContent = items.length ? `${items.length}` : ""; $("#clearAll").hidden = !items.length;
  if (!items.length) { $("#imgStatus").textContent = ""; $("#zipAll").disabled = $("#saveAll").disabled = true; }
  renderCompare();
}
$("#ilist").addEventListener("click", (e) => {
  const dl = e.target.closest("[data-dl]"), rm = e.target.closest("[data-rm]"), card = e.target.closest(".mcard");
  if (dl) { const it = items.find((i) => i.id === +dl.dataset.dl); if (it?.out?.blob) download(it.out.blob, it.out.name); return; }
  if (rm) { const i = items.findIndex((x) => x.id === +rm.dataset.rm); if (i >= 0) { const [it] = items.splice(i, 1); URL.revokeObjectURL(it.url); it.out?.url && URL.revokeObjectURL(it.out.url); it.bmp.close?.(); if (selId === it.id) selId = items[0]?.id ?? null; renderList(); } return; }
  if (card) { selId = +card.dataset.id; $$("#ilist .mcard").forEach((c) => c.setAttribute("aria-selected", String(+c.dataset.id === selId))); renderCompare(); }
});
$("#ilist").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.classList.contains("mcard")) e.target.click(); });
function renderCompare() {
  const it = items.find((i) => i.id === selId), box = $("#cmp");
  if (!it) { box.hidden = true; return; }
  box.hidden = false;
  $("#cmpA").src = it.url; if (it.out?.url) $("#cmpB").src = it.out.url;
  const ar = (it.out?.w || it.w) / (it.out?.h || it.h); box.style.aspectRatio = String(ar); box.style.width = `min(100%, max(240px, calc((100dvh - var(--nav) - 330px) * ${ar.toFixed(4)})))`;
  $("#cmpInfo").textContent = it.out?.blob ? `Original ${it.w}×${it.h} · ${X.bytes(it.file.size)}  ·  Result ${it.out.w}×${it.out.h} · ${X.bytes(it.out.blob.size)}` : "Processing…";
  // the original is shown with the same crop as the result, so the slider compares like with like
  const { crop } = plan(it.w, it.h), [sx, sy, sw, sh] = crop, A = $("#cmpA");
  A.style.width = `${(it.w / sw) * 100}%`; A.style.height = `${(it.h / sh) * 100}%`; A.style.left = `${(-sx / sw) * 100}%`; A.style.top = `${(-sy / sh) * 100}%`;
}
{
  const box = $("#cmp"), set = (x) => box.style.setProperty("--cut", clamp(x, 0, 100) + "%");
  const move = (e) => { const r = box.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
  box.addEventListener("pointerdown", (e) => { box.setPointerCapture(e.pointerId); move(e); box.onpointermove = move; });
  box.addEventListener("pointerup", () => (box.onpointermove = null));
  $("#cmpRange").addEventListener("input", (e) => set(+e.target.value));
}
async function saveAllZip() {
  const files = [], used = new Set();
  for (const it of items) if (it.out?.blob) { let n = it.out.name, k = 2; while (used.has(n)) n = it.out.name.replace(/(\.\w+)$/, `-${k++}$1`); used.add(n); files.push({ name: n, data: new Uint8Array(await it.out.blob.arrayBuffer()) }); }
  if (!files.length) return;
  download(X.makeZip(files), `images-${files.length}.zip`);
}
$("#zipAll").addEventListener("click", saveAllZip);
$("#saveAll").addEventListener("click", async () => { for (const it of items) if (it.out?.blob) { download(it.out.blob, it.out.name); await new Promise((r) => setTimeout(r, 180)); } });
$("#clearAll").addEventListener("click", () => { gen++; for (const it of items) { URL.revokeObjectURL(it.url); it.out?.url && URL.revokeObjectURL(it.out.url); } items.length = 0; selId = null; renderList(); });
$("#socialPack").addEventListener("click", async () => {
  const it = items.find((i) => i.id === selId); if (!it) return toast("Add an image first");
  const btn = $("#socialPack"); btn.disabled = true; const files = [];
  try {
    for (const [k, [label, w, h]] of Object.entries(SOCIAL)) {
      $("#imgStatus").textContent = `Making ${label}…`;
      const fmt = S.img.fmt === "png" || S.img.fmt === "keep" ? "jpg" : S.img.fmt;
      const o = await encode(it, { ...S.img, fmt, target: 0, name: `${slugify(it.name)}-${k}-{w}x{h}` }, { resize: "social", preset: k });
      files.push({ name: o.name, data: new Uint8Array(await o.blob.arrayBuffer()) }); await X.tick();
    }
    download(X.makeZip(files), `${slugify(it.name)}-social-sizes.zip`); $("#imgStatus").textContent = `${files.length} social sizes saved`;
  } finally { btn.disabled = false; }
});

// --- image controls
$("#imgPreset").innerHTML = Object.entries(SOCIAL).map(([k, [l, w, h]]) => `<option value="${k}">${l} · ${w}×${h}</option>`).join("");
const bindI = (id, k, cast = String) => $(id).addEventListener("input", (e) => { S.img[k] = e.target.type === "checkbox" ? e.target.checked : cast(e.target.value); save(); syncImg(); processSoon(); });
bindI("#imgFmt", "fmt"); bindI("#imgQ", "q", Number); bindI("#imgTarget", "target", (v) => Math.max(0, +v || 0)); bindI("#imgResize", "resize");
bindI("#imgLong", "long", (v) => clamp(+v || 1, 16, 16384)); bindI("#imgW", "w", (v) => clamp(+v || 1, 1, 16384)); bindI("#imgH", "h", (v) => clamp(+v || 1, 1, 16384));
bindI("#imgPct", "pct", Number); bindI("#imgPreset", "preset"); bindI("#imgAnchor", "anchor"); bindI("#imgNoUp", "noUp"); bindI("#imgBg", "bg"); bindI("#imgName", "name");
function syncImg() {
  const o = S.img;
  for (const [id, k] of [["#imgFmt", "fmt"], ["#imgQ", "q"], ["#imgResize", "resize"], ["#imgLong", "long"], ["#imgW", "w"], ["#imgH", "h"], ["#imgPct", "pct"], ["#imgPreset", "preset"], ["#imgAnchor", "anchor"], ["#imgBg", "bg"], ["#imgName", "name"]]) { const el = $(id); if (document.activeElement !== el && el.value !== String(o[k])) el.value = String(o[k]); }
  if (document.activeElement !== $("#imgTarget")) $("#imgTarget").value = o.target ? String(o.target) : "";
  $("#imgNoUp").checked = o.noUp; $("#imgQV").textContent = Math.round(o.q * 100); $("#imgPctV").textContent = o.pct + "%";
  const r = o.resize; $("#rLong").hidden = r !== "long"; $("#rWH").hidden = !(r === "width" || r === "height" || r === "exact"); $("#imgW").hidden = r === "height"; $("#imgH").hidden = r === "width";
  $("#rPct").hidden = r !== "pct"; $("#rPreset").hidden = r !== "social"; $("#rAnchor").hidden = !(r === "exact" || r === "social"); $("#rNoUp").hidden = !(r === "long" || r === "width" || r === "height");
  $("#rQ").hidden = o.fmt === "png"; $("#rBg").hidden = !(o.fmt === "jpg"); $("#rTarget").hidden = o.fmt === "png";
}
dropZone($("#imgDrop"), "image/*,.svg,.avif,.heic", () => {});
{ // dropZone only hands over one file; re-wire the hidden input for multiple
  const inp = $("#imgDrop").nextElementSibling; inp.multiple = true;
  inp.addEventListener("change", (e) => { e.stopImmediatePropagation(); addImages(inp.files); inp.value = ""; }, true);
  $("#imgDrop").addEventListener("drop", (e) => { e.preventDefault(); e.stopImmediatePropagation(); $("#imgDrop").classList.remove("over"); addImages(e.dataTransfer.files); }, true);
}
$("#imgAdd").addEventListener("click", () => $("#imgDrop").click());

// ================================================================== VIDEO
let vfile = null, vinfo = null, vurl = null, vctl = null, vbusy = false;
const vid = $("#vplayer");
async function openVideoFile(file) {
  if (vbusy) return toast("Wait for the current export to finish");
  vfile = file; if (vurl) URL.revokeObjectURL(vurl); vurl = URL.createObjectURL(file);
  $("#vidEmpty").hidden = true; $("#vidWork").hidden = false; vid.src = vurl;
  $("#vname").textContent = file.name; $("#vmeta").textContent = "Reading…";
  try {
    const M = await X.mediabunny(), input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
    const vt = await input.getPrimaryVideoTrack(), at = await input.getPrimaryAudioTrack();
    if (!vt) throw new Error("No video track in this file");
    const dur = await input.computeDuration();
    let fps = 30; try { fps = Math.round((await vt.computePacketStats(90)).averagePacketRate) || 30; } catch {}
    vinfo = { w: vt.displayWidth, h: vt.displayHeight, dur, fps, codec: vt.codec, audio: at ? at.codec : null, canDecode: await vt.canDecode() };
    input.dispose?.();
  } catch (e) { vinfo = null; $("#vmeta").textContent = "Couldn’t read this file: " + (e.message || e); return; }
  const i = vinfo;
  $("#vmeta").textContent = `${i.w}×${i.h} · ${i.dur.toFixed(2)}s · ${i.fps} fps · ${(i.codec || "?").toUpperCase()}${i.audio ? " + " + i.audio.toUpperCase() : " · no audio"} · ${X.bytes(file.size)} · ${((file.size * 8) / i.dur / 1e6).toFixed(1)} Mbps`;
  if (!i.canDecode) $("#vmeta").textContent += " — this browser can’t decode it, so only some actions will work";
  for (const id of ["#tA", "#tB"]) { $(id).max = String(i.dur); $(id).step = String(1 / i.fps); }
  $("#tA").value = "0"; $("#tB").value = String(i.dur); syncTrim(); syncVid();
}
const trim = () => { const a = +$("#tA").value, b = +$("#tB").value; return [Math.min(a, b), Math.max(a, b)]; };
function syncTrim() {
  const [a, b] = trim(), f = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
  $("#tAV").textContent = f(a); $("#tBV").textContent = f(b); $("#tLen").textContent = `${(b - a).toFixed(2)}s selected`;
  if (vinfo) { const L = vinfo.dur || 1; $("#tsel").style.left = (a / L) * 100 + "%"; $("#tsel").style.width = ((b - a) / L) * 100 + "%"; }
  estimate();
}
["#tA", "#tB"].forEach((id) => $(id).addEventListener("input", (e) => { syncTrim(); vid.currentTime = +e.target.value; }));
$("#setA").addEventListener("click", () => { $("#tA").value = String(vid.currentTime); syncTrim(); });
$("#setB").addEventListener("click", () => { $("#tB").value = String(vid.currentTime); syncTrim(); });
$("#tReset").addEventListener("click", () => { if (!vinfo) return; $("#tA").value = "0"; $("#tB").value = String(vinfo.dur); syncTrim(); });
vid.addEventListener("timeupdate", () => { const [a, b] = trim(); if (!vid.paused && $("#loopSel").checked && (vid.currentTime >= b || vid.currentTime < a - 0.1)) vid.currentTime = a; });

const ASPECTS = { orig: null, "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "4:3": 4 / 3, "21:9": 21 / 9 };
/** output size and the crop rect in source pixels */
function vplan(maxShort) {
  const { w, h } = vinfo, ar = ASPECTS[S.vid.aspect];
  let cw = w, ch = h; if (ar) { if (w / h > ar) cw = h * ar; else ch = w / ar; }
  const crop = { left: Math.round((w - cw) / 2), top: Math.round((h - ch) / 2), width: Math.round(cw), height: Math.round(ch) };
  let W = cw, H = ch; const short = Math.min(W, H), lim = maxShort ?? (S.vid.res === "orig" ? short : +S.vid.res);
  if (lim < short) { const k = lim / short; W *= k; H *= k; }
  return { W: even(W), H: even(H), crop, cropped: !!ar };
}
function estimate() {
  if (!vinfo) return; const [a, b] = trim(), d = b - a, v = S.vid, { W, H } = vplan();
  let txt = "";
  if (v.action === "compress") {
    const q = { VERY_HIGH: 0.2, HIGH: 0.13, MEDIUM: 0.085, LOW: 0.055, VERY_LOW: 0.035 }[v.quality], fps = v.fps === "orig" ? vinfo.fps : +v.fps;
    const vb = v.targetMB ? Math.max(150e3, (v.targetMB * 8e6) / d - (v.audio === "keep" && vinfo.audio ? 128e3 : 0)) : W * H * fps * q * (v.fmt === "webm" ? 0.8 : 1);
    const ab = v.audio === "keep" && vinfo.audio ? 128e3 : 0;
    txt = `${W}×${H} · about ${X.bytes(((vb + ab) * d) / 8)}${v.targetMB ? " (aiming for " + v.targetMB + " MB)" : ""}`;
  } else if (v.action === "gif") { const gh = Math.round((v.gifW * H) / W); txt = `${v.gifW}×${gh} · ${Math.round(d * v.gifFps)} frames`; }
  else if (v.action === "frames") txt = `${Math.max(1, Math.floor(d / v.every) + 1)} frames at ${vplan(Infinity).W}×${vplan(Infinity).H}`;
  else txt = vinfo.audio ? `${d.toFixed(1)}s of ${vinfo.audio.toUpperCase()} audio` : "This video has no audio track";
  $("#vEst").textContent = txt;
}
const bindV = (id, k, cast = String) => $(id).addEventListener("input", (e) => { S.vid[k] = cast(e.target.value); save(); syncVid(); });
bindV("#vFmt", "fmt"); bindV("#vRes", "res"); bindV("#vAspect", "aspect"); bindV("#vQuality", "quality"); bindV("#vTarget", "targetMB", (v) => Math.max(0, +v || 0)); bindV("#vFps", "fps"); bindV("#vAudio", "audio");
bindV("#gW", "gifW", Number); bindV("#gFps", "gifFps", Number); bindV("#fEvery", "every", (v) => Math.max(0.04, +v || 1)); bindV("#fFmt", "frameFmt"); bindV("#aFmt", "audioFmt");
$$("#vAct button").forEach((b) => b.addEventListener("click", () => { S.vid.action = b.dataset.act; save(); syncVid(); }));
function syncVid() {
  const v = S.vid;
  for (const [id, k] of [["#vFmt", "fmt"], ["#vRes", "res"], ["#vAspect", "aspect"], ["#vQuality", "quality"], ["#vFps", "fps"], ["#vAudio", "audio"], ["#gW", "gifW"], ["#gFps", "gifFps"], ["#fEvery", "every"], ["#fFmt", "frameFmt"], ["#aFmt", "audioFmt"]]) { const el = $(id); if (document.activeElement !== el && el.value !== String(v[k])) el.value = String(v[k]); }
  if (document.activeElement !== $("#vTarget")) $("#vTarget").value = v.targetMB ? String(v.targetMB) : "";
  $$("#vAct button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.act === v.action)));
  $$("[data-act-show]").forEach((el) => (el.hidden = !el.dataset.actShow.split(" ").includes(v.action)));
  $("#vQualityRow").hidden = v.action !== "compress" || !!v.targetMB;
  $("#vGo").textContent = { compress: "Compress & save", gif: "Make GIF", frames: "Save frames (ZIP)", audio: "Save audio" }[v.action];
  estimate();
}
function vprog(p, m) { $("#vbar").hidden = p == null; if (p != null) $("#vbar i").style.width = (clamp(p, 0, 1) * 100).toFixed(1) + "%"; if (m != null) $("#vMsg").textContent = m; }
async function runVideo(action = S.vid.action) {
  if (!vinfo || vbusy) return; vbusy = true; vctl = new AbortController();
  $("#vGo").disabled = true; $("#vCancel").hidden = false; const t0 = performance.now();
  const [a, b] = trim(), d = Math.max(0.05, b - a), base = slugify(vfile.name), v = S.vid;
  try {
    let blob, name;
    if (action === "compress" || action === "audio") {
      const M = await X.mediabunny(), input = new M.Input({ source: new M.BlobSource(vfile), formats: M.ALL_FORMATS });
      let format, video, audio, ext;
      if (action === "compress") {
        const { W, H, crop, cropped } = vplan(), fps = v.fps === "orig" ? undefined : +v.fps;
        const ab = 128e3, bitrate = v.targetMB ? Math.max(150e3, Math.round((v.targetMB * 8e6) / d - (v.audio === "keep" && vinfo.audio ? ab : 0))) : M["QUALITY_" + v.quality];
        format = v.fmt === "webm" ? new M.WebMOutputFormat() : new M.Mp4OutputFormat({ fastStart: "in-memory" }); ext = v.fmt;
        video = { width: W, height: H, fit: "fill", bitrate, forceTranscode: true, ...(cropped ? { crop } : {}), ...(fps ? { frameRate: fps } : {}), codec: v.fmt === "webm" ? "vp9" : "avc" };
        if (v.fmt === "webm" && !(await M.canEncodeVideo("vp9", { width: W, height: H }))) video.codec = "vp8";
        if (v.fmt === "mp4" && !(await M.canEncodeVideo("avc", { width: W, height: H }))) throw new Error(`This browser can’t encode H.264 at ${W}×${H} — try WebM or a smaller size`);
        audio = v.audio === "mute" ? { discard: true } : { bitrate: v.targetMB ? ab : M.QUALITY_HIGH };
      } else {
        if (!vinfo.audio) throw new Error("This video has no audio track");
        const f = v.audioFmt; ext = f === "wav" ? "wav" : f === "m4a" ? "m4a" : "ogg";
        format = f === "wav" ? new M.WavOutputFormat() : f === "m4a" ? new M.Mp4OutputFormat() : new M.OggOutputFormat();
        video = { discard: true }; audio = f === "wav" ? {} : { bitrate: M.QUALITY_HIGH, codec: f === "m4a" ? "aac" : "opus" };
        if (f === "m4a" && !(await M.canEncodeAudio("aac"))) throw new Error("This browser can’t encode AAC — choose WAV or Opus");
      }
      const output = new M.Output({ format, target: new M.BufferTarget() });
      const conv = await M.Conversion.init({ input, output, video, audio, trim: { start: a, end: b } });
      if (!conv.isValid) throw new Error("Can’t convert: " + (conv.discardedTracks.map((t) => `${t.track.type} track ${t.reason.replace(/_/g, " ")}`).join(", ") || "no usable tracks"));
      const dropped = conv.discardedTracks.filter((t) => t.reason !== "discarded_by_user");
      conv.onProgress = (p) => vprog(p); vctl.signal.addEventListener("abort", () => conv.cancel());
      vprog(0, action === "compress" ? `Encoding ${video.width}×${video.height}…` : "Extracting audio…");
      await conv.execute(); input.dispose?.();
      blob = new Blob([output.target.buffer], { type: output.format.mimeType }); name = `${base}${action === "compress" ? `-${video.width}x${video.height}` : ""}.${ext}`;
      if (dropped.length) toast(`Saved without the ${dropped.map((t) => t.track.type).join(" and ")} track (not supported here)`);
    } else {
      const src = await X.openVideo(vfile);
      try {
        if (action === "gif") {
          const { W, H, crop } = vplan(Infinity), gw = Math.min(v.gifW, W), gh = even((gw * H) / W), fps = v.gifFps, N = Math.max(1, Math.round(d * fps));
          const c = document.createElement("canvas"); c.width = gw; c.height = gh; const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high";
          vprog(0, `Encoding ${N} GIF frames…`);
          blob = await X.encodeGIF({ canvas: c, fps, frames: N, signal: vctl.signal, onProgress: (p) => vprog(p), draw: async (i) => { const f = await src.frameAt(a + i / fps); g.fillStyle = "#000"; g.fillRect(0, 0, gw, gh); if (f) g.drawImage(f, crop.left, crop.top, crop.width, crop.height, 0, 0, gw, gh); } });
          name = `${base}-${gw}x${gh}-${fps}fps.gif`;
        } else {
          const { crop } = vplan(Infinity), times = []; for (let t = a; t <= b + 1e-6 && times.length < 2000; t += v.every) times.push(Math.min(t, Math.max(0, vinfo.dur - 1e-3)));
          const c = document.createElement("canvas"); c.width = crop.width; c.height = crop.height; const g = c.getContext("2d"), files = [];
          const mime = v.frameFmt === "jpg" ? "image/jpeg" : v.frameFmt === "webp" ? "image/webp" : "image/png", ext = EXT[mime];
          for (let i = 0; i < times.length; i++) {
            if (vctl.signal.aborted) throw new DOMException("Cancelled", "AbortError");
            const f = await src.frameAt(times[i]); g.clearRect(0, 0, c.width, c.height); if (f) g.drawImage(f, crop.left, crop.top, crop.width, crop.height, 0, 0, c.width, c.height);
            files.push({ name: `${base}-${String(i + 1).padStart(4, "0")}-${times[i].toFixed(2)}s.${ext}`, data: new Uint8Array(await (await X.canvasBlob(c, mime, 0.92)).arrayBuffer()) });
            vprog((i + 1) / times.length, `Frame ${i + 1} of ${times.length}…`); if (i % 3 === 2) await X.tick();
          }
          blob = X.makeZip(files); name = `${base}-${files.length}-frames.zip`;
        }
      } finally { src.dispose(); }
    }
    download(blob, name);
    const pct = action === "compress" ? ` · ${blob.size <= vfile.size ? Math.round((1 - blob.size / vfile.size) * 100) + "% smaller" : Math.round((blob.size / vfile.size - 1) * 100) + "% larger"} than the original` : "";
    vprog(1, `Saved ${name} · ${X.bytes(blob.size)}${pct} · ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    if (e.name === "AbortError" || e.name === "ConversionCanceledError" || /cancel/i.test(e.message)) vprog(null, "Cancelled");
    else { console.error(e); vprog(null, "Couldn’t finish: " + (e.message || e)); }
  } finally { vbusy = false; vctl = null; $("#vGo").disabled = false; $("#vCancel").hidden = true; }
}
$("#vGo").addEventListener("click", () => runVideo());
$("#vCancel").addEventListener("click", () => vctl?.abort());
$("#grabFrame").addEventListener("click", async () => {
  if (!vfile) return; const src = await X.openVideo(vfile);
  try { const f = await src.frameAt(vid.currentTime); const c = document.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d").drawImage(f, 0, 0, c.width, c.height);
    download(await X.canvasBlob(c, "image/png"), `${slugify(vfile.name)}-${vid.currentTime.toFixed(2)}s.png`); toast("Frame saved as PNG"); } finally { src.dispose(); }
});
dropZone($("#vidDrop"), "video/*,.mp4,.mov,.webm,.mkv,.m4v", (f) => openVideoFile(f));
$("#vidAdd").addEventListener("click", () => $("#vidDrop").click());

// ================================================================== drop anywhere, paste, keys
const stage = $("#mstage");
["dragenter", "dragover"].forEach((t) => stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => stage.addEventListener(t, (e) => { e.preventDefault(); stage.classList.remove("over"); }));
stage.addEventListener("drop", (e) => { if (!e.target.closest?.(".drop")) routeFiles(e.dataTransfer?.files || []); });
function routeFiles(files) {
  const fs = [...files], v = fs.find((f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
  if (v) { setMode("video"); openVideoFile(v); return; }
  if (fs.length) { setMode("image"); addImages(fs); }
}
addEventListener("paste", (e) => { const fs = [...(e.clipboardData?.items || [])].filter((i) => i.kind === "file").map((i) => i.getAsFile()).filter(Boolean); if (fs.length) { e.preventDefault(); routeFiles(fs.map((f, i) => (f.name && f.name !== "image.png" ? f : new File([f], `pasted-${Date.now()}-${i}.${(f.type.split("/")[1] || "png").replace("jpeg", "jpg")}`, { type: f.type })))); } });
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "1") setMode("image"); else if (e.key === "2") setMode("video");
  else if ((e.key === "s" || e.key === "S") && S.mode === "image" && items.length) saveAllZip();
  else if (S.mode === "video" && vinfo && (e.key === "i" || e.key === "I")) $("#setA").click();
  else if (S.mode === "video" && vinfo && (e.key === "o" || e.key === "O")) $("#setB").click();
});
shortcut("1 / 2", "Images / Video"); shortcut("S", "Save all images as ZIP"); shortcut("I / O", "Set video in / out point"); shortcut("⌘V", "Paste images or a video");
command({ t: "Compress images", i: "▤", k: "image optimize webp avif jpg resize batch", run: () => setMode("image") });
command({ t: "Compress or trim a video", i: "▶", k: "video mp4 webm trim gif frames audio", run: () => setMode("video") });

setMode(new URLSearchParams(location.search).get("mode") === "video" ? "video" : S.mode);
syncImg(); syncVid(); renderList();
