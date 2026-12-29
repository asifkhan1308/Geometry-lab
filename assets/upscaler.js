// Image Upscaler — eternldraft. Real-ESRGAN compact models (BSD-3-Clause), converted to ONNX and run on the visitor's
// own device: WebGL on the GPU where there is a real one, WebAssembly on the CPU otherwise. Nothing is uploaded.
// The picture is cut into overlapping 160 px tiles, each tile is upscaled 4× and its centre written into the result,
// so memory stays small and the result appears as it is made.
const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-up-v1", SLOW = "ed-up-gpuslow";
const MODELS = {
  photo: { file: "photo.onnx", name: "Photo", note: "Natural detail for photos, portraits and product shots.", slow: 3.2 },
  smooth: { file: "photo-smooth.onnx", name: "Smooth", note: "Stronger clean-up for noisy, blurry or heavily compressed JPEGs and old scans.", slow: 3.2 },
  art: { file: "art.onnx", name: "Art", note: "Illustrations, anime, line art, logos and screenshots: crisp flat edges. About twice as fast.", slow: 1.8 },
};
const TILE = 160, PAD = 16, CORE = TILE - 2 * PAD, UP = 4, MAX_IN = 2048;
const DEF = { model: "photo", scale: 4, strength: 100, engine: "auto", fmt: "png", view: "wipe" };
let S = { ...DEF }; try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
if (!MODELS[S.model]) S.model = "photo";
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// ================================================================== engines
const GPU = (() => { try { const c = document.createElement("canvas"), g = c.getContext("webgl2"); if (!g) return { ok: false, label: "no WebGL 2" };
  const d = g.getExtension("WEBGL_debug_renderer_info"), r = String(d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER));
  const soft = /swiftshader|llvmpipe|software|basic render|softpipe/i.test(r), float = !!g.getExtension("EXT_color_buffer_float"); g.getExtension("WEBGL_lose_context")?.loseContext();
  return { ok: !soft && float, soft, label: r.replace(/^ANGLE \(|\)$/g, "").split(",").slice(0, 2).join(",").trim() || "GPU" }; } catch { return { ok: false, label: "unavailable" }; } })();
let THREADS = 1;
// threads need cross-origin isolation AND the runtime's worker script served with an embedder policy; check before relying on it,
// because a worker that can't start would otherwise stall the runtime instead of failing
const threadsReady = (async () => { if (!self.crossOriginIsolated) return;
  try { const r = await fetch("/vendor/onnxruntime/ort-wasm-simd-threaded.mjs", { method: "HEAD" }); if (r.ok && r.headers.get("cross-origin-embedder-policy")) THREADS = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)); } catch {} })();
const LIB = {}, SESS = {};
const lib = (ep) => (LIB[ep] ??= threadsReady.then(() => import(ep === "gpu" ? "/vendor/onnxruntime/ort.webgl.min.mjs" : "/vendor/onnxruntime/ort.wasm.min.mjs").then((o) => {
  if (ep === "cpu") { o.env.wasm.wasmPaths = "/vendor/onnxruntime/"; o.env.wasm.numThreads = THREADS; o.env.wasm.proxy = THREADS === 1; } return o; })));
const session = (ep, m) => (SESS[ep + m] ??= lib(ep).then((o) => o.InferenceSession.create("/vendor/models/upscale/" + MODELS[m].file, { executionProviders: [ep === "gpu" ? "webgl" : "wasm"] }))
  .catch((e) => { delete SESS[ep + m]; throw e; }));
let gpuSlow = false; try { gpuSlow = localStorage.getItem(SLOW) === "1"; } catch {}
const engineFor = () => (S.engine === "cpu" ? "cpu" : S.engine === "gpu" ? "gpu" : GPU.ok && !gpuSlow ? "gpu" : "cpu");
const SPEED = { ep: null, t: 0 };
let LOCK = Promise.resolve();                      // one inference at a time, even while a cancelled tile is still finishing
const locked = (fn) => { const p = LOCK.then(fn, fn); LOCK = p.catch(() => {}); return p; };                  // last measured seconds per tile, for the note and time estimates

// ================================================================== files + queue
/** f: { id, name, url, bmp, W, H, px, alpha, ai, model, done, total, state: queued|busy|done|err, err } */
let FILES = [], cur = null, seq = 0, job = null;
async function add(file) {
  if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) return toast(`${file.name} isn’t an image`);
  let bmp; try { bmp = await createImageBitmap(file); } catch { return toast(`Can’t read ${file.name}`); }
  let W = bmp.width, H = bmp.height;
  if (Math.max(W, H) > MAX_IN) { const k = MAX_IN / Math.max(W, H); W = Math.round(W * k); H = Math.round(H * k); toast(`${file.name} is large — upscaling from ${W} × ${H}`); }
  const c = canvas(W, H), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bmp, 0, 0, W, H); const px = x.getImageData(0, 0, W, H).data;
  let alpha = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { alpha = true; break; }
  const f = { id: ++seq, name: file.name, url: URL.createObjectURL(file), src: c, W, H, px, alpha, ai: null, model: null, done: 0, total: tiles(W, H).length, state: "queued" };
  bmp.close?.(); FILES.push(f); if (!cur) cur = f; renderList(); show(); pump();
}
function tiles(W, H) { const t = []; for (let y = 0; y < H; y += CORE) for (let x = 0; x < W; x += CORE) t.push([x, y, Math.min(CORE, W - x), Math.min(CORE, H - y)]); return t; }
const needs = (f) => f.state !== "err" && f.state !== "stopped" && (f.model !== S.model || f.state !== "done");
async function pump() {
  if (job) return;
  const f = (cur && needs(cur) ? cur : null) || FILES.find(needs); if (!f) { busy(cur); renderList(); return; }
  job = { f, cancel: false }; const my = job;
  try { await upscale(f, my); } catch (e) { if (!my.cancel) { f.state = "err"; f.err = e.message || String(e); console.warn(e); toast("Couldn’t upscale " + f.name + ": " + f.err); } }
  if (job === my) job = null; renderList(); if (f === cur) show(); pump();
}
const cancelJob = () => { if (job) { job.cancel = true; if (job.f.state === "busy") job.f.state = "queued"; job = null; } };

async function upscale(f, my) {
  const model = S.model, list = tiles(f.W, f.H); let ep = engineFor();
  f.state = "busy"; f.model = model; f.done = 0; f.total = list.length;
  if (!f.ai || f.ai.width !== f.W * UP) { f.ai = canvas(f.W * UP, f.H * UP); f.ai.className = "upafter-c"; }
  const ax = f.ai.getContext("2d"); ax.clearRect(0, 0, f.ai.width, f.ai.height);
  let a4 = null; if (f.alpha) { const c = canvas(f.W * UP, f.H * UP), x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high"; x.drawImage(f.src, 0, 0, c.width, c.height); a4 = x; }
  if (f === cur) show();
  busy(f, "Loading the AI…");
  let sess; try { sess = await session(ep, model); } catch (e) { if (ep === "gpu") { ep = "cpu"; sess = await session(ep, model); } else throw e; }
  let o = await lib(ep); const t0 = performance.now(); let times = [];
  const inp = new Float32Array(3 * TILE * TILE), P = TILE * TILE, px = f.px, W = f.W, H = f.H;
  for (let i = 0; i < list.length; i++) {
    if (my.cancel) throw new Error("cancelled");
    const [x0, y0, w, h] = list[i];
    for (let ty = 0; ty < TILE; ty++) { const sy = Math.min(H - 1, Math.max(0, y0 - PAD + ty));
      for (let tx = 0; tx < TILE; tx++) { const sx = Math.min(W - 1, Math.max(0, x0 - PAD + tx)), p = (sy * W + sx) * 4, j = ty * TILE + tx;
        inp[j] = px[p] / 255; inp[P + j] = px[p + 1] / 255; inp[2 * P + j] = px[p + 2] / 255; } }
    const ts = performance.now(); let out;
    try { const r = await locked(() => sess.run({ input: new o.Tensor("float32", inp.slice(), [1, 3, TILE, TILE]) })); out = r.output.data;
      if (ep === "gpu" && i === 0 && !(Number.isFinite(out[0]) && Number.isFinite(out[out.length >> 1]))) throw new Error("GPU returned no data"); }
    catch (e) { if (ep !== "gpu") throw e; console.warn("GPU failed, using CPU", e); ep = "cpu"; o = await lib(ep); sess = await session(ep, model); i--; continue; }
    const dt = (performance.now() - ts) / 1000; times.push(dt);
    // auto: a GPU that is slower than a typical CPU (integrated or software) hands over to the CPU, and we remember that
    if (S.engine === "auto" && ep === "gpu" && times.length === 3 && (times[1] + times[2]) / 2 > MODELS[model].slow) {
      gpuSlow = true; try { localStorage.setItem(SLOW, "1"); } catch {} ep = "cpu"; o = await lib(ep); sess = await session(ep, model); times = []; toast("The CPU is faster on this device — switched");
    }
    if (my.cancel) throw new Error("cancelled");
    const OW = w * UP, OH = h * UP, S4 = TILE * UP, Q = S4 * S4, img = new ImageData(OW, OH), d = img.data;
    const al = a4 ? a4.getImageData(x0 * UP, y0 * UP, OW, OH).data : null;
    for (let oy = 0; oy < OH; oy++) { const row = (PAD * UP + oy) * S4 + PAD * UP;
      for (let ox = 0; ox < OW; ox++) { const s = row + ox, q = (oy * OW + ox) * 4, r = out[s], g = out[Q + s], b = out[2 * Q + s];
        d[q] = r <= 0 ? 0 : r >= 1 ? 255 : r * 255 + 0.5; d[q + 1] = g <= 0 ? 0 : g >= 1 ? 255 : g * 255 + 0.5; d[q + 2] = b <= 0 ? 0 : b >= 1 ? 255 : b * 255 + 0.5; d[q + 3] = al ? al[q + 3] : 255; } }
    ax.putImageData(img, x0 * UP, y0 * UP);
    f.done = i + 1; SPEED.ep = ep; SPEED.t = times.length ? times.reduce((a, b) => a + b, 0) / times.length : dt;
    const left = (list.length - f.done) * SPEED.t;
    busy(f, `Upscaling · ${Math.round((f.done / f.total) * 100)}%${f.done < f.total && left > 2 ? " · about " + fmtT(left) + " left" : ""}`); progressRow(f); engineNote();
    await new Promise((r) => setTimeout(r, 0));
  }
  f.state = "done"; f.secs = (performance.now() - t0) / 1000;
}
const fmtT = (s) => (s < 60 ? Math.round(s) + " s" : Math.floor(s / 60) + " min " + String(Math.round(s % 60)).padStart(2, "0") + " s");

// ================================================================== result
const outSize = (f) => [Math.round(f.W * S.scale), Math.round(f.H * S.scale)];
function finalCanvas(f) {
  const [w, h] = outSize(f), c = canvas(w, h), x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
  if (S.fmt === "jpg") { x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); }
  if (S.strength < 100) { x.drawImage(f.src, 0, 0, w, h); x.globalAlpha = S.strength / 100; }
  x.drawImage(f.ai, 0, 0, w, h); return c;
}
const MIME = { png: "image/png", webp: "image/webp", jpg: "image/jpeg" };
const blobOf = (f) => new Promise((r) => finalCanvas(f).toBlob(r, MIME[S.fmt], 0.92));
const outName = (f) => `${f.name.replace(/\.[^.]+$/, "")}-${S.scale}x.${S.fmt}`;
const ready = (f) => f && f.state === "done" && f.model === S.model;

// ================================================================== viewer: slider / before / after, zoom + pan
const Z = { z: 1, x: 0, y: 0 };
function layout() {
  const f = cur, box = $("#viewBox"); if (!f) return;
  const BW = box.clientWidth, BH = box.clientHeight, fit = Math.min((BW - 32) / f.W, (BH - 32) / f.H, outSize(f)[0] / f.W), k = fit * Z.z, w = f.W * k, h = f.H * k;
  const mx = Math.max(0, (w - BW) / 2), my = Math.max(0, (h - BH) / 2); Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
  const css = `left:${(BW - w) / 2 + Z.x}px;top:${(BH - h) / 2 + Z.y}px;width:${w}px;height:${h}px`;
  $("#before").style.cssText = css; if (f.ai) f.ai.style.cssText = css + `;opacity:${S.strength / 100}`;
  const [ow] = outSize(f), one = ow / (f.W * fit);            // the zoom at which one output pixel is one screen pixel
  $("#zoomV").textContent = Z.z === 1 && one > 1.001 ? "Fit" : Math.round((k * f.W / ow) * 100) + "%"; $("#zoomOut").disabled = Z.z <= 1; $("#zoomIn").disabled = Z.z >= Math.max(one * 4, 4);
  $("#oneBtn").dataset.z = String(one); box.classList.toggle("zoomed", Z.z > 1);
}
function setZoom(z) { const f = cur; if (!f) return; const max = Math.max(4, +$("#oneBtn").dataset.z * 4 || 4); Z.z = Math.max(1, Math.min(max, z)); if (Z.z === 1) Z.x = Z.y = 0; layout(); }
const setCut = (p) => { p = Math.max(0, Math.min(100, p)); $("#viewBox").style.setProperty("--cut", p + "%"); $("#cut").value = String(Math.round(p)); };
function setView(v) { S.view = v; save(); $("#viewBox").dataset.view = v; $$("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v))); $("#cutRow").hidden = v !== "wipe"; }
{ const box = $("#viewBox"); let drag = null;
  const cutAt = (e) => { const r = box.getBoundingClientRect(); setCut(((e.clientX - r.left) / r.width) * 100); };
  box.addEventListener("pointerdown", (e) => { if (!cur || e.target.closest(".upbusy")) return; drag = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y }; box.setPointerCapture(e.pointerId); if (Z.z === 1 && S.view === "wipe") cutAt(e); });
  box.addEventListener("pointermove", (e) => { if (!drag) return; if (Z.z > 1) { Z.x = drag.zx + e.clientX - drag.x; Z.y = drag.zy + e.clientY - drag.y; layout(); } else if (S.view === "wipe") cutAt(e); });
  const end = () => (drag = null); box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  box.addEventListener("dblclick", (e) => !e.target.closest(".upbusy") && setZoom(Z.z === 1 ? +$("#oneBtn").dataset.z : 1));
  box.addEventListener("wheel", (e) => { if (!cur || !(e.ctrlKey || e.metaKey || Z.z > 1)) return; e.preventDefault(); setZoom(Z.z * (e.deltaY < 0 ? 1.25 : 0.8)); }, { passive: false });
  new ResizeObserver(() => layout()).observe(box); }
$("#cut").addEventListener("input", (e) => setCut(+e.target.value));
$$("#views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.v)));
$("#zoomIn").addEventListener("click", () => setZoom(Z.z * 2)); $("#zoomOut").addEventListener("click", () => setZoom(Z.z / 2));
$("#oneBtn").addEventListener("click", () => setZoom(+$("#oneBtn").dataset.z));

function show() {
  const f = cur; $("#empty").hidden = !!FILES.length; $("#work").hidden = !FILES.length; if (!f) return;
  $("#before").src = f.url; $("#before").alt = "Original: " + f.name;
  const slot = $("#afterSlot"); if (slot.firstChild !== f.ai) { slot.replaceChildren(); if (f.ai) slot.append(f.ai); }
  if (f.ai) { f.ai.setAttribute("role", "img"); f.ai.setAttribute("aria-label", "Upscaled: " + f.name); }
  const [w, h] = outSize(f); $("#dims").textContent = `${f.W} × ${f.H} → ${w} × ${h} px`; $("#outDims").textContent = `${w} × ${h} px`;
  $("#dlBtn").textContent = "Download " + S.fmt.toUpperCase(); $("#dlBtn").disabled = $("#copyBtn").disabled = !ready(f);
  $("#check").className = "badge" + (f.state === "err" ? " bad" : ready(f) ? " good" : "");
  $("#check").textContent = f.state === "err" ? "Failed" : ready(f) ? `${MODELS[f.model].name} model · ${fmtT(f.secs || 0)}` : "";
  busy(f); layout(); engineNote();
}
function busy(f, text) {
  const on = !!f && f === cur && !ready(f) && f.state !== "err";
  $("#busy").hidden = !on; if (!on) return;
  const stopped = f.state === "stopped", running = job?.f === f;
  $("#busyT").textContent = text || (stopped ? "Stopped" : running ? $("#busyT").textContent || "Starting…" : "Waiting for the images before it…");
  $("#bar").value = f.total && f.model === S.model ? f.done / f.total : 0; $("#cancelBtn").textContent = stopped ? "Resume" : "Stop";
}

// ================================================================== list
function renderList() {
  $("#empty").hidden = !!FILES.length; $("#work").hidden = !FILES.length; $("#batch").hidden = FILES.length < 2;
  $("#total").textContent = FILES.length ? `${FILES.length} image${FILES.length > 1 ? "s" : ""} · ${FILES.filter(ready).length} done` : "";
  $("#flist").innerHTML = FILES.map((f) => `<li data-id="${f.id}"${f === cur ? ' aria-current="true"' : ""}><img alt="" src="${f.url}"><span class="nm">${f.name.replace(/[<&"]/g, "")}</span>
    <span class="sz" data-st>${status(f)}</span><button class="icon-btn" data-rm aria-label="Remove ${f.name.replace(/[<&"]/g, "")}">✕</button></li>`).join("");
  $$("#flist li").forEach((li) => li.addEventListener("click", (e) => { const f = FILES.find((x) => x.id === +li.dataset.id); if (!f) return;
    if (e.target.closest("[data-rm]")) { if (job?.f === f) cancelJob(); FILES = FILES.filter((x) => x !== f); URL.revokeObjectURL(f.url); if (f.ai) f.ai.width = 0; if (cur === f) cur = FILES[0] || null; renderList(); show(); pump(); return; }
    cur = f; Z.z = 1; Z.x = Z.y = 0; renderList(); show(); if (!job) pump(); }));
}
const status = (f) => f.state === "err" ? `<em class="bad">Error</em>` : f.state === "stopped" ? "Stopped" : f.state === "busy" ? `${Math.round((f.done / f.total) * 100)}%` : ready(f) ? `${f.W * S.scale} × ${f.H * S.scale}` : "Queued";
const progressRow = (f) => { const el = $(`#flist li[data-id="${f.id}"] [data-st]`); if (el) el.innerHTML = status(f); };
function engineNote() {
  const ep = SPEED.ep || engineFor();
  $("#engineNote").textContent = (ep === "gpu" ? `GPU · ${GPU.label}` : `CPU · ${THREADS} thread${THREADS > 1 ? "s" : ""}`) + (SPEED.t ? ` · ${SPEED.t.toFixed(SPEED.t < 1 ? 2 : 1)} s per tile` : "")
    + (S.engine === "auto" && !GPU.ok ? ` — ${GPU.soft ? "only a software GPU here" : "no usable GPU"}` : S.engine === "auto" && gpuSlow ? " — the CPU was faster here" : "");
}

// ================================================================== controls
$("#models").innerHTML = Object.entries(MODELS).map(([k, m]) => `<button data-v="${k}">${m.name}</button>`).join("");
$$("#models button").forEach((b) => b.addEventListener("click", () => { if (S.model === b.dataset.v) return; S.model = b.dataset.v; save(); sync(); cancelJob(); FILES.forEach((x) => { if (x.state === "stopped" || x.state === "err") x.state = "queued"; }); renderList(); show(); pump(); }));
$$("#scales button").forEach((b) => b.addEventListener("click", () => { S.scale = +b.dataset.v; save(); sync(); renderList(); show(); }));
$$("#engines button").forEach((b) => b.addEventListener("click", () => { S.engine = b.dataset.v; save(); if (b.dataset.v !== "cpu") { gpuSlow = false; try { localStorage.removeItem(SLOW); } catch {} }
  SPEED.t = 0; SPEED.ep = null; sync(); if (job) { const f = job.f; cancelJob(); f.state = "queued"; pump(); } }));
$("#strength").addEventListener("input", (e) => { S.strength = +e.target.value; $("#strengthV").textContent = S.strength + "%"; save(); layout(); });
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); show(); });
function sync() {
  $$("#models button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.model))); $("#modelNote").textContent = MODELS[S.model].note;
  $$("#scales button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.v === S.scale)));
  $$("#engines button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.engine))); $$('#engines [data-v="gpu"]').forEach((b) => (b.disabled = !GPU.ok && !GPU.soft));
  $("#strength").value = String(S.strength); $("#strengthV").textContent = S.strength + "%"; $("#fmt").value = S.fmt; engineNote();
}

// input
const readFiles = async (list) => { for (const f of list) await add(f); };
$("#drop").addEventListener("click", () => $("#fileIn").click()); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fileIn").click(); } });
$("#openBtn").addEventListener("click", () => $("#fileIn").click()); $("#addMore").addEventListener("click", () => $("#fileIn").click());
$("#fileIn").addEventListener("change", async (e) => { await readFiles([...e.target.files]); e.target.value = ""; });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", async (e) => { const fs = [...(e.dataTransfer?.files || [])]; document.body.classList.remove("svg-over"); if (!fs.length) return; e.preventDefault(); await readFiles(fs); });
addEventListener("paste", async (e) => { if (e.target.closest?.("input,textarea")) return; const fs = [...(e.clipboardData?.files || [])].filter((f) => /^image\//.test(f.type)); if (fs.length) { e.preventDefault(); await readFiles(fs.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `pasted-${i + 1}.png`, { type: f.type }))); } });
$("#sample").addEventListener("click", async () => {
  const im = new Image(); im.src = "/assets/portrait-sm.webp"; await im.decode(); const c = canvas(240, 320); c.getContext("2d").drawImage(im, 0, 0, 240, 320);
  const b = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.7)); await add(new File([b], "small-portrait.jpg", { type: "image/jpeg" }));
});
$("#clearAll").addEventListener("click", () => { cancelJob(); for (const f of FILES) { URL.revokeObjectURL(f.url); if (f.ai) f.ai.width = 0; } FILES = []; cur = null; renderList(); show(); });
$("#cancelBtn").addEventListener("click", () => {
  if (cur?.state === "stopped") { FILES.forEach((x) => { if (x.state === "stopped") x.state = "queued"; }); renderList(); show(); pump(); return; }
  cancelJob(); FILES.forEach((x) => { if (needs(x)) x.state = "stopped"; }); renderList(); show(); });

// output
$("#dlBtn").addEventListener("click", async () => { if (!ready(cur)) return; download(await blobOf(cur), outName(cur)); });
$("#copyBtn").addEventListener("click", async () => { if (!ready(cur)) return; const f = cur;
  try { await navigator.clipboard.write([new ClipboardItem({ "image/png": new Promise((r) => { const s = S.fmt; S.fmt = "png"; const c = finalCanvas(f); S.fmt = s; c.toBlob(r, "image/png"); }) })]); toast("Copied — paste it into Figma, Photoshop or a doc"); }
  catch { toast("Your browser blocked image copy — use Download"); } });
$("#zipBtn").addEventListener("click", async () => {
  if (FILES.some(needs)) { toast("Still upscaling — the ZIP starts when every image is done"); await new Promise((r) => { const t = setInterval(() => { if (!FILES.some(needs)) { clearInterval(t); r(); } }, 400); }); }
  const X = await import("/assets/kit/export.js"), files = [], names = new Set();
  for (const f of FILES.filter(ready)) { let n = outName(f), i = 2; while (names.has(n)) n = n.replace(/(\.[^.]+)$/, `-${i++}$1`); names.add(n); files.push({ name: n, data: new Uint8Array(await (await blobOf(f)).arrayBuffer()) }); }
  if (files.length) download(X.makeZip(files), `upscaled-${S.scale}x.zip`);
});

// keys
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  const k = e.key;
  if (k === "o" || k === "O") $("#fileIn").click();
  else if ((k === "c" || k === "C") && ready(cur)) $("#copyBtn").click();
  else if (k === "v" || k === "V") setView({ wipe: "before", before: "after", after: "wipe" }[S.view] || "wipe");
  else if (k === "+" || k === "=") setZoom(Z.z * 2); else if (k === "-" || k === "_") setZoom(Z.z / 2); else if (k === "0") setZoom(1); else if (k === "1") setZoom(+$("#oneBtn").dataset.z);
  else if (k === "Escape" && job) { cancelJob(); FILES.forEach((x) => { if (needs(x)) x.state = "stopped"; }); renderList(); show(); }
  else if ((k === "ArrowDown" || k === "ArrowUp") && FILES.length > 1) { e.preventDefault(); const i = FILES.indexOf(cur); cur = FILES[(i + (k === "ArrowDown" ? 1 : -1) + FILES.length) % FILES.length]; renderList(); show(); }
});
shortcut("O", "Open images"); shortcut("⌘V", "Paste an image"); shortcut("V", "Slider → before → after"); shortcut("+ − 0 1", "Zoom in, out, fit, 100%"); shortcut("C", "Copy the result"); shortcut("Esc", "Stop upscaling");
command({ t: "Upscale image from clipboard", i: "⤢", k: "upscale enlarge super resolution clipboard image", run: async () => {
  try { const items = await navigator.clipboard.read(); for (const it of items) { const t = it.types.find((x) => x.startsWith("image/")); if (t) return add(new File([await it.getType(t)], "clipboard.png", { type: t })); } toast("No image on the clipboard"); }
  catch { toast("Press ⌘V / Ctrl V on the page instead"); } } });

// download the runtime + model when the visitor starts doing something, not on page load
{ const warm = () => { for (const t of ["pointerdown", "dragenter", "keydown"]) removeEventListener(t, warm, true); session(engineFor(), S.model).catch(() => {}); };
  for (const t of ["pointerdown", "dragenter", "keydown"]) addEventListener(t, warm, { capture: true, passive: true }); }

sync(); setView(S.view); setCut(50); renderList(); show(); threadsReady.then(engineNote);
