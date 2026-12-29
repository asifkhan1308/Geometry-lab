// Speech-to-text worker — eternldraft. OpenAI Whisper tiny (MIT), as ONNX exported by sherpa-onnx with its decoder
// embedding re-quantized to int8, run with ONNX Runtime Web. Log-mel features, greedy decoding with Whisper's
// timestamp rules and 30-second windows that seek to the last finished segment. Runs entirely on the device.
import * as ort from "/vendor/onnxruntime/ort.wasm.min.mjs";

const BASE = "/vendor/models/whisper/", SR = 16000, NFFT = 400, HOP = 160, NMEL = 80, NFR = 3000, CHUNK = 30 * SR, KV = 4 * 448 * 384;
let M = null, cancel = false;
const post = (m, t) => self.postMessage(m, t || []);

// ------------------------------------------------------------------ features
const WIN = new Float32Array(NFFT).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT));
const NB = NFFT / 2 + 1, COS = new Float32Array(NB * NFFT), SIN = new Float32Array(NB * NFFT);
for (let k = 0; k < NB; k++) for (let n = 0; n < NFFT; n++) { const a = (2 * Math.PI * k * n) / NFFT; COS[k * NFFT + n] = Math.cos(a); SIN[k * NFFT + n] = Math.sin(a); }
const MEL = (() => {      // librosa / Slaney mel filters, as Whisper uses
  const hz2mel = (f) => (f < 1000 ? (3 * f) / 200 : 15 + (27 * Math.log(f / 1000)) / Math.log(6.4)), mel2hz = (m) => (m < 15 ? (200 * m) / 3 : 1000 * Math.exp((Math.log(6.4) * (m - 15)) / 27));
  const top = hz2mel(8000), hz = Array.from({ length: NMEL + 2 }, (_, i) => mel2hz((top * i) / (NMEL + 1))), W = new Float32Array(NMEL * NB);
  for (let m = 0; m < NMEL; m++) { const en = 2 / (hz[m + 2] - hz[m]);
    for (let k = 0; k < NB; k++) { const f = (k * SR) / NFFT, lo = (f - hz[m]) / (hz[m + 1] - hz[m]), hi = (hz[m + 2] - f) / (hz[m + 2] - hz[m + 1]); W[m * NB + k] = Math.max(0, Math.min(lo, hi)) * en; } }
  return W;
})();
export function logMel(x) {              // x: Float32Array of exactly 30 s → Float32Array [80 × 3000]
  const N = x.length, P = new Float32Array(NB), out = new Float32Array(NMEL * NFR), fr = new Float32Array(NFFT); let mx = -Infinity;
  const at = (i) => x[i < 0 ? -i : i >= N ? 2 * N - 2 - i : i];      // reflect padding
  for (let t = 0; t < NFR; t++) {
    const s0 = t * HOP - NFFT / 2; let any = false;
    for (let n = 0; n < NFFT; n++) { const v = at(s0 + n) * WIN[n]; fr[n] = v; if (v) any = true; }
    if (any) for (let k = 0; k < NB; k++) { let re = 0, im = 0; const o = k * NFFT; for (let n = 0; n < NFFT; n++) { re += fr[n] * COS[o + n]; im += fr[n] * SIN[o + n]; } P[k] = re * re + im * im; }
    else P.fill(0);
    for (let m = 0; m < NMEL; m++) { let s = 0; const o = m * NB; for (let k = 0; k < NB; k++) s += MEL[o + k] * P[k]; const v = Math.log10(Math.max(s, 1e-10)); out[m * NFR + t] = v; if (v > mx) mx = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], mx - 8) + 4) / 4;
  return out;
}

// ------------------------------------------------------------------ model
async function fetchP(url, label, from, to) {
  const r = await fetch(url); if (!r.ok) throw new Error(`Couldn’t download ${url.split("/").pop()} (${r.status})`);
  const total = +r.headers.get("content-length") || 0; if (!r.body || !total) return new Uint8Array(await r.arrayBuffer());
  const buf = new Uint8Array(total), rd = r.body.getReader(); let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; buf.set(value, got); got += value.length; post({ type: "progress", stage: "download", p: from + ((to - from) * got) / total, text: label }); }
  return buf;
}
// Threads stay off: ORT's thread pool can't start nested workers from inside this worker (it hangs), and the worker
// already keeps the page smooth.
let ORT_READY = null;
async function load(key) {
  if (M && M.key === key) return M;
  ORT_READY ||= Promise.resolve().then(() => { ort.env.wasm.wasmPaths = "/vendor/onnxruntime/"; ort.env.wasm.numThreads = 1; return 1; });
  const n = await ORT_READY, cfg = await (await fetch(BASE + key + ".json")).json();
  const total = "43 MB";
  const [enc, dec, tok] = [await fetchP(BASE + key + "-encoder.onnx", `Downloading the speech model · ${total}`, 0, 0.3), await fetchP(BASE + key + "-decoder.onnx", `Downloading the speech model · ${total}`, 0.3, 0.97), await (await fetch(BASE + key + "-tokens.txt")).text()];
  post({ type: "progress", stage: "download", p: 0.98, text: "Starting the speech model…" });
  const o = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const e = await ort.InferenceSession.create(enc, o), d = await ort.InferenceSession.create(dec, o);
  const vocab = []; for (const line of tok.split("\n")) { const sp = line.lastIndexOf(" "); if (sp < 0) continue; let b; try { b = atob(line.slice(0, sp)); } catch { continue; } vocab[+line.slice(sp + 1)] = Uint8Array.from(b, (c) => c.charCodeAt(0)); }
  M = { key, cfg, e, d, vocab, threads: n }; post({ type: "ready", key, multi: cfg.multi, langs: cfg.langs ? Object.keys(cfg.langs) : ["en"], threads: n }); return M;
}
const td = new TextDecoder();
function text(ids) { const parts = ids.filter((i) => i < M.cfg.eot).map((i) => M.vocab[i] || new Uint8Array()), n = parts.reduce((a, b) => a + b.length, 0), u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } return td.decode(u); }

// ------------------------------------------------------------------ decoding
async function encode(audio) { const mel = logMel(audio); const r = await M.e.run({ mel: new ort.Tensor("float32", mel, [1, NMEL, NFR]) }); return [r.n_layer_cross_k, r.n_layer_cross_v]; }
async function step(st, toks) {
  const r = await M.d.run({ tokens: new ort.Tensor("int64", BigInt64Array.from(toks, BigInt), [1, toks.length]), in_n_layer_self_k_cache: st.kc, in_n_layer_self_v_cache: st.vc,
    n_layer_cross_k: st.k, n_layer_cross_v: st.v, offset: new ort.Tensor("int64", BigInt64Array.of(BigInt(st.off)), [1]) });
  st.kc = r.out_n_layer_self_k_cache; st.vc = r.out_n_layer_self_v_cache; st.off += toks.length; return r.logits;
}
const fresh = (k, v) => ({ k, v, off: 0, kc: new ort.Tensor("float32", new Float32Array(KV), [4, 1, 448, 384]), vc: new ort.Tensor("float32", new Float32Array(KV), [4, 1, 448, 384]) });
const lse = (a, from, to) => { let m = -Infinity; for (let i = from; i < to; i++) if (a[i] > m) m = a[i]; if (m === -Infinity) return m; let s = 0; for (let i = from; i < to; i++) s += Math.exp(a[i] - m); return m + Math.log(s); };

async function detect(k, v) {
  const st = fresh(k, v), lg = (await step(st, [M.cfg.sot])).data, L = M.cfg.langs; let best = "en", bv = -Infinity;
  for (const [c, t] of Object.entries(L)) if (lg[t] > bv) { bv = lg[t]; best = c; } return best;
}
async function window_(audio, lang, task) {
  const C = M.cfg, [k, v] = await encode(audio), st = fresh(k, v);
  const seq = C.multi ? [C.sot, C.langs[lang] ?? C.langs.en, task === "translate" ? C.translate : C.transcribe] : [C.sot];
  let lg = await step(st, seq), V = C.vocab, n = seq.length;
  const first = lg.data.subarray(0, V), noSpeech = Math.exp(first[C.no_speech] - lse(first, 0, V));
  const out = []; let sumLp = 0, nText = 0;
  for (let it = 0; it < 224; it++) {
    if (cancel) throw new Error("cancelled");
    const l = Float64Array.from(lg.data.subarray((n - 1) * V, n * V));
    for (let i = C.eot + 1; i < C.ts0; i++) l[i] = -Infinity; for (const s of C.suppress) l[s] = -Infinity;
    const lastTs = out.length >= 1 && out[out.length - 1] >= C.ts0, penTs = out.length < 2 || out[out.length - 2] >= C.ts0;
    if (lastTs) { if (penTs) for (let i = C.ts0; i < V; i++) l[i] = -Infinity; else for (let i = 0; i < C.eot; i++) l[i] = -Infinity; }
    const tss = out.filter((x) => x >= C.ts0); if (tss.length) { const lim = tss[tss.length - 1] + (lastTs && !penTs ? 0 : 1); for (let i = C.ts0; i < lim; i++) l[i] = -Infinity; }
    if (!out.length) { for (let i = 0; i < C.ts0; i++) l[i] = -Infinity; for (let i = C.ts0 + 51; i < V; i++) l[i] = -Infinity; }
    if (out.length === 1) { l[C.blank] = -Infinity; l[C.eot] = -Infinity; }
    const z = lse(l, 0, V); for (let i = 0; i < V; i++) l[i] -= z;
    if (lse(l, C.ts0, V) > Math.max(...l.subarray(0, C.ts0))) for (let i = 0; i < C.ts0; i++) l[i] = -Infinity;
    let nt = 0, bv = -Infinity; for (let i = 0; i < V; i++) if (l[i] > bv) { bv = l[i]; nt = i; }
    if (nt === C.eot) break;
    if (nt < C.eot) { sumLp += bv; nText++; }
    out.push(nt);
    if (out.length > 24) { const s = out.slice(-8).join(","); if (out.slice(-16, -8).join(",") === s && out.slice(-24, -16).join(",") === s) { out.length -= 16; break; } }   // repetition loop
    lg = await step(st, [nt]); n = 1;
  }
  const avg = nText ? sumLp / nText : -10;
  if (noSpeech > 0.6 && avg < -1) return { segs: [], silent: true };
  const segs = []; let cur = [], s0 = null;
  for (const t of out) { if (t >= C.ts0) { const tt = (t - C.ts0) * 0.02; if (s0 === null) s0 = tt; else { if (cur.length) segs.push({ s: s0, e: tt, text: text(cur) }); cur = []; s0 = null; } } else cur.push(t); }
  return { segs, tail: cur.length ? { s: s0 ?? 0, text: text(cur) } : null, endsPair: out.length >= 2 && out[out.length - 1] >= C.ts0 };
}

async function run({ audio, lang = "auto", task = "transcribe", key }) {
  cancel = false; await load(key); const C = M.cfg, dur = audio.length / SR; let seek = 0, done = 0;
  if (!C.multi) lang = "en";
  const pad = (a) => { if (a.length === CHUNK) return a; const b = new Float32Array(CHUNK); b.set(a.subarray(0, CHUNK)); return b; };
  if (lang === "auto") { post({ type: "progress", stage: "transcribe", p: 0, text: "Detecting the language…" }); const [k, v] = await encode(pad(audio.subarray(0, CHUNK))); lang = await detect(k, v); post({ type: "lang", lang }); }
  while (seek < audio.length - SR * 0.2) {
    if (cancel) throw new Error("cancelled");
    const win = audio.subarray(seek, seek + CHUNK), t0 = seek / SR, wdur = win.length / SR;
    post({ type: "progress", stage: "transcribe", p: seek / audio.length, text: `Transcribing · ${fmt(t0)} of ${fmt(dur)}` });
    const r = await window_(pad(win), lang, task);
    const emit = (s, e, tx) => { tx = tx.trim(); if (tx) post({ type: "segment", s: Math.min(dur, t0 + s), e: Math.min(dur, t0 + Math.max(e, s + 0.3)), text: tx }); };
    for (const sg of r.segs) emit(sg.s, sg.e, sg.text);
    const lastEnd = r.segs.length ? r.segs[r.segs.length - 1].e : 0;
    if (r.tail && r.segs.length && lastEnd > 1 && wdur >= 29) seek += Math.round(lastEnd * SR);            // re-read the unfinished sentence in the next window
    else if (!r.tail && r.segs.length && lastEnd > 1 && wdur >= 29 && wdur - lastEnd > 0.6 && voiced(win, lastEnd + 0.2, wdur)) seek += Math.round(lastEnd * SR);   // Whisper stopped early but there is still sound
    else { if (r.tail) emit(r.tail.s, wdur, r.tail.text); seek += Math.min(CHUNK, win.length); }
    done++;
  }
  post({ type: "progress", stage: "transcribe", p: 1, text: "Done" }); post({ type: "done", lang });
}
// is there speech-level sound in [a, b) seconds of this window? (100 ms RMS against the window's loudest frames)
function voiced(x, a, b) {
  const F = SR / 10, rms = []; for (let i = 0; i + F <= x.length; i += F) { let s = 0; for (let j = i; j < i + F; j++) s += x[j] * x[j]; rms.push(Math.sqrt(s / F)); }
  const ref = [...rms].sort((p, q) => q - p)[Math.floor(rms.length * 0.1)] || 0; if (ref < 1e-3) return false;
  let n = 0; for (let i = Math.floor(a * 10); i < Math.min(rms.length, Math.floor(b * 10)); i++) if (rms[i] > ref * 0.25) n++;
  return n >= 3;
}
const fmt = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

self.onmessage = async ({ data }) => {
  try {
    if (data.cmd === "cancel") { cancel = true; return; }
    if (data.cmd === "load") await load(data.key);
    if (data.cmd === "run") await run(data);
  } catch (e) { post({ type: e.message === "cancelled" ? "cancelled" : "error", message: e.message || String(e) }); }
};
