// SVG Optimizer — eternldraft. SVGO 4 (vendored, MIT) in the browser: batch optimise, visual diff check, gzip sizes,
// and hand-off as SVG, data URI, base64, CSS background, React / React Native-free JSX, Vue, <img> or a ZIP.
const { $, $$, toast, copy, download, command, shortcut } = window.ED;
const KEY = "ed-svg-v1";
let svgo = null;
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
const DEF = { precision: 3, ...Object.fromEntries(OPTS.map(([k, , , v]) => [k, v])), bg: "checker", fmt: "svg" };
let S = { ...DEF }; try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch {}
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

// ================================================================== files
/** files: { id, name, src, out, err, gz0, gz1, diff } */
let FILES = [], cur = null, seq = 0;
const enc = new TextEncoder(), bytes = (s) => enc.encode(s).length;
const fmtB = (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB");
async function gz(s) { try { const b = await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer(); return b.byteLength; } catch { return null; } }
async function add(name, src) {
  if (!/<svg[\s>]/i.test(src)) return toast(`${name} doesn’t look like an SVG`);
  const f = { id: ++seq, name: /\.svg$/i.test(name) ? name : name + ".svg", src }; FILES.push(f); await run(f); if (!cur || FILES.length === 1) cur = f; renderList(); show();
}
async function run(f) {
  const { optimize } = await loadSvgo();
  try { f.out = optimize(f.src, config(f.name, f.src)).data; f.err = null; } catch (e) { f.out = null; f.err = e.message?.split("\n")[0] || String(e); }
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
  try { const [a, b] = await Promise.all([raster(look(f.src)), raster(look(f.out))]); if (a.width !== b.width || a.height !== b.height) return (f.diff = { size: true });
    let n = 0, tot = 0; for (let i = 0; i < a.data.length; i += 4) { if (a.data[i + 3] || b.data[i + 3]) tot++; if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2]), Math.abs(a.data[i + 3] - b.data[i + 3])) > 40) n++; }
    f.diff = { p: tot ? n / tot : 0 }; } catch { f.diff = { fail: true }; }
  return f.diff;
}

// ================================================================== output formats
function toJSX(svg, name, ts = false) {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml"), root = doc.documentElement; if (root.nodeName === "parsererror") throw new Error("Can’t parse this SVG");
  const keep = /^(data-|aria-)/, map = { class: "className", for: "htmlFor", "xlink:href": "xlinkHref", "xml:space": "xmlSpace", "xmlns:xlink": "xmlnsXlink", "xml:lang": "xmlLang" };
  const camel = (a) => map[a] || (keep.test(a) ? a : a.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase()));
  const esc = (t) => t.replace(/[{}<>]/g, (c) => `{"${c}"}`);
  const styleObj = (s) => "{{ " + s.split(";").map((d) => d.trim()).filter(Boolean).map((d) => { const i = d.indexOf(":"), k = d.slice(0, i).trim(), v = d.slice(i + 1).trim(); return `${k.startsWith("--") ? JSON.stringify(k) : k.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}: ${JSON.stringify(v)}`; }).join(", ") + " }}";
  const walk = (n, d) => {
    if (n.nodeType === 3) { const t = n.nodeValue; return t.trim() ? "  ".repeat(d) + esc(t.trim()) : ""; }
    if (n.nodeType !== 1) return "";
    const attrs = [...n.attributes].filter((a) => a.name !== "xmlns:xlink" || /xlink:/.test(svg)).map((a) => a.name === "style" ? `style=${styleObj(a.value)}` : `${camel(a.name)}=${JSON.stringify(a.value)}`);
    if (n === root) attrs.push("{...props}");
    const tag = n.nodeName === "style" ? "style" : n.nodeName, inner = n.nodeName === "style" ? ["  ".repeat(d + 1) + "{`" + n.textContent.replace(/`/g, "\\`") + "`}"] : [...n.childNodes].map((c) => walk(c, d + 1)).filter(Boolean);
    const open = `${"  ".repeat(d)}<${tag}${attrs.length ? " " + attrs.join(" ") : ""}`;
    if (n.nodeName !== "style" && n.childNodes.length === 1 && n.firstChild.nodeType === 3 && n.firstChild.nodeValue.trim()) return `${open}>${esc(n.firstChild.nodeValue.trim())}</${tag}>`;
    return inner.length ? `${open}>\n${inner.join("\n")}\n${"  ".repeat(d)}</${tag}>` : `${open} />`;
  };
  const C = pascal(name);
  return ts ? `import type { SVGProps } from "react";\n\nexport default function ${C}(props: SVGProps<SVGSVGElement>) {\n  return (\n${walk(root, 2)}\n  );\n}\n` : `export default function ${C}(props) {\n  return (\n${walk(root, 2)}\n  );\n}\n`;
}
const dataUri = (s) => "data:image/svg+xml," + s.replace(/"/g, "'").replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E").replace(/\s+/g, " ").replace(/[\r\n]/g, "");
const b64 = (s) => "data:image/svg+xml;base64," + btoa(String.fromCharCode(...enc.encode(s)));
const FMTS = {
  svg: ["SVG", (f) => f.out, (f) => f.name.replace(/\.svg$/i, ".min.svg")],
  jsx: ["React (JSX)", (f) => toJSX(f.out, f.name), (f) => pascal(f.name) + ".jsx"],
  tsx: ["React (TSX)", (f) => toJSX(f.out, f.name, true), (f) => pascal(f.name) + ".tsx"],
  vue: ["Vue component", (f) => `<template>\n  ${f.out.replace(/<svg /, '<svg v-bind="$attrs" ')}\n</template>\n`, (f) => pascal(f.name) + ".vue"],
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
  $("#empty").hidden = !!FILES.length; $("#work").hidden = !FILES.length; $("#batch").hidden = FILES.length < 2;
  const a = FILES.reduce((s, f) => s + bytes(f.src), 0), b = FILES.reduce((s, f) => s + (f.out ? bytes(f.out) : bytes(f.src)), 0);
  $("#total").innerHTML = FILES.length ? `<b>${FILES.length} file${FILES.length > 1 ? "s" : ""}</b> · ${fmtB(a)} → ${fmtB(b)} <span class="save">−${a ? Math.round((1 - b / a) * 100) : 0}%</span>` : "";
  $("#flist").innerHTML = FILES.map((f) => { const s0 = bytes(f.src), s1 = f.out ? bytes(f.out) : s0; return `<li data-id="${f.id}"${f === cur ? ' aria-current="true"' : ""}>
    <img alt="" src="${f.out ? URL.createObjectURL(new Blob([look(f.out)], { type: "image/svg+xml" })) : ""}"><span class="nm">${f.name.replace(/[<&]/g, "")}</span>
    <span class="sz">${f.err ? `<em class="bad">Error</em>` : `${fmtB(s0)} → ${fmtB(s1)} <b class="save">−${Math.max(0, Math.round((1 - s1 / s0) * 100))}%</b>`}</span>
    <button class="icon-btn" data-rm aria-label="Remove ${f.name.replace(/"/g, "")}">✕</button></li>`; }).join("");
  $$("#flist li").forEach((li) => { li.addEventListener("click", (e) => { const f = FILES.find((x) => x.id === +li.dataset.id); if (e.target.closest("[data-rm]")) { FILES = FILES.filter((x) => x !== f); if (cur === f) cur = FILES[0] || null; renderList(); show(); return; } cur = f; renderList(); show(); }); });
}
let urls = [];
async function show() {
  urls.forEach(URL.revokeObjectURL); urls = []; const f = cur; if (!f) return;
  const u = (s) => { const x = URL.createObjectURL(new Blob([s], { type: "image/svg+xml" })); urls.push(x); return x; };
  $("#imgA").src = u(look(f.src)); $("#imgB").src = f.out ? u(look(f.out)) : "";
  const nSym = (f.src.match(/<symbol[\s>]/gi) || []).length; $("#spriteNote").hidden = !nSym; $("#spriteNote").textContent = nSym ? `Sprite · ${nSym} symbol${nSym > 1 ? "s" : ""} — IDs and unused symbols are kept` : "";
  const s0 = bytes(f.src), s1 = f.out ? bytes(f.out) : s0;
  $("#szA").textContent = `${fmtB(s0)}${f.gz0 ? " · " + fmtB(f.gz0) + " gzip" : ""}`; $("#szB").textContent = f.out ? `${fmtB(s1)}${f.gz1 ? " · " + fmtB(f.gz1) + " gzip" : ""}` : "—";
  $("#saved").textContent = f.out ? `−${Math.max(0, Math.round((1 - s1 / s0) * 100))}%` : ""; $("#err").hidden = !f.err; $("#err").textContent = f.err ? "SVGO couldn’t read this file: " + f.err : "";
  $("#code").textContent = f.out ? outFor(f) : ""; $("#codeSize").textContent = f.out ? fmtB(bytes(outFor(f))) : "";
  $("#dims").textContent = f.out ? dims(f.out).map((x) => +(+x).toFixed(2)).join(" × ") : "";
  $("#check").className = "badge"; $("#check").textContent = "Checking…"; const d = await diff(f); if (cur !== f) return;
  if (!d) { $("#check").textContent = ""; return; }
  if (d.fail) { $("#check").textContent = "Couldn’t compare (uses external files or fonts)"; return; }
  if (d.size) { $("#check").className = "badge bad"; $("#check").textContent = "Size changed — keep width/height if you need a fixed size"; return; }
  $("#check").className = "badge " + (d.p < 0.005 ? "good" : "bad"); $("#check").textContent = d.p < 0.005 ? (d.p ? `Looks identical (${(d.p * 100).toFixed(2)}% pixels shifted)` : "Pixel-identical") : `${(d.p * 100).toFixed(1)}% of pixels differ — raise precision`;
}

// controls
const h = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
$("#opts").innerHTML = OPTS.map(([k, label, help]) => `<label class="row sw" title="${h(help)}"><span>${h(label)}<small>${h(help)}</small></span><input type="checkbox" id="o-${k}"></label>`).join("");
for (const [k] of OPTS) $("#o-" + k).addEventListener("change", (e) => { S[k] = e.target.checked; save(); rerun(); });
$("#precision").addEventListener("input", (e) => { S.precision = +e.target.value; $("#precisionV").textContent = S.precision; save(); rerun(); });
$("#fmt").innerHTML = Object.entries(FMTS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join("");
$("#fmt").addEventListener("change", (e) => { S.fmt = e.target.value; save(); show(); });
$$("#bgs button").forEach((b) => b.addEventListener("click", () => { S.bg = b.dataset.v; save(); syncBg(); }));
function syncBg() { $$("#bgs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === S.bg))); $$(".svgpv").forEach((el) => (el.dataset.bg = S.bg)); }
function sync() { for (const [k] of OPTS) $("#o-" + k).checked = !!S[k]; $("#precision").value = String(S.precision); $("#precisionV").textContent = S.precision; $("#fmt").value = S.fmt; syncBg(); }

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
  if (S.fmt === "jsx" || S.fmt === "tsx") files.push({ name: "index." + (S.fmt === "tsx" ? "ts" : "js"), data: files.map((x) => `export { default as ${x.name.replace(/\.[jt]sx$/, "")} } from "./${x.name.replace(/\.[jt]sx$/, "")}";`).join("\n") + "\n" });
  download(X.makeZip(files), `optimized-svgs-${S.fmt}.zip`); });
$("#sprite").addEventListener("click", () => { const ok = FILES.filter((f) => f.out); if (!ok.length) return;
  const syms = ok.map((f) => { const m = f.out.match(/<svg([^>]*)>([\s\S]*)<\/svg>\s*$/); if (!m) return ""; const vb = m[1].match(/viewBox="([^"]+)"/); return `<symbol id="${slug(f.name)}"${vb ? ` viewBox="${vb[1]}"` : ""}>${m[2]}</symbol>`; }).join("");
  const sp = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">${syms}</svg>`;
  download(new Blob([sp], { type: "image/svg+xml" }), "sprite.svg"); toast(`Sprite with ${ok.length} symbols — use <svg><use href="sprite.svg#${slug(ok[0].name)}"/></svg>`); });
$("#clearAll").addEventListener("click", () => { FILES = []; cur = null; renderList(); });

addEventListener("keydown", (e) => {
  if (e.target.closest?.("input,select,textarea") || e.metaKey || e.ctrlKey || $(".sheet-ovl")) return;
  if (e.key === "o" || e.key === "O") $("#fileIn").click(); else if ((e.key === "c" || e.key === "C") && cur?.out) copy(outFor(cur), `${FMTS[S.fmt][0]} copied`);
  else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && FILES.length > 1) { e.preventDefault(); const i = FILES.indexOf(cur); cur = FILES[(i + (e.key === "ArrowDown" ? 1 : -1) + FILES.length) % FILES.length]; renderList(); show(); }
});
shortcut("O", "Open SVG files"); shortcut("⌘V", "Paste SVG code or files"); shortcut("C", "Copy the output"); shortcut("↑ ↓", "Previous / next file");
command({ t: "Optimise SVG from clipboard", i: "⟨⟩", k: "svg optimize minify svgo clipboard", run: async () => { try { const t = await navigator.clipboard.readText(); if (/<svg/i.test(t)) await add("pasted.svg", t); else toast("No SVG on the clipboard"); } catch { toast("Press ⌘V / Ctrl V on the page instead"); } } });
sync(); renderList();
// fetch the optimiser (≈190 KB gzipped) when the visitor starts doing something, or once the page is idle
{ const warm = () => { loadSvgo(); for (const t of ["pointerdown", "dragenter", "keydown", "paste"]) removeEventListener(t, warm, true); };
  for (const t of ["pointerdown", "dragenter", "keydown", "paste"]) addEventListener(t, warm, { capture: true, passive: true });
  setTimeout(() => (window.requestIdleCallback || setTimeout)(warm), 3000); }
