// Type Scale — eternldraft. Fluid modular type scales (clamp()), viewport preview, font pairing with your own fonts,
// line-height / tracking per step, line-length check; exports CSS, Tailwind v4/v3, SCSS, design tokens and a px table.
import { SYSTEM_FONTS, fontCSS, loadSavedFonts, saveFont } from "/assets/kit/store.js";

const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-type-v1";
const RATIOS = { "1.067": "Minor second", "1.125": "Major second", "1.2": "Minor third", "1.25": "Major third", "1.333": "Perfect fourth", "1.414": "Augmented fourth", "1.5": "Perfect fifth", "1.618": "Golden ratio" };
const NAMES = { "-2": "xs", "-1": "sm", 0: "base", 1: "lg", 2: "xl", 3: "2xl", 4: "3xl", 5: "4xl", 6: "5xl", 7: "6xl", 8: "7xl" };
const ROLE = { "-2": "Caption", "-1": "Small", 0: "Body", 1: "Lead", 2: "H5", 3: "H4", 4: "H3", 5: "H2", 6: "H1", 7: "Display", 8: "Hero" };
const PAIRS = [
  ["Grotesk Black", "System Sans", "Bold & modern"], ["Didone", "Humanist", "Editorial"], ["Classic Serif", "Helvetica / Arial", "Timeless"],
  ["Geometric", "Classic Serif", "Contrast"], ["Condensed", "System Sans", "Compact news"], ["Monospace", "System Sans", "Developer"],
  ["Rounded", "Rounded", "Friendly"], ["Impact", "Helvetica / Arial", "Poster"],
];
const DEF = { baseMin: 16, baseMax: 18, rMin: 1.2, rMax: 1.25, vwMin: 360, vwMax: 1440, down: 2, up: 6, head: "Grotesk Black", body: "System Sans", hw: "700", bw: "400", rem: 16, vw: 1440, measure: 680, round: true };
let S = { ...DEF };
try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
const fromHash = () => { try { const h = location.hash.slice(1); if (h.startsWith("t=")) S = { ...S, ...JSON.parse(decodeURIComponent(escape(atob(h.slice(2))))) }; } catch {} };
fromHash();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
let myFonts = [];

// ================================================================== maths
const r4 = (x) => +x.toFixed(4), r2 = (x) => +x.toFixed(2);
/** every step: px at min and max viewport, the clamp() expression, line-height and tracking */
function steps() {
  const out = [];
  for (let i = -S.down; i <= S.up; i++) {
    let lo = S.baseMin * S.rMin ** i, hi = S.baseMax * S.rMax ** i; if (S.round) { lo = Math.round(lo); hi = Math.round(hi); }
    const slope = (hi - lo) / (S.vwMax - S.vwMin), icpt = lo - slope * S.vwMin, R = S.rem;
    const fluid = Math.abs(hi - lo) < 0.01 ? `${r4(lo / R)}rem` : `clamp(${r4(Math.min(lo, hi) / R)}rem, ${r4(icpt / R)}rem + ${r4(slope * 100)}vw, ${r4(Math.max(lo, hi) / R)}rem)`;
    const big = Math.max(lo, hi), lh = r2(Math.max(1.05, Math.min(1.6, 1.6 - (big - 16) * 0.012))), ls = big >= 24 ? r4(-Math.min(0.035, (big - 20) * 0.0011)) : big < 14 ? 0.01 : 0;
    out.push({ i, name: NAMES[i] || (i < 0 ? `${-i}xs` : `${i - 1}xl`), role: ROLE[i] || "", lo, hi, fluid, lh, ls, at: (vw) => Math.min(Math.max(lo, hi), Math.max(Math.min(lo, hi), icpt + slope * vw)) });
  }
  return out;
}
const fam = (k) => fontCSS(S[k]) + (SYSTEM_FONTS[S[k]] ? ", sans-serif" : "");
const attr = (f) => f.replace(/"/g, "'");

// ================================================================== render
function render() {
  const st = steps(), vw = S.vw, h = attr(fam("head")), b = attr(fam("body"));
  $("#vwV").textContent = `${vw}px`; $("#vwDev").textContent = vw < 600 ? "Phone" : vw < 1024 ? "Tablet" : vw < 1600 ? "Laptop" : "Desktop";
  $("#spec").innerHTML = st.slice().reverse().map((s) => { const px = s.at(vw), isH = s.i >= 2; return `<div class="trow${s.i === 0 ? " base" : ""}">
      <div class="tmeta"><b>${s.name}</b><span>${s.role}</span><code>${r2(px)}px</code><small>${r2(s.lo)}→${r2(s.hi)}</small></div>
      <div class="tsample" style="font-family:${isH ? h : b};font-weight:${isH ? S.hw : S.bw};font-size:${px}px;line-height:${s.lh};letter-spacing:${s.ls}em">${isH ? "The quick brown fox jumps" : "The quick brown fox jumps over the lazy dog."}</div></div>`; }).join("");
  // article preview at simulated width
  const at = (i) => { const s = st.find((x) => x.i === i) || st[st.length - 1]; return `font-size:${r2(s.at(vw))}px;line-height:${s.lh};letter-spacing:${s.ls}em`; };
  const top = Math.min(S.up, 6);
  const art = $("#art"), wrap = $("#artWrap"), avail = wrap.clientWidth || 800, k = Math.min(1, avail / vw);
  art.style.width = vw + "px"; art.style.transform = `scale(${k})`; art.style.marginLeft = Math.max(0, (avail - vw * k) / 2) + "px"; wrap.style.height = Math.ceil(art.scrollHeight * k) + "px";
  art.style.setProperty("--hf", h); art.style.setProperty("--bf", b); art.style.setProperty("--hw", S.hw); art.style.setProperty("--bw", S.bw);
  art.innerHTML = `<div class="ain" style="max-width:${S.measure}px">
    <p class="aeye" style="${at(-1)}">Field notes · 6 min read</p>
    <h1 style="${at(top)}">Designing type that scales with the screen</h1>
    <p class="alead" style="${at(1)}">A fluid scale grows smoothly from phone to desktop, so headings never shout on small screens or whisper on big ones.</p>
    <p style="${at(0)}">Instead of jumping between breakpoints, each size is a <em>clamp()</em> between a minimum and a maximum, interpolated with the viewport width. The ratio itself can change too: tighter on phones, more dramatic on wide screens. Body copy stays comfortable to read, between 45 and 75 characters per line.</p>
    <h2 style="${at(Math.min(top - 1, 5))}">Rhythm and hierarchy</h2>
    <p style="${at(0)}">Large text gets tighter leading and slightly negative tracking; small text gets a little more room. These defaults are set for you, and every value is exported.</p>
    <h3 style="${at(Math.min(top - 2, 4))}">Hand it off</h3>
    <p style="${at(0)}">Copy the CSS custom properties, a Tailwind theme, SCSS or design tokens — or download a table of pixel sizes for Figma.</p>
    <p class="acap" style="${at(-2)}">Set in ${S.head} and ${S.body}.</p></div>`;
  wrap.style.height = Math.ceil(art.scrollHeight * k) + "px";
  // line length (average characters per line of body text)
  const body = st.find((s) => s.i === 0), px = body.at(vw), cpl = Math.round(Math.min(S.measure, vw - 48) / (px * 0.5));
  $("#cpl").textContent = `${cpl} characters per line`; $("#cpl").className = "badge " + (cpl >= 45 && cpl <= 80 ? "good" : "bad");
  $("#cplNote").textContent = cpl < 45 ? "Lines are short — widen the measure or lower the base size." : cpl > 80 ? "Lines are long — narrow the measure to about 65 characters." : "Comfortable reading length.";
  $("#codeOut").textContent = code();
  $("#chart").innerHTML = chart(st);
}
function chart(st) {
  const W = 300, H = 120, maxPx = Math.max(...st.map((s) => Math.max(s.lo, s.hi))), x = (v) => ((v - 320) / (1920 - 320)) * W, y = (p) => H - (p / maxPx) * (H - 8);
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${st.filter((s) => s.i >= 0).map((s) => { const pts = [320, S.vwMin, S.vwMax, 1920].map((v) => `${x(v).toFixed(1)},${y(s.at(v)).toFixed(1)}`).join(" "); return `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-opacity="${s.i === 0 ? 1 : 0.45}" stroke-width="${s.i === 0 ? 2 : 1.3}"/>`; }).join("")}<line x1="${x(S.vw)}" x2="${x(S.vw)}" y1="0" y2="${H}" stroke="var(--accent)" stroke-width="1.5"/></svg>`;
}

// ================================================================== export
function code(fmt = $("#fmt").value) {
  const st = steps(), h = fam("head"), b = fam("body");
  if (fmt === "css") return `:root {\n  --font-heading: ${h};\n  --font-body: ${b};\n${st.map((s) => `  --text-${s.name}: ${s.fluid};\n  --leading-${s.name}: ${s.lh};${s.ls ? `\n  --tracking-${s.name}: ${s.ls}em;` : ""}`).join("\n")}\n}\n\nbody { font-family: var(--font-body); font-size: var(--text-base); line-height: var(--leading-base); font-weight: ${S.bw}; }\n${[["h1", 6], ["h2", 5], ["h3", 4], ["h4", 3], ["h5", 2]].filter(([, i]) => i <= S.up).map(([t, i]) => { const s = st.find((x) => x.i === i); return `${t} { font-family: var(--font-heading); font-weight: ${S.hw}; font-size: var(--text-${s.name}); line-height: var(--leading-${s.name});${s.ls ? ` letter-spacing: var(--tracking-${s.name});` : ""} }`; }).join("\n")}\nsmall { font-size: var(--text-sm); }`;
  if (fmt === "tw4") return `@theme {\n  --font-heading: ${h};\n  --font-body: ${b};\n${st.map((s) => `  --text-${s.name}: ${s.fluid};\n  --text-${s.name}--line-height: ${s.lh};${s.ls ? `\n  --text-${s.name}--letter-spacing: ${s.ls}em;` : ""}`).join("\n")}\n}`;
  if (fmt === "tw3") return `/** @type {import('tailwindcss').Config} */\nexport default {\n  theme: {\n    extend: {\n      fontFamily: {\n        heading: [${JSON.stringify(h)}],\n        body: [${JSON.stringify(b)}],\n      },\n      fontSize: {\n${st.map((s) => `        "${s.name}": ["${s.fluid}", { lineHeight: "${s.lh}"${s.ls ? `, letterSpacing: "${s.ls}em"` : ""} }],`).join("\n")}\n      },\n    },\n  },\n};`;
  if (fmt === "scss") return `$font-heading: ${h};\n$font-body: ${b};\n\n$type-scale: (\n${st.map((s) => `  "${s.name}": (size: ${s.fluid}, line-height: ${s.lh}, tracking: ${s.ls}em),`).join("\n")}\n);\n\n@mixin text($step) {\n  $s: map-get($type-scale, $step);\n  font-size: map-get($s, size);\n  line-height: map-get($s, line-height);\n  letter-spacing: map-get($s, tracking);\n}`;
  if (fmt === "json") return JSON.stringify({ font: { heading: { $type: "fontFamily", $value: h }, body: { $type: "fontFamily", $value: b } }, typography: Object.fromEntries(st.map((s) => [s.name, { $type: "typography", $value: { fontSize: s.fluid, lineHeight: s.lh, letterSpacing: `${s.ls}em`, fontFamily: s.i >= 2 ? "{font.heading}" : "{font.body}", fontWeight: Number(s.i >= 2 ? S.hw : S.bw) }, $extensions: { "app.eternldraft": { minPx: r2(s.lo), maxPx: r2(s.hi) } } }])) }, null, 2);
  if (fmt === "csv") return `step,role,mobile px (${S.vwMin}),desktop px (${S.vwMax}),line height,letter spacing (em)\n` + st.slice().reverse().map((s) => `${s.name},${s.role},${r2(s.lo)},${r2(s.hi)},${s.lh},${s.ls}`).join("\n");
  return "";
}
const EXT = { css: "type-scale.css", tw4: "tailwind-type.css", tw3: "tailwind.config.js", scss: "_type-scale.scss", json: "type.tokens.json", csv: "type-scale.csv" };

// ================================================================== controls
function fontOptions() {
  const sys = Object.keys(SYSTEM_FONTS).map((f) => `<option>${f}</option>`).join(""), mine = myFonts.length ? `<optgroup label="Your fonts">${myFonts.map((f) => `<option>${f}</option>`).join("")}</optgroup>` : "";
  for (const id of ["head", "body"]) { $("#" + id).innerHTML = `<optgroup label="System">${sys}</optgroup>${mine}`; $("#" + id).value = S[id]; }
}
$("#ratioMin").innerHTML = $("#ratioMax").innerHTML = Object.entries(RATIOS).map(([v, n]) => `<option value="${v}">${v} · ${n}</option>`).join("");
$("#pairs").innerHTML = PAIRS.map(([hd, bd, n], i) => `<button class="pair" data-p="${i}"><b style="font-family:${fontCSS(hd)};font-weight:700">Ag</b><span style="font-family:${fontCSS(bd)}">${n}</span></button>`).join("");
$$("#pairs .pair").forEach((b) => b.addEventListener("click", () => { const [hd, bd] = PAIRS[+b.dataset.p]; S.head = hd; S.body = bd; S.hw = hd === "Grotesk Black" || hd === "Impact" ? "900" : "700"; save(); sync(); }));
const NUM = { baseMin: "#baseMin", baseMax: "#baseMax", vwMin: "#vwMin", vwMax: "#vwMax", down: "#down", up: "#up", vw: "#vw", measure: "#measure", rem: "#rem" };
for (const [k, id] of Object.entries(NUM)) $(id).addEventListener("input", (e) => { const v = +e.target.value; if (!Number.isFinite(v) || v <= 0 && k !== "down") return; S[k] = v; if (S.vwMax <= S.vwMin) return; save(); sync(); });
$("#ratioMin").addEventListener("change", (e) => { S.rMin = +e.target.value; if ($("#linked").checked) S.rMax = S.rMin; save(); sync(); });
$("#ratioMax").addEventListener("change", (e) => { S.rMax = +e.target.value; save(); sync(); });
$("#linked").addEventListener("change", (e) => { $("#ratioMaxRow").hidden = e.target.checked; if (e.target.checked) { S.rMax = S.rMin; save(); sync(); } });
for (const id of ["head", "body", "hw", "bw"]) $("#" + id).addEventListener("change", (e) => { S[id] = e.target.value; save(); sync(); });
$("#round").addEventListener("change", (e) => { S.round = e.target.checked; save(); sync(); });
$$("#devs button").forEach((b) => b.addEventListener("click", () => { S.vw = +b.dataset.v; save(); sync(); }));
$("#fmt").addEventListener("change", () => ($("#codeOut").textContent = code()));
$("#codeCopy").addEventListener("click", () => copy(code(), "Code copied"));
$("#codeDl").addEventListener("click", () => { const f = $("#fmt").value; download(new Blob([code(f)], { type: "text/plain" }), EXT[f]); });
$("#allDl").addEventListener("click", async () => { const X = await import("/assets/kit/export.js"); download(X.makeZip(Object.entries(EXT).map(([f, n]) => ({ name: n, data: code(f) }))), "type-scale.zip"); });
$("#tbShare").addEventListener("click", () => { history.replaceState(null, "", "#t=" + btoa(unescape(encodeURIComponent(JSON.stringify(S))))); copy(location.href, "Link copied — it opens this type scale"); });
$("#tbCss").addEventListener("click", () => copy(code("css"), "CSS copied"));
$("#reset").addEventListener("click", () => { S = { ...DEF }; save(); sync(); toast("Scale reset"); });
const fin = $("#fontIn");
$("#fontDrop").addEventListener("click", () => fin.click());
fin.addEventListener("change", async () => { for (const f of fin.files) { try { const n = await saveFont(f); if (!myFonts.includes(n)) myFonts.push(n); S.head = n; toast(`${n} added — it stays in this browser`); } catch { toast(`${f.name} isn’t a font this browser can read`); } } fin.value = ""; fontOptions(); save(); sync(); });
function sync() {
  for (const [k, id] of Object.entries(NUM)) { const el = $(id); if (document.activeElement !== el) el.value = String(S[k]); }
  const lk = S.rMin === S.rMax; $("#linked").checked = lk; $("#ratioMaxRow").hidden = lk;
  $("#ratioMin").value = String(S.rMin); $("#ratioMax").value = String(S.rMax);
  for (const id of ["head", "body", "hw", "bw"]) $("#" + id).value = S[id]; $("#round").checked = S.round;
  $$("#devs button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.v === S.vw)));
  $$("#pairs .pair").forEach((b) => { const [hd, bd] = PAIRS[+b.dataset.p]; b.setAttribute("aria-pressed", String(hd === S.head && bd === S.body)); });
  $("#measureV").textContent = S.measure + "px"; $("#upV").textContent = S.up; $("#downV").textContent = S.down;
  render();
}
new ResizeObserver(() => render()).observe($("#artWrap"));
addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  const keys = Object.keys(RATIOS).map(Number), i = keys.indexOf(S.rMin);
  if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); const n = keys[Math.max(0, Math.min(keys.length - 1, i + (e.key === "ArrowUp" ? 1 : -1)))] ?? 1.25; const d = S.rMax - S.rMin; S.rMin = n; S.rMax = +(n + d).toFixed(3); save(); sync(); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); S.vw = Math.max(320, Math.min(1920, S.vw + (e.key === "ArrowRight" ? 80 : -80))); save(); sync(); }
  else if (e.key === "c" || e.key === "C") copy(code("css"), "CSS copied");
});
addEventListener("hashchange", () => { fromHash(); save(); sync(); });
shortcut("↑ ↓", "Bigger / smaller ratio"); shortcut("← →", "Preview a narrower / wider screen"); shortcut("C", "Copy CSS");
command({ t: "Copy fluid type scale CSS", i: "Aa", k: "type typography scale clamp css fluid", run: () => copy(code("css"), "CSS copied") });

fontOptions(); sync();
loadSavedFonts().then((n) => { myFonts = n; fontOptions(); sync(); });
