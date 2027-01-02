// SVG Optimizer — eternldraft. SVGO 4 (vendored, MIT) in the browser: batch optimise, visual diff check, gzip sizes,
// recolouring, zoom / slider / outline compare, PNG export, and hand-off as SVG, data URI, base64, CSS, React, React Native,
// Vue, Svelte, <img> or a ZIP.
const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-svg-v1";
let svgo = null;
import { simplifySvg } from "/assets/svg-simplify.js";
const loadSvgo = () => (svgo ??= import("/vendor/svgo/svgo.browser.js"));

// ================================================================== settings
const OPTS = [
  ["multipass", "Multipass", "Runs again until nothing more can be removed", true],
  ["responsive", "Responsive (remove width/height)", "Keeps the viewBox so it scales to its container", false],
  ["currentColor", "Use currentColor", "Single-colour icons take the text colour — great for icon sets", false],
  ["keepTitle", "Keep <title> and <desc>", "Screen readers use them — keep for meaningful graphics", true],
  ["keepIds", "Keep IDs", "Don’t rename ids — needed if CSS, JS or links point at them", false],
  ["prefixIds", "Unique IDs", "Prefix ids with the file name so several inline SVGs don’t clash", false],
  ["removeScripts", "Remove scripts & event handlers", "Strips <script> and on… attributes — safer to inline", true],
  ["styleToAttrs", "Styles to attributes", "Turns style=\"…\" into presentation attributes", false],
  ["removeXlink", "Modern href", "Replaces xlink:href with href (all current browsers)", true],
  ["pretty", "Pretty print", "Indented, readable output (larger)", false],
];
const DEF = { precision: 3, simplify: 0, ...Object.fromEntries(OPTS.map(([k, , , v]) => [k, v])), bg: "checker", fmt: "svg", view: "side", pngScale: 2, pngWhite: false };
let S = ED.loadState(KEY, DEF);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };

const isSprite = (src) => /<symbol[\s>]/i.test(src);
function config(name, src = "") {
  const sprite = isSprite(src);
  const plugins = [{ name: "preset-default", params: { floatPrecision: S.precision, overrides: { removeDesc: S.keepTitle ? false : undefined, convertColors: S.currentColor ? { currentColor: true } : undefined,
    cleanupIds: sprite || S.keepIds ? false : undefined, removeUselessDefs: sprite ? false : undefined, removeHiddenElems: sprite ? false : undefined } } }];
  const ov = plugins[0].params.overrides; for (const k of Object.keys(ov)) if (ov[k] === undefined) delete ov[k];
  if (!S.keepTitle) plugins.push("removeTitle");
  if (S.responsive) plugins.push("removeDimensions");
  if (S.prefixIds) plugins.push({ name: "prefixIds", params: { prefix: slug(name), delim: "-" } });
  if (S.removeScripts) plugins.push("removeScripts");
  if (S.styleToAttrs) plugins.push("convertStyleToAttrs");
  if (S.removeXlink) plugins.push("removeXlink");
  return { multipass: S.multipass, floatPrecision: S.precision, plugins, js2svg: { pretty: S.pretty, indent: 2 } };
}
const slug = (n) => n.replace(/\.svg$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "icon";
const pascal = (n) => { const p = slug(n).split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(""); return /^[A-Z]/.test(p) ? p : "Svg" + p; };

// ================================================================== colours: find every colour, remap them across all files
const COLMAP = new Map();                          // "#rrggbb" | "default" → "#rrggbb"
const COLRE = /((?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*(?:=\s*["']|:\s*))(#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+\b)/gi;
const SKIP = /^(none|currentcolor|inherit|transparent|url|initial|unset|context-fill|context-stroke)$/i;
const cx = document.createElement("canvas").getContext("2d"), NC = new Map();
function norm(v) {
  if (NC.has(v)) return NC.get(v);
  cx.fillStyle = "#010203"; cx.fillStyle = v; let s = cx.fillStyle, out = null;
  if (s === "#010203" && !/^#010203$/i.test(v)) { cx.fillStyle = "#fffefd"; cx.fillStyle = v; s = cx.fillStyle; if (s === "#fffefd") s = null; }
  if (s) { if (s[0] === "#") out = { hex: s.toLowerCase(), a: 1 }; else { const m = s.match(/[\d.]+/g); if (m) out = { hex: "#" + m.slice(0, 3).map((x) => (+x).toString(16).padStart(2, "0")).join(""), a: m[3] !== undefined ? +m[3] : 1 }; } }
  NC.set(v, out); return out;
}
const SHAPES = /<(path|rect|circle|ellipse|polygon|polyline|text)\b([^>]*)>/gi;
const usesDefault = (s) => !/<(svg|g)\b[^>]*\sfill=/i.test(s) && !/fill\s*:/i.test(s) && [...s.matchAll(SHAPES)].some((m) => !/\sfill=/i.test(m[2]));
function coloursOf(s) {
  const out = new Map();
  for (const m of s.matchAll(COLRE)) { if (SKIP.test(m[2])) continue; const n = norm(m[2]); if (n) out.set(n.hex, (out.get(n.hex) || 0) + 1); }
  if (usesDefault(s)) out.set("default", (out.get("default") || 0) + 1);
  return out;
}
function recolour(s) {
  if (!COLMAP.size) return s;
  s = s.replace(COLRE, (m, pre, v) => { if (SKIP.test(v)) return m; const n = norm(v), to = n && COLMAP.get(n.hex); if (!to) return m;
    if (n.a < 1) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16)); return `${pre}rgba(${r},${g},${b},${+n.a.toFixed(3)})`; } return pre + to; });
  if (COLMAP.has("default") && usesDefault(s)) s = s.replace(/<svg\b/i, `<svg fill="${COLMAP.get("default")}"`);
  return s;
}
const OUTLINE = "<style>*{fill:none!important;stroke:#0a84ff!important;stroke-width:1px!important;stroke-opacity:1!important;opacity:1!important;vector-effect:non-scaling-stroke!important;filter:none!important}</style>";
const outline = (s) => s.replace(/<svg\b[^>]*>/i, (m) => m + OUTLINE);
const stats = (s) => { let n = 0; for (const m of s.matchAll(/\s(?:d|points)=["']([^"']*)["']/g)) n += (m[1].match(/-?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?/gi) || []).length;
  return { el: (s.match(/<(?![\/?!])[a-z]/gi) || []).length, pts: Math.round(n / 2) }; };

// ================================================================== files
/** files: { id, name, src, out, err, gz0, gz1, diff } */
let FILES = [], cur = null, seq = 0;
const enc = new TextEncoder(), bytes = (s) => enc.encode(s).length;
const fmtB = (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB");
async function gz(s) { try { const b = await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(); return b.byteLength; } catch { return null; } }
async function add(name, src) {
  if (!/<svg[\s>]/i.test(src)) return toast(`${name} doesn’t look like an SVG`);
  const f = { id: ++seq, name: /\.svg$/i.test(name) ? name : name + ".svg", src }; FILES.push(f); await run(f); if (!cur || FILES.length === 1) cur = f; renderList(); renderColours(); show();
}
async function run(f) {
  const { optimize } = await loadSvgo();
  f.pre = recolour(f.src); f.simp = null;
  if (S.simplify > 0) { const r = simplifySvg(f.pre, S.simplify); f.pre = r.svg; f.simp = r; }
  try { f.out = optimize(f.pre, config(f.name, f.pre)).data; f.err = null; } catch (e) { f.out = null; f.err = e.message?.split("\n")[0] || String(e); }
  [f.gz0, f.gz1] = await Promise.all([gz(f.src), f.out ? gz(f.out) : null]); f.diff = undefined;
}
async function rerunAll() { for (const f of FILES) await run(f); renderList(); show(); }
let rerunT = 0; const rerun = () => { clearTimeout(rerunT); rerunT = setTimeout(rerunAll, 120); };

// sprites hold only <symbol>s and draw nothing by themselves: preview and compare them as a sheet of <use>s
function sheet(svg) {
  const ids = [...svg.matchAll(/<symbol[^>]*\sid=["']([^"']+)["']/g)].map((m) => m[1]); if (!ids.length) return svg;
  const n = ids.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), C = 100;
  const uses = ids.map((id, i) => `<use href="#${id}" x="${(i % cols) * C + 10}" y="${Math.floor(i / cols) * C + 10}" width="${C - 20}" height="${C - 20}"/>`).join("");
  return svg.replace(/<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height|viewBox)=("[^"]*"|'[^']*')/g, "")} width="${cols * C}" height="${rows * C}" viewBox="0 0 ${cols * C} ${rows * C}">`).replace(/<\/svg>\s*$/, uses + "</svg>");
}
const look = (svg) => (isSprite(svg) ? sheet(svg) : svg);

// ================================================================== visual diff: render both to canvas and compare pixels
async function raster(svg, N = 256) {
  const blob = new Blob([svg], { type: "image/svg+xml" }), url = URL.createObjectURL(blob), im = new Image();
  try { im.src = url; await im.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  const w = im.naturalWidth || N, h = im.naturalHeight || N, k = N / Math.max(w, h), c = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = c.getContext("2d");
  g.drawImage(im, 0, 0, c.width, c.height); return g.getImageData(0, 0, c.width, c.height);
}
async function diff(f) {
  if (f.diff !== undefined || !f.out) return f.diff;
  try { const [a, b] = await Promise.all([raster(look(f.pre)), raster(look(f.out))]); if (a.width !== b.width || a.height !== b.height) return (f.diff = { size: true });
    let n = 0, tot = 0; for (let i = 0; i < a.data.length; i += 4) { if (a.data[i + 3] || b.data[i + 3]) tot++; if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]), Math.abs(a.data[i + 3] - b.data[i + 3])) > 40) n++; }
    f.diff = { p: tot ? n / tot : 0 }; } catch { f.diff = { fail: true }; }
  return f.diff;
}

// ================================================================== output formats
const RN = Object.fromEntries("Circle ClipPath Defs Ellipse G Image Line LinearGradient Marker Mask Path Pattern Polygon Polyline RadialGradient Rect Stop Symbol Text TextPath TSpan Use ForeignObject".split(" ").map((t) => [t.toLowerCase(), t]));
function toJSX(svg, name, ts = false, native = false) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement; if (root.nodeName === "parsererror") throw new Error("Can’t parse this SVG");
  const keep = /^(data-|aria-)/, map = { class: "className", for: "htmlFor", "xlink:href": "xlinkHref", "xml:space": "xmlSpace", "xmlns:xlink": "xmlnsXlink", "xml:lang": "xmlLang" };
  const camel = (a) => map[a] || (keep.test(a) ? a : a.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase()));
  const esc = (t) => t.replace(/[{}<>]/g, (c) => `{"${c}"}`);
  const styleObj = (s) => "{{ " + s.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(":"), k = d.slice(0, i).trim(), v = d.slice(i + 1).trim(); return `${k.startsWith("--") ? JSON.stringify(k) : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}: ${JSON.stringify(v)}`; }).join(", ") + " }}";
  const used = new Set();
  const walk = (n, d) => {
    if (n.nodeType === 3) { const t = n.nodeValue; return t.trim() ? "  ".repeat(d) + esc(t.trim()) : ""; }
    if (n.nodeType !== 1) return "";
    if (native && n !== root && !RN[n.nodeName.toLowerCase()]) return "";      // react-native-svg has no <style>, <title>, filters…
    let attrs;
    if (native) {
      attrs = [];
      for (const a of n.attributes) {
        if (/^(xmlns|xml:|class$|id$|data-|aria-|version$)/.test(a.name) && !(a.name === "id" && n.nodeName !== "svg")) continue;
        if (a.name === "style") { for (const d of a.value.split(";")) { const i = d.indexOf(":"); if (i > 0) attrs.push(`${d.slice(0, i).trim().replace(/-([a-z])/g, (_, c) => c.toUpperCase())}=${JSON.stringify(d.slice(i + 1).trim())}`); } continue; }
        attrs.push(`${a.name === "xlink:href" ? "href" : camel(a.name)}=${JSON.stringify(a.value)}`);
      }
    } else attrs = [...n.attributes].filter((a) => a.name !== "xmlns:xlink" || /xlink:/.test(svg)).map((a) => a.name === "style" ? `style=${styleObj(a.value)}` : `${camel(a.name)}=${JSON.stringify(a.value)}`);
    if (n === root) attrs.push("{...props}");
    let tag = n.nodeName === "style" ? "style" : n.nodeName;
    if (native) { tag = n === root ? "Svg" : RN[n.nodeName.toLowerCase()]; if (n !== root) used.add(tag); }
    const inner = n.nodeName === "style" ? ["  ".repeat(d + 1) + "{`" + n.textContent.replace(/`/g, "\\`") + "`}"] : [...n.childNodes].map((c) => walk(c, d + 1)).filter(Boolean);
    const open = `${"  ".repeat(d)}<${tag}${attrs.length ? " " + attrs.join(" ") : ""}`;
    if (n.nodeName !== "style" && n.childNodes.length === 1 && n.firstChild.nodeType === 3 && n.firstChild.nodeValue.trim()) return `${open}>${esc(n.firstChild.nodeValue.trim())}</${tag}>`;
    return inner.length ? `${open}>\n${inner.join("\n")}\n${"  ".repeat(d)}</${tag}>` : `${open} />`;
  };
  const C = pascal(name);
  if (native) { const body = walk(root, 2); return `import Svg${used.size ? `, { ${[...used].sort().join(", ")} }` : ""} from "react-native-svg";

export default function ${C}(props) {
  return (
${body}
  );
}
`; }
  return ts ? `import type { SVGProps } from "react";\n\nexport default function ${C}(props: SVGProps<SVGSVGElement>) {\n  return (\n${walk(root, 2)}\n  );\n}\n` : `export default function ${C}(props) {\n  return (\n${walk(root, 2)}\n  );\n}\n`;
}
const dataUri = (s) => "data:image/svg+xml," + s.replace(/"/g, "'").replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ").replace(/[\r\n]/g, "");
const b64 = (s) => "data:image/svg+xml;base64," + btoa(String.fromCharCode(...enc.encode(s)));
const FMTS = {
  svg: ["SVG", (f) => f.out, (f) => f.name.replace(/\.svg$/i, ".min.svg")],
  jsx: ["React (JSX)", (f) => toJSX(f.out, f.name), (f) => pascal(f.name) + ".jsx"],
  tsx: ["React (TSX)", (f) => toJSX(f.out, f.name, true), (f) => pascal(f.name) + ".tsx"],
  vue: ["Vue component", (f) => `<template>\n  ${f.out.replace(/<svg /, '<svg v-bind="$attrs" ')}\n</template>\n`, (f) => pascal(f.name) + ".vue"],
  svelte: ["Svelte component", (f) => `<script>\n  let { ...rest } = $props();\n</script>\n\n${f.out.replace(/<svg\b([^>]*?)(\s*\/?)>/, "<svg$1 {...rest}$2>").replace(/>([^<]+)</g, (m, t) => ">" + t.replace(/{/g, "&#123;").replace(/}/g, "&#125;") + "<")}\n`, (f) => pascal(f.name) + ".svelte"],
  rn: ["React Native", (f) => toJSX(f.out, f.name, false, true), (f) => pascal(f.name) + ".native.jsx"],
  uri: ["Data URI", (f) => dataUri(f.out), (f) => slug(f.name) + ".txt"],
  b64: ["Base64", (f) => b64(f.out), (f) => slug(f.name) + ".base64.txt"],
  css: ["CSS background", (f) => `.${slug(f.name)} {\n  background-image: url("${dataUri(f.out)}");\n  background-repeat: no-repeat;\n  background-size: contain;\n}`, (f) => slug(f.name) + ".css"],
  mask: ["CSS mask (recolourable)", (f) => `.${slug(f.name)} {\n  display: inline-block;\n  width: 1em;\n  height: 1em;\n  background-color: currentColor;\n  -webkit-mask: url("${dataUri(f.out)}") center / contain no-repeat;\n  mask: url("${dataUri(f.out)}") center / contain no-repeat;\n}`, (f) => slug(f.name) + "-mask.css"],
  img: ["<img> tag", (f) => `<img src="${dataUri(f.out)}" alt="" width="${dims(f.out)[0]}" height="${dims(f.out)[1]}">`, (f) => slug(f.name) + ".html"],
};
function dims(svg) { const vb = svg.match(/viewBox=["']([^"']+)["']/), w = svg.match(/<svg[^>]*\swidth=["']([\d.]+)/), h = svg.match(/<svg[^>]*\sheight=["']([\d.]+)/); if (w && h) return [+w[1], +h[1]]; if (vb) { const p = vb[1].trim().split(/[\s,]+/).map(Number); return [p[2], p[3]]; } return [24, 24]; }
const outFor = (f, fmt = S.fmt) => { try { return FMTS[fmt][1](f); } catch (e) { return "/* " + (e.message || e) + " */"; } };

// ================================================================== UI
function renderList() {
  $("#empty").hidden = !!FILES.length; $("#work").hidden = !FILES.length; $("#batch").hidden = FILES.length < 2; $("#pngZip").hidden = FILES.length < 2;
  const a = FILES.reduce((s, f) => s + bytes(f.src), 0), b = FILES.reduce((s, f) => s + (f.out ? bytes(f.out) : bytes(f.src)), 0);
  $("#total").innerHTML = FILES.length ? `<b>${FILES.length} file${FILES.length > 1 ? "s" : ""}</b> · ${fmtB(a)} → ${fmtB(b)} <span class="save">−${a ? Math.round((1 - b / a) * 100) : 0}%</span>` : "";
  $("#flist").innerHTML = FILES.map((f) => { const s0 = bytes(f.src), s1 = f.out ? bytes(f.out) : s0; return `<li data-id="${f.id}"${f === cur ? ' aria-current="true"' : ""}>
    <img alt="" src="${thumb(f)}"><span class="nm">${f.name.replace(/[<&]/g, "")}</span>
    <span class="sz">${f.err ? `<em class="bad">Error</em>` : `${fmtB(s0)} → ${fmtB(s1)} <b class="save">−${Math.max(0, Math.round((1 - s1 / s0) * 100))}%</b>`}</span>
    <button class="icon-btn" data-rm aria-label="Remove ${f.name.replace(/"/g, "")}">✕</button></li>`; }).join("");
  $$("#flist li").forEach((li) => { li.addEventListener("click", (e) => { const f = FILES.find((x) => x.id === +li.dataset.id); if (e.target.closest("[data-rm]")) { if (f.thumb) URL.revokeObjectURL(f.thumb); FILES = FILES.filter((x) => x !== f); if (cur === f) cur = FILES[0] || null; renderList(); renderColours(); show(); return; } cur = f; renderList(); show(); }); });
}
let urls = [];
// list thumbnails: one object URL per file output, freed when the output changes
const thumb = (f) => { if (!f.out) return ""; if (f.thumbFor !== f.out) { if (f.thumb) URL.revokeObjectURL(f.thumb); f.thumb = URL.createObjectURL(new Blob([look(f.out)], { type: "image/svg+xml" })); f.thumbFor = f.out; } return f.thumb; };
async function show(keepSrc = false) {
  urls.forEach(URL.revokeObjectURL); urls = []; const f = cur; if (!f) return;
  const u = (s) => { const x = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })); urls.push(x); return x; };
  const v = (s) => (OUTLINED ? outline(look(s)) : look(s));
  const A = u(v(f.src)), B = f.out ? u(v(f.out)) : "";
  $("#imgA").src = A; $("#imgB").src = B; $("#wA").src = A; $("#wB").src = B;
  if (f.out) { const a = stats(f.src), b = stats(f.out); $("#stats").textContent = `${a.el} → ${b.el} elements` + (a.pts ? ` · ≈${a.pts.toLocaleString()} → ${b.pts.toLocaleString()} points` : "") + (f.simp && f.simp.before ? ` · nodes ${f.simp.before.toLocaleString()} → ${f.simp.after.toLocaleString()}` : ""); } else $("#stats").textContent = "";
  if (!keepSrc) $("#srcEdit").value = f.src;
  const nSym = (f.src.match(/<symbol[\s>]/gi) || []).length; $("#spriteNote").hidden = !nSym; $("#spriteNote").textContent = nSym ? `Sprite · ${nSym} symbol${nSym > 1 ? "s" : ""} — IDs and unused symbols are kept` : "";
  const s0 = bytes(f.src), s1 = f.out ? bytes(f.out) : s0;
  $("#szA").textContent = `${fmtB(s0)}${f.gz0 ? " · " + fmtB(f.gz0) + " gzip" : ""}`; $("#szB").textContent = f.out ? `${fmtB(s1)}${f.gz1 ? " · " + fmtB(f.gz1) + " gzip" : ""}` : "—";
  $("#saved2").textContent = $("#saved").textContent = f.out ? `−${Math.max(0, Math.round((1 - s1 / s0) * 100))}%` : ""; $("#err").hidden = !f.err; $("#err").textContent = f.err ? "SVGO couldn’t read this file: " + f.err : "";
  $("#code").textContent = f.out ? outFor(f) : (f.err ? "/* fix the source to see the output */" : ""); $("#codeSize").textContent = f.out ? fmtB(bytes(outFor(f))) : "";
  $("#dims").textContent = f.out ? dims(f.out).map((x) => +(+x).toFixed(2)).join(" × ") : "";
  pngInfo();
  $("#check").className = "badge"; $("#check").textContent = "Checking…"; const d = await diff(f); if (cur !== f) return;
  if (!d) { $("#check").textContent = ""; return; }
  if (d.fail) { $("#check").textContent = "Couldn’t compare (uses external files or fonts)"; return; }
  if (d.size) { $("#check").className = "badge bad"; $("#check").textContent = "Size changed — keep width/height if you need a fixed size"; return; }
  $("#check").className = "badge " + (d.p < 0.005 ? "good" : S.simplify > 0 ? "" : "bad"); $("#check").textContent = d.p < 0.005 ? (d.p ? `Looks identical (${(d.p * 100).toFixed(2)}% pixels shifted)` : "Pixel-identical") : S.simplify > 0 ? `Simplified · ${(d.p * 100).toFixed(1)}% of pixels moved — lower Simplify for a closer match` : `${(d.p * 100).toFixed(1)}% of pixels differ — raise precision`;
  if (COLMAP.size && f.pre !== f.src) $("#check").textContent += " · recoloured";
}

// controls
const h = ED.esc;
$("#opts").innerHTML = OPTS.map(([k, label, help]) => `<label class="row sw" title="${h(help)}"><span>${h(label)}<small>${h(help)}</small></span><input type="checkbox" id="o-${k}"></label>`).join("");
for (const [k] of OPTS) $("#o-" + k).addEventListener("change", (e) => { S[k] = e.target.checked; save(); rerun(); });
$("#precision").addEventListener("input", (e) => { S.precision = +e.target.value; $("#precisionV").textContent = S.precision; save(); rerun(); });
const simpLabel = () => ($("#simplifyV").textContent = S.simplify ? String(S.simplify) : "Off");
$("#simplify").addEventListener("input", (e) => { S.simplify = +e.target.value; simpLabel(); save(); rerun(); });
$("#fmt").innerHTML = Object.entries(FMTS).map(([k, [n]]) => `<option value="${k}">${h(n)}</option>`).join("");
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); show(); });
$$("#bgs button").forEach((b) => b.addEventListener("click", () => { S.bg = b.dataset.v; save(); syncBg(); }));
function syncBg() { $$("#bgs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.bg))); $$(".svgpv").forEach((el) => (el.dataset.bg = S.bg)); }
function sync() { for (const [k] of OPTS) $("#o-" + k).checked = !!S[k]; $("#precision").value = String(S.precision); $("#precisionV").textContent = S.precision; $("#simplify").value = String(S.simplify); simpLabel(); $("#fmt").value = S.fmt; syncBg(); }

const readFiles = async (list) => { for (const file of list) { if (file.type && !/svg|xml|text/.test(file.type) && !/\.svg$/i.test(file.name)) { toast(`${file.name} isn’t an SVG`); continue; } await add(file.name, await file.text()); } };
$("#drop").addEventListener("click", () => $("#fileIn").click()); $("#drop").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#fileIn").click(); } });
addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); document.body.classList.add("svg-over"); } });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) document.body.classList.remove("svg-over"); });
addEventListener("drop", async (e) => { const fs = [...(e.dataTransfer?.files || [])]; document.body.classList.remove("svg-over"); if (!fs.length) return; e.preventDefault(); await readFiles(fs); });
$("#fileIn").addEventListener("change", async (e) => { await readFiles(e.target.files); e.target.value = ""; });
$("#openBtn").addEventListener("click", () => $("#fileIn").click()); $("#addMore").addEventListener("click", () => $("#fileIn").click());
$("#pasteBtn").addEventListener("click", async () => { const t = $("#pasteIn").value.trim(); if (!t) return toast("Paste SVG code first"); await add("pasted.svg", t); $("#pasteIn").value = ""; });
addEventListener("paste", async (e) => { if (e.target.closest?.("input,textarea")) return; const t = e.clipboardData?.getData("text/plain") || ""; if (/<svg[\s>]/i.test(t)) { e.preventDefault(); await add("pasted.svg", t); toast("SVG pasted"); } else { const fs = [...(e.clipboardData?.files || [])].filter((f) => /svg/.test(f.type)); if (fs.length) { e.preventDefault(); await readFiles(fs); } } });
$("#sample").addEventListener("click", async () => { const t = await (await fetch("/logo.svg")).text(); await add("logo.svg", t); });

$("#copyBtn").addEventListener("click", () => cur?.out && copy(outFor(cur), `${FMTS[S.fmt][0]} copied`));
$("#dlBtn").addEventListener("click", () => cur?.out && download(new Blob([outFor(cur)], { type: S.fmt === "svg" ? "image/svg+xml" : "text/plain" }), FMTS[S.fmt][2](cur)));
$("#zipBtn").addEventListener("click", async () => { const X = await import("/assets/kit/export.js"); const ok = FILES.filter((f) => f.out); if (!ok.length) return;
  const names = new Set(), files = ok.map((f) => { let n = FMTS[S.fmt][2](f), i = 2; while (names.has(n)) n = n.replace(/(\.[^.]+)$/, `-${i++}$1`); names.add(n); return { name: n, data: outFor(f) }; });
  if (/^(jsx|tsx|rn|vue|svelte)$/.test(S.fmt)) { const base = (n) => n.replace(/(\.native)?\.(jsx|tsx|vue|svelte)$/, ""), keepExt = /vue|svelte/.test(S.fmt);
    files.push({ name: "index." + (S.fmt === "tsx" ? "ts" : "js"), data: files.map((x) => `export { default as ${base(x.name)} } from "./${keepExt ? x.name : x.name.replace(/\.(jsx|tsx)$/, "")}";`).join("\n") + "\n" }); }
  download(X.makeZip(files), `optimized-svgs-${S.fmt}.zip`); });
$("#sprite").addEventListener("click", () => { const ok = FILES.filter((f) => f.out); if (!ok.length) return;
  const syms = ok.map((f) => { const m = f.out.match(/<svg([^>]*)>([\s\S]*)<\/svg>\s*$/); if (!m) return ""; const vb = m[1].match(/viewBox="([^"]+)"/); return `<symbol id="${slug(f.name)}"${vb ? ` viewBox="${vb[1]}"` : ""}>${m[2]}</symbol>`; }).join("");
  const sp = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${syms}</svg>`;
  download(new Blob([sp], { type: "image/svg+xml" }), "sprite.svg"); toast(`Sprite with ${ok.length} symbols — use <svg><use href="sprite.svg#${slug(ok[0].name)}"/></svg>`); });
$("#clearAll").addEventListener("click", () => { FILES.forEach((x) => x.thumb && URL.revokeObjectURL(x.thumb)); FILES = []; cur = null; COLMAP.clear(); renderList(); renderColours(); });

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "o" || e.key === "O") $("#fileIn").click(); else if ((e.key === "c" || e.key === "C") && cur?.out) copy(outFor(cur), `${FMTS[S.fmt][0]} copied`);
  else if (e.key === "+" || e.key === "=") zoomBy(2); else if (e.key === "-" || e.key === "_") zoomBy(0.5); else if (e.key === "0") setZoom(1);
  else if (e.key === "v" || e.key === "V") setView(S.view === "side" ? "wipe" : "side"); else if (e.key === "l" || e.key === "L") setOutline(!OUTLINED);
  else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && FILES.length > 1) { e.preventDefault(); const i = FILES.indexOf(cur); cur = FILES[(i + (e.key === "ArrowDown" ? 1 : -1) + FILES.length) % FILES.length]; renderList(); show(); }
});
shortcut("+ − 0", "Zoom the previews in, out, fit"); shortcut("V", "Side by side ↔ slider"); shortcut("L", "Outline view (see every path)");
shortcut("O", "Open SVG files"); shortcut("⌘V", "Paste SVG code or files"); shortcut("C", "Copy the output"); shortcut("↑ ↓", "Previous / next file");
command({ t: "Optimise SVG from clipboard", i: "⟨⟩", k: "svg optimize minify svgo clipboard", run: async () => { try { const t = await navigator.clipboard.readText(); if (/<svg/i.test(t)) await add("pasted.svg", t); else toast("No SVG on the clipboard"); } catch { toast("Press ⌘V / Ctrl V on the page instead"); } } });
// ================================================================== colours UI
function renderColours() {
  const all = new Map(); for (const f of FILES) for (const [k, n] of coloursOf(f.src)) all.set(k, (all.get(k) || 0) + n);
  for (const k of [...COLMAP.keys()]) if (!all.has(k)) COLMAP.delete(k);
  const list = [...all].sort((a, b) => b[1] - a[1]);
  const label = (k, was, now) => (COLMAP.has(k) ? `<i style="background:${was}"></i>→ ${now}` : k === "default" ? "Default black" : was);
  $("#colours").innerHTML = list.length ? list.map(([k, n]) => { const was = k === "default" ? "#000000" : k, now = COLMAP.get(k) || was;
    return `<label class="colsw${COLMAP.has(k) ? " changed" : ""}" title="${k === "default" ? "Shapes with no fill are black by default" : k}"><input type="color" value="${now}" data-k="${k}" aria-label="Replace ${k === "default" ? "default black" : k}"><span class="mono">${label(k, was, now)}</span><small>×${n}</small></label>`; }).join("")
    : `<p class="help" style="margin:0">${FILES.length ? "No fixed colours — these files already use currentColor." : "Open files to see their colours."}</p>`;
  $("#resetCols").disabled = !COLMAP.size; $("#brandMap").disabled = !list.length;
  $$("#colours input").forEach((i) => i.addEventListener("input", () => { const k = i.dataset.k, was = k === "default" ? "#000000" : k, v = i.value.toLowerCase();
    if (v === was) COLMAP.delete(k); else COLMAP.set(k, v);
    const lb = i.parentElement; lb.classList.toggle("changed", COLMAP.has(k)); lb.querySelector("span").innerHTML = label(k, was, v);
    $("#resetCols").disabled = !COLMAP.size; rerun(); }));
}
$("#resetCols").addEventListener("click", () => { COLMAP.clear(); renderColours(); rerunAll(); });
const oklab = (hex) => { const c = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
$("#brandMap").addEventListener("click", async () => {
  let pal = []; try { const st = await import("/assets/kit/store.js"); pal = ((await st.get("brand"))?.palette || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)); } catch {}
  if (!pal.length) return toast("Add colours to your Brand Kit first (G then B)");
  const P = pal.map((c) => [c.toLowerCase(), oklab(c)]);
  for (const i of $$("#colours input")) { const k = i.dataset.k, L = oklab(k === "default" ? "#000000" : k); let best = P[0], bd = Infinity;
    for (const p of P) { const d = (p[1][0] - L[0]) ** 2 + (p[1][1] - L[1]) ** 2 + (p[1][2] - L[2]) ** 2; if (d < bd) { bd = d; best = p; } }
    if (best[0] === (k === "default" ? "#000000" : k)) COLMAP.delete(k); else COLMAP.set(k, best[0]); }
  renderColours(); await rerunAll(); toast(`Matched to your ${pal.length} Brand Kit colours`);
});

// ================================================================== compare: side by side / slider, outline, zoom + pan
let OUTLINED = false; const Z = { z: 1, x: 0, y: 0 };
function setView(v) { S.view = v; save(); $("#cmp").hidden = v !== "side"; $("#wipeFig").hidden = v !== "wipe"; $$("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v))); applyZoom(); }
function setOutline(on) { OUTLINED = on; $("#outlineBtn").setAttribute("aria-pressed", String(on)); show(true); }
function setZoom(z) { Z.z = Math.max(1, Math.min(16, z)); if (Z.z === 1) Z.x = Z.y = 0; applyZoom(); }
const zoomBy = (k) => setZoom(Z.z * k);
function applyZoom() {
  $("#zoomV").textContent = Z.z === 1 ? "Fit" : Z.z + "×"; $("#zoomOut").disabled = Z.z === 1; $("#zoomIn").disabled = Z.z >= 16;
  for (const box of $$(".svgbox")) {
    box.classList.toggle("zoomed", Z.z > 1); if (!box.offsetParent) continue;
    const W = box.clientWidth, H = box.clientHeight, w = W - 48, h = H - 48, mx = (w * (Z.z - 1)) / 2, my = (h * (Z.z - 1)) / 2;
    Z.x = Math.max(-mx, Math.min(mx, Z.x)); Z.y = Math.max(-my, Math.min(my, Z.y));
    for (const im of box.querySelectorAll("img")) im.style.cssText = Z.z === 1 ? "" : `position:absolute;max-width:none;width:${w * Z.z}px;height:${h * Z.z}px;left:${(W - w * Z.z) / 2 + Z.x}px;top:${(H - h * Z.z) / 2 + Z.y}px`;
  }
}
const setCut = (p) => { p = Math.max(0, Math.min(100, p)); $("#wipeBox").style.setProperty("--cut", p + "%"); $("#wipe").value = String(Math.round(p)); };
$("#wipe").addEventListener("input", (e) => setCut(+e.target.value));
for (const box of $$(".svgbox")) {
  let drag = null;
  const cutAt = (e) => { const r = box.getBoundingClientRect(); setCut(((e.clientX - r.left) / r.width) * 100); };
  box.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, zx: Z.x, zy: Z.y }; box.setPointerCapture(e.pointerId); if (Z.z === 1 && box.id === "wipeBox") cutAt(e); });
  box.addEventListener("pointermove", (e) => { if (!drag) return; if (Z.z > 1) { Z.x = drag.zx + e.clientX - drag.x; Z.y = drag.zy + e.clientY - drag.y; applyZoom(); } else if (box.id === "wipeBox") cutAt(e); });
  const end = () => (drag = null); box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  box.addEventListener("dblclick", () => setZoom(Z.z === 1 ? 4 : 1));
}
$$("#views button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.v)));
$("#outlineBtn").addEventListener("click", () => setOutline(!OUTLINED));
$("#zoomIn").addEventListener("click", () => zoomBy(2)); $("#zoomOut").addEventListener("click", () => zoomBy(0.5));
new ResizeObserver(() => applyZoom()).observe($("#work"));

// ================================================================== PNG export
async function png(f, scale = S.pngScale) {
  const [w, h] = dims(f.out), W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale));
  const svg = look(f.out).replace(/<svg\b([^>]*)>/i, (m, a) => `<svg${a.replace(/\s(width|height)=("[^"]*"|'[^']*')/g, "")} width="${W}" height="${H}">`);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), im = new Image();
  try { im.src = url; await im.decode(); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
  if (S.pngWhite) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); } g.drawImage(im, 0, 0, W, H);
  return new Promise((r) => c.toBlob(r, "image/png"));
}
const pngName = (f) => `${slug(f.name)}${S.pngScale > 1 ? "@" + S.pngScale + "x" : ""}.png`;
function pngInfo() { $$("#pngScale button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.v === S.pngScale))); $("#pngWhite").checked = S.pngWhite;
  $("#pngInfo").textContent = cur?.out ? dims(cur.out).map((x) => Math.round(x * S.pngScale)).join(" × ") + " px" : ""; }
$$("#pngScale button").forEach((b) => b.addEventListener("click", () => { S.pngScale = +b.dataset.v; save(); pngInfo(); }));
$("#pngWhite").addEventListener("change", (e) => { S.pngWhite = e.target.checked; save(); });
$("#pngBtn").addEventListener("click", async () => { if (!cur?.out) return; try { download(await png(cur), pngName(cur)); } catch { toast("This SVG can’t be drawn as an image (external files or fonts?)"); } });
$("#pngCopy").addEventListener("click", async () => { if (!cur?.out) return; try { await navigator.clipboard.write([new ClipboardItem({ "image/png": png(cur) })]); toast("PNG copied — paste it into Figma, Slack or a doc"); } catch { toast("Your browser blocked image copy — use Download PNG"); } });
$("#pngZip").addEventListener("click", async () => { const X = await import("/assets/kit/export.js"), files = [];
  for (const f of FILES.filter((x) => x.out)) { try { files.push({ name: pngName(f), data: new Uint8Array(await (await png(f)).arrayBuffer()) }); } catch {} }
  if (files.length) download(X.makeZip(files), `svgs-png-${S.pngScale}x.zip`); });

// ================================================================== code tabs: output / editable source
let srcT = 0;
function setTab(t) { $$("#codeTabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === t))); $("#code").hidden = t !== "out"; $("#srcEdit").hidden = t !== "src"; $("#fmt").hidden = t !== "out"; }
$$("#codeTabs button").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.v)));
$("#srcEdit").addEventListener("input", (e) => { const f = cur; if (!f) return; clearTimeout(srcT);
  srcT = setTimeout(async () => { f.src = e.target.value; await run(f); renderList(); renderColours(); show(true); }, 250); });

sync(); renderList(); renderColours(); setView(S.view === "wipe" ? "wipe" : "side"); setCut(50); setTab("out"); pngInfo();

// fetch the optimiser (≈190 KB gzipped) when the visitor starts doing something, or once the page is idle
{ const warm = () => { loadSvgo(); for (const t of ["pointerdown", "dragenter", "keydown", "paste"]) removeEventListener(t, warm, true); };
  for (const t of ["pointerdown", "dragenter", "keydown", "paste"]) addEventListener(t, warm, { capture: true, passive: true });
  setTimeout(() => (window.requestIdleCallback || setTimeout)(warm), 3000); }
