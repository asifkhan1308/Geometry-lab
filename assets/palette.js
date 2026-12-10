// Palette — eternldraft. Image → palette (k-means in OKLab), OKLCH scales, WCAG contrast, swatch & token exports.
(() => {
  "use strict";
  const { $, $$, copy, toast, download, dropZone, paintAll, stamp } = window.ED;

  // ------------------------------------------------------------ colour maths
  const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const l2s = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  function rgb2lab([r, g, b]) {
    r = s2l(r / 255); g = s2l(g / 255); b = s2l(b / 255);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function lab2lin([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  const inGamut = (lin) => lin.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  const lab2rgb = (lab) => lab2lin(lab).map((v) => Math.round(clamp(l2s(clamp(v))) * 255));
  const lch2lab = ([L, C, H]) => [L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180)];
  const lab2lch = ([L, a, b]) => [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
  function lchToRgbFit([L, C, H]) { let lo = 0, hi = C; if (inGamut(lab2lin(lch2lab([L, C, H])))) return lab2rgb(lch2lab([L, C, H])); for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (inGamut(lab2lin(lch2lab([L, m, H])))) lo = m; else hi = m; } return lab2rgb(lch2lab([L, lo, H])); }
  const hex = (rgb) => "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  const unhex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (rgb) => { const [r, g, b] = rgb.map((v) => s2l(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const oklchStr = (rgb) => { const [L, C, H] = lab2lch(rgb2lab(rgb)); return `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${C < 0.002 ? 0 : H.toFixed(1)})`; };
  function hsl(rgb) { const [r, g, b] = rgb.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0, s = 0; if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; } return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`; }
  const HUE_NAMES = [[20, "red"], [45, "orange"], [70, "amber"], [100, "yellow"], [140, "lime"], [170, "green"], [200, "teal"], [230, "cyan"], [265, "blue"], [295, "indigo"], [325, "violet"], [350, "magenta"], [361, "red"]];
  function colourName(rgb) { const [L, C, H] = lab2lch(rgb2lab(rgb)); if (C < 0.03) return L > 0.9 ? "white" : L < 0.22 ? "black" : L > 0.6 ? "silver" : "grey"; const n = HUE_NAMES.find(([h]) => H < h)[1]; return (L < 0.4 ? "deep-" : L > 0.82 ? "pale-" : "") + (C < 0.07 ? "dusty-" : "") + n; }

  // ------------------------------------------------------------ state
  const S = { colors: [], locked: [], pins: [], count: 6, mood: "balanced", naming: "role", tab: "CSS", sel: 0, space: "oklch" };
  let pixels = null, imgW = 0, imgH = 0;
  const cv = $("#srcCv"), ctx = cv.getContext("2d", { willReadFrequently: true });

  async function loadImage(src, name) {
    const img = new Image(); img.decoding = "async"; img.src = src; await img.decode();
    const k = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const sk = Math.min(1, 160 / Math.max(cv.width, cv.height)), c2 = document.createElement("canvas"); c2.width = Math.max(1, Math.round(cv.width * sk)); c2.height = Math.max(1, Math.round(cv.height * sk));
    const x2 = c2.getContext("2d"); x2.drawImage(cv, 0, 0, c2.width, c2.height);
    pixels = x2.getImageData(0, 0, c2.width, c2.height).data; imgW = c2.width; imgH = c2.height;
    $("#srcName").textContent = name; S.locked = []; extract();
  }

  // k-means++ in OKLab with weighting by mood
  function extract() {
    if (!pixels) return;
    const pts = [];
    for (let i = 0; i < pixels.length; i += 4) { if (pixels[i + 3] < 128) continue; const rgb = [pixels[i], pixels[i + 1], pixels[i + 2]]; pts.push({ lab: rgb2lab(rgb), rgb, x: (i / 4) % imgW, y: Math.floor(i / 4 / imgW) }); }
    const K = Math.min(24, Math.max(S.count * 3, 12)), rnd = mulberry(7);
    const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    let cent = [pts[Math.floor(rnd() * pts.length)].lab];
    while (cent.length < K) { const ds = pts.map((p) => Math.min(...cent.map((c) => d2(p.lab, c)))), tot = ds.reduce((a, b) => a + b, 0); let r = rnd() * tot, i = 0; while ((r -= ds[i]) > 0 && i < ds.length - 1) i++; cent.push(pts[i].lab); }
    let asg = new Array(pts.length).fill(0);
    for (let it = 0; it < 14; it++) {
      asg = pts.map((p) => { let b = 0, bd = Infinity; cent.forEach((c, j) => { const d = d2(p.lab, c); if (d < bd) { bd = d; b = j; } }); return b; });
      const sum = cent.map(() => [0, 0, 0, 0]); pts.forEach((p, i) => { const s = sum[asg[i]]; s[0] += p.lab[0]; s[1] += p.lab[1]; s[2] += p.lab[2]; s[3]++; });
      cent = sum.map((s, j) => (s[3] ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : cent[j]));
    }
    const clusters = cent.map((c, j) => { const members = pts.filter((_, i) => asg[i] === j); return { lab: c, n: members.length, members }; }).filter((c) => c.n > 0);
    const score = (c) => { const [L, C] = lab2lch(c.lab), share = c.n / pts.length; return S.mood === "vivid" ? C * 3 + share * 0.3 : S.mood === "dominant" ? share : S.mood === "muted" ? share * (C < 0.08 ? 2 : 0.4) + (1 - Math.abs(L - 0.6)) * 0.05 : share * 0.6 + C * 1.4 + (L > 0.15 && L < 0.95 ? 0.05 : 0); };
    clusters.sort((a, b) => score(b) - score(a));
    const picked = [];
    for (const c of clusters) { if (picked.length >= S.count) break; if (picked.every((p) => Math.sqrt(d2(p.lab, c.lab)) > 0.07)) picked.push(c); }
    for (const c of clusters) { if (picked.length >= S.count) break; if (!picked.includes(c)) picked.push(c); }
    const next = [], pins = [];
    for (let i = 0; i < S.count; i++) {
      if (S.locked[i] && S.colors[i]) { next.push(S.colors[i]); pins.push(S.pins[i] || null); continue; }
      const c = picked.shift(); if (!c) break;
      let best = c.members[0], bd = Infinity; for (const m of c.members) { const d = d2(m.lab, c.lab); if (d < bd) { bd = d; best = m; } }
      next.push(lab2rgb(c.lab)); pins.push({ x: best.x / imgW, y: best.y / imgH });
    }
    S.colors = next; S.pins = pins; render();
  }
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function harmony(kind) {
    const [L, C, H] = lab2lch(rgb2lab(unhex($("#base").value))), cc = Math.max(C, 0.08);
    const hues = { mono: [0, 0, 0, 0, 0], analog: [-40, -20, 0, 20, 40], comp: [0, 0, 180, 180, 0], split: [0, 150, 210, 0, 150], triad: [0, 120, 240, 0, 120], tetrad: [0, 90, 180, 270, 0] }[kind];
    const Ls = kind === "mono" ? [0.25, 0.42, L, 0.78, 0.93] : [L, L, L, 0.92, 0.2];
    S.colors = hues.map((h, i) => lchToRgbFit([Ls[i] ?? L, i >= 3 && kind !== "tetrad" ? cc * 0.35 : cc, (H + h + 360) % 360])).slice(0, Math.max(3, Math.min(5, S.count)));
    S.locked = []; S.pins = []; render();
  }

  // ------------------------------------------------------------ names
  const ROLES = ["primary", "secondary", "accent", "neutral", "surface", "highlight", "support", "muted", "deep", "glow"];
  function names() {
    const used = {};
    return S.colors.map((c, i) => {
      let n = S.naming === "role" ? ROLES[i] : S.naming === "index" ? `color-${i + 1}` : colourName(c);
      if (used[n]) n += "-" + ++used[n]; else used[n] = 1; return n;
    });
  }
  const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  const SCALE_L = [0.975, 0.94, 0.88, 0.8, 0.71, 0.62, 0.53, 0.44, 0.36, 0.28, 0.2];
  function scale(rgb) { const [, C, H] = lab2lch(rgb2lab(rgb)); return SCALE_L.map((L, i) => hex(lchToRgbFit([L, C * (1 - Math.abs(i - 5) / 9), H]))); }

  // ------------------------------------------------------------ render
  function render() {
    const nm = names();
    // swatches
    $("#sw").innerHTML = S.colors.map((c, i) => `<div class="swatch" style="${i === S.sel ? "outline:1px solid var(--ink);outline-offset:1px" : ""}"><div class="c" style="background:${hex(c)}"><button class="lk" data-lock="${i}" aria-pressed="${!!S.locked[i]}" aria-label="Lock ${nm[i]}">◆</button><input type="color" value="${hex(c).toLowerCase()}" data-edit="${i}" aria-label="Edit ${nm[i]}"></div><div class="m"><b data-copy="${hex(c)}">${hex(c)}</b><span>${nm[i]}</span><span>${oklchStr(c)}</span><span>rgb(${c.join(" ")})</span></div></div>`).join("");
    $$("[data-edit]").forEach((e) => { e.addEventListener("focus", () => { S.sel = +e.dataset.edit; }); e.addEventListener("input", () => { S.colors[+e.dataset.edit] = unhex(e.value); S.locked[+e.dataset.edit] = true; renderSoon(); }); });
    $$("[data-lock]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); const i = +b.dataset.lock; S.locked[i] = !S.locked[i]; S.sel = i; render(); }));
    $$("[data-copy]").forEach((b) => b.addEventListener("click", () => copy(b.dataset.copy, b.dataset.copy + " copied")));
    // pins
    $$(".pin").forEach((p) => p.remove());
    S.pins.forEach((p, i) => { if (!p) return; const d = document.createElement("span"); d.className = "pin"; d.style.left = p.x * 100 + "%"; d.style.top = p.y * 100 + "%"; d.style.background = hex(S.colors[i]); $("#src").appendChild(d); });
    // scales
    $("#scales").innerHTML = `<div class="steps"><span></span>${SCALE_STEPS.map((s) => `<span>${s}</span>`).join("")}</div>` + S.colors.map((c, i) => `<div class="scale"><span>${nm[i]}</span>${scale(c).map((h) => `<i style="background:${h}" data-h="${h}"></i>`).join("")}</div>`).join("");
    $$("#scales i").forEach((e) => e.addEventListener("click", () => copy(e.dataset.h, e.dataset.h + " copied")));
    // contrast
    const head = `<tr><th scope="col"><span class="sr">Text \\ background</span></th>${S.colors.map((c, i) => `<th scope="col"><i style="background:${hex(c)}"></i><span class="sr">${nm[i]} ${hex(c)} background</span></th>`).join("")}</tr>`;
    $("#cx").innerHTML = `<table aria-label="Contrast ratios, rows are text colours, columns are backgrounds">${head}${S.colors.map((t) => `<tr><th scope="row"><i style="background:${hex(t)}"></i><span class="sr">${hex(t)} text</span></th>${S.colors.map((b) => { const r = contrast(t, b), g = r >= 7 ? "AAA" : r >= 4.5 ? "AA" : r >= 3 ? "AA LARGE" : "FAIL"; return `<td style="background:${hex(b)};color:${hex(t)}">${r.toFixed(1)}<small>${t === b ? "—" : g}</small></td>`; }).join("")}</tr>`).join("")}</table>`;
    // gradient
    $("#grad").style.background = gradCSS();
    // mockups: pick the best background/text pair
    const byL = [...S.colors].sort((a, b) => lum(a) - lum(b)), dark = byL[0], light = byL[byL.length - 1];
    const W = [255, 255, 255], K = [0, 0, 0], best = (bg, ...c) => c.reduce((a, x) => (contrast(x, bg) > contrast(a, bg) ? x : a));
    const readable = (fg, bg) => (contrast(fg, bg) >= 4.5 ? fg : best(bg, fg, W, K));
    const acc = [...S.colors].sort((a, b) => lab2lch(rgb2lab(b))[1] - lab2lch(rgb2lab(a))[1])[0], btnTxt = best(acc, dark, light, W, K);
    const txt = readable(light, dark), accTxt = readable(acc, dark), postBg = S.colors.reduce((a, c) => a + lum(c), 0) / S.colors.length;
    $("#mock").innerHTML = `<div class="ui" style="background:${hex(dark)};color:${hex(txt)}"><span class="lbl" style="color:${hex(accTxt)}">New release</span><span class="h">Colour that holds together.</span><p>Contrast ${contrast(light, dark).toFixed(1)}:1 between your lightest and darkest colour${contrast(light, dark) < 4.5 ? " — below 4.5:1, so text falls back to " + (txt === W ? "white" : "black") : ""}.</p><span class="b" style="background:${hex(acc)};color:${hex(btnTxt)}">Get started</span></div><div class="post" style="background:${gradCSS(135)};color:${hex(postBg < 0.25 ? light : dark)}" aria-hidden="true">ETERNL<br>DRAFT</div>`;
    renderEx(); save();
  }
  let rT; const renderSoon = () => { clearTimeout(rT); rT = setTimeout(render, 60); };
  const gradCSS = (deg = 90) => `linear-gradient(${deg}deg in ${S.space}, ${S.colors.map(hex).join(", ")})`;

  // ------------------------------------------------------------ exports
  const TABS = ["CSS", "Tailwind", "SCSS", "Tokens (DTCG)", "Tokens Studio", "Swift", "Compose"];
  function exports() {
    const nm = names(), H = S.colors.map(hex), sc = S.colors.map(scale);
    const css = `:root {\n${nm.map((n, i) => `  --${n}: ${H[i]};`).join("\n")}\n\n${nm.map((n, i) => sc[i].map((h, j) => `  --${n}-${SCALE_STEPS[j]}: ${h};`).join("\n")).join("\n\n")}\n}\n\n/* gradient */\n.gradient { background: ${gradCSS()}; }`;
    const tw = `// tailwind.config.js\nmodule.exports = {\n  theme: { extend: { colors: {\n${nm.map((n, i) => `    "${n}": {\n      DEFAULT: "${H[i]}",\n${sc[i].map((h, j) => `      ${SCALE_STEPS[j]}: "${h}",`).join("\n")}\n    },`).join("\n")}\n  } } }\n};\n\n/* Tailwind v4 (CSS) */\n@theme {\n${nm.map((n, i) => `  --color-${n}: ${H[i]};`).join("\n")}\n}`;
    const scss = nm.map((n, i) => `$${n}: ${H[i]};`).join("\n") + `\n\n$palette: (\n${nm.map((n, i) => `  "${n}": (${sc[i].map((h, j) => `${SCALE_STEPS[j]}: ${h}`).join(", ")}),`).join("\n")}\n);`;
    const dtcg = JSON.stringify({ color: Object.fromEntries(nm.map((n, i) => [n, { $type: "color", $value: H[i], ...Object.fromEntries(sc[i].map((h, j) => [SCALE_STEPS[j], { $type: "color", $value: h }])) }])) }, null, 2);
    const ts = JSON.stringify({ global: Object.fromEntries(nm.map((n, i) => [n, { value: H[i], type: "color" }])) }, null, 2);
    const camel = (n) => n.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    const swift = `import SwiftUI\n\nextension Color {\n${nm.map((n, i) => { const [r, g, b] = S.colors[i].map((v) => (v / 255).toFixed(3)); return `    static let ${camel(n)} = Color(red: ${r}, green: ${g}, blue: ${b})`; }).join("\n")}\n}`;
    const comp = `import androidx.compose.ui.graphics.Color\n\n${nm.map((n, i) => `val ${camel(n).replace(/^./, (c) => c.toUpperCase())} = Color(0xFF${H[i].slice(1)})`).join("\n")}`;
    return { CSS: css, Tailwind: tw, SCSS: scss, "Tokens (DTCG)": dtcg, "Tokens Studio": ts, Swift: swift, Compose: comp };
  }
  function renderEx() {
    $("#exTabs").innerHTML = TABS.map((t) => `<button role="tab" aria-selected="${t === S.tab}" data-t="${t}">${t}</button>`).join("");
    $$("#exTabs button").forEach((b) => b.addEventListener("click", () => { S.tab = b.dataset.t; renderEx(); }));
    $("#exOut").textContent = exports()[S.tab];
  }
  $("#exCopy").addEventListener("click", () => copy($("#exOut").textContent, S.tab + " copied"));
  $("#gradCopy").addEventListener("click", () => copy(`background: ${gradCSS()};`, "Gradient copied"));

  function ase() {   // Adobe Swatch Exchange v1.0, RGB global colours
    const nm = names(), blocks = [];
    for (let i = 0; i < S.colors.length; i++) {
      const name = nm[i] + "\0", nl = name.length, len = 2 + nl * 2 + 4 + 12 + 2, b = new DataView(new ArrayBuffer(6 + len));
      b.setUint16(0, 0x0001); b.setUint32(2, len); b.setUint16(6, nl); let o = 8;
      for (const ch of name) { b.setUint16(o, ch.charCodeAt(0)); o += 2; }
      "RGB ".split("").forEach((ch) => b.setUint8(o++, ch.charCodeAt(0)));
      S.colors[i].forEach((v) => { b.setFloat32(o, v / 255); o += 4; });
      b.setUint16(o, 0); blocks.push(b.buffer);
    }
    const h = new DataView(new ArrayBuffer(12)); "ASEF".split("").forEach((c, i) => h.setUint8(i, c.charCodeAt(0))); h.setUint16(4, 1); h.setUint16(6, 0); h.setUint32(8, blocks.length);
    return new Blob([h.buffer, ...blocks], { type: "application/octet-stream" });
  }
  function svgSheet() {
    const nm = names(), w = 220, h = 300, W = S.colors.length * w;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" font-family="Helvetica, Arial, sans-serif">${S.colors.map((c, i) => `<g transform="translate(${i * w} 0)"><rect width="${w}" height="220" fill="${hex(c)}"/><rect y="220" width="${w}" height="80" fill="#ffffff"/><text x="14" y="252" font-size="18" font-weight="700" fill="#111">${hex(c)}</text><text x="14" y="276" font-size="12" fill="#666">${nm[i]} · rgb ${c.join(" ")}</text></g>`).join("")}</svg>`;
  }
  $("#aseBtn").addEventListener("click", () => download(ase(), `eternldraft-palette-${stamp()}.ase`));
  $("#gplBtn").addEventListener("click", () => { const nm = names(); download(new Blob([`GIMP Palette\nName: eternldraft ${stamp()}\nColumns: ${S.colors.length}\n#\n` + S.colors.map((c, i) => `${c.map((v) => String(v).padStart(3)).join(" ")}\t${nm[i]}`).join("\n") + "\n"], { type: "text/plain" }), `eternldraft-palette-${stamp()}.gpl`); });
  $("#svgBtn").addEventListener("click", () => download(new Blob([svgSheet()], { type: "image/svg+xml" }), `eternldraft-palette-${stamp()}.svg`));
  $("#pngBtn").addEventListener("click", async () => {
    const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgSheet()); await img.decode();
    const c = document.createElement("canvas"); c.width = img.width * 2; c.height = img.height * 2; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob((b) => download(b, `eternldraft-palette-${stamp()}.png`));
  });

  // ------------------------------------------------------------ events
  dropZone($("#drop"), "image/*", (f) => { const u = URL.createObjectURL(f); loadImage(u, f.name).catch(() => toast("Could not read that image")); });
  addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/")); if (f) loadImage(URL.createObjectURL(f), "pasted image"); });
  $("#src").addEventListener("click", (e) => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const d = ctx.getImageData(Math.floor(x * cv.width), Math.floor(y * cv.height), 1, 1).data;
    const i = Math.min(S.sel, S.colors.length - 1); S.colors[i] = [d[0], d[1], d[2]]; S.pins[i] = { x, y }; S.locked[i] = true; render(); toast(`${names()[i]} → ${hex(S.colors[i])} (locked)`);
  });
  $("#sw").addEventListener("pointerdown", (e) => { const s = e.target.closest(".swatch"); if (s) S.sel = [...$("#sw").children].indexOf(s); });
  $("#count").addEventListener("input", (e) => { S.count = +e.target.value; $("#countV").textContent = S.count; extractSoon(); });
  let eT; const extractSoon = () => { clearTimeout(eT); eT = setTimeout(extract, 120); };
  $("#mood").addEventListener("change", (e) => { S.mood = e.target.value; S.locked = []; extract(); });
  $("#naming").addEventListener("change", (e) => { S.naming = e.target.value; render(); });
  $("#gradSpace").addEventListener("change", (e) => { S.space = e.target.value; render(); });
  $$("#harm .chip").forEach((b) => b.addEventListener("click", () => { $$("#harm .chip").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); harmony(b.dataset.h); }));
  $("#shuffleBtn").addEventListener("click", () => { const free = S.colors.map((_, i) => i).filter((i) => !S.locked[i]); const vals = free.map((i) => S.colors[i]).sort(() => Math.random() - 0.5); free.forEach((i, k) => (S.colors[i] = vals[k])); render(); });
  $("#sortBtn").addEventListener("click", () => { const idx = S.colors.map((c, i) => i).sort((a, b) => lum(S.colors[b]) - lum(S.colors[a])); S.colors = idx.map((i) => S.colors[i]); S.pins = idx.map((i) => S.pins[i]); S.locked = idx.map((i) => S.locked[i]); render(); });

  // ------------------------------------------------------------ undo / redo
  const snap = () => JSON.stringify({ c: S.colors, l: S.locked, p: S.pins });
  let past = [], future = [], lastSnap = "", histT, restoring = false;
  function record() {
    if (restoring) return; const now = snap(); if (now === lastSnap) return;
    if (lastSnap) { past.push(lastSnap); if (past.length > 60) past.shift(); future = []; }
    lastSnap = now; histUI();
  }
  const histUI = () => { $("#undoBtn").disabled = !past.length; $("#redoBtn").disabled = !future.length; };
  function restore(str) { const o = JSON.parse(str); S.colors = o.c; S.locked = o.l; S.pins = o.p; restoring = true; render(); restoring = false; lastSnap = str; histUI(); }
  const undo = () => { if (!past.length) return; clearTimeout(histT); record(); if (!past.length) return; future.push(lastSnap); restore(past.pop()); toast("Undo"); };
  const redo = () => { if (!future.length) return; past.push(lastSnap); restore(future.pop()); toast("Redo"); };
  $("#undoBtn").addEventListener("click", undo); $("#redoBtn").addEventListener("click", redo);
  new MutationObserver(() => { clearTimeout(histT); histT = setTimeout(record, 350); }).observe($("#sw"), { childList: true });
  addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.target.closest?.("input[type=text],textarea")) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); } else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); redo(); }
  });

  // ------------------------------------------------------------ colour-vision simulation
  $("#sim").addEventListener("change", (e) => { const v = e.target.value; if (v) $(".stage").dataset.sim = v; else delete $(".stage").dataset.sim; toast(e.target.selectedOptions[0].text); });

  // ------------------------------------------------------------ saved palettes
  const PALS = "ed-palette-lib-v1";
  let pals = []; try { pals = JSON.parse(localStorage.getItem(PALS) || "[]"); } catch {}
  const savePals = () => { try { localStorage.setItem(PALS, JSON.stringify(pals)); } catch {} };
  const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function renderPals() {
    $("#pals").innerHTML = pals.map((p, i) => `<div class="pal" role="button" tabindex="0" data-i="${i}"><span>${escH(p.name)}</span><button class="x" data-del="${i}" aria-label="Delete ${escH(p.name)}">×</button><span class="strip">${p.colors.map((c) => `<i style="background:${hex(c)}"></i>`).join("")}</span></div>`).join("");
    $("#palsEmpty").hidden = pals.length > 0;
  }
  const loadPal = (i) => { const p = pals[i]; S.colors = p.colors.map((c) => [...c]); S.locked = p.colors.map(() => true); S.pins = []; S.count = p.colors.length; $("#count").value = S.count; $("#countV").textContent = S.count; paintAll(); render(); toast(`Loaded “${p.name}” · colours locked`); };
  $("#pals").addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]"); if (d) { e.stopPropagation(); const [g] = pals.splice(+d.dataset.del, 1); savePals(); renderPals(); toast(`Deleted “${g.name}”`); return; }
    const r = e.target.closest(".pal"); if (r) loadPal(+r.dataset.i);
  });
  $("#pals").addEventListener("keydown", (e) => { const r = e.target.closest(".pal"); if (r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); loadPal(+r.dataset.i); } });
  $("#palSave").addEventListener("click", () => {
    const name = $("#palName").value.trim() || `Palette ${pals.length + 1}`;
    pals.unshift({ name, colors: S.colors.map((c) => [...c]) }); pals = pals.slice(0, 40); savePals(); renderPals(); $("#palName").value = ""; toast(`Saved “${name}”`);
  });
  $("#palName").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#palSave").click(); });
  renderPals();

  const { command, shortcut } = window.ED;
  command({ t: "Save palette", i: "★", k: "library keep", run: () => $("#palSave").click() });
  command({ t: "Undo", i: "↶", k: "history back", run: undo });
  command({ t: "Redo", i: "↷", k: "history forward", run: redo });
  command({ t: "Shuffle unlocked colours", i: "⤮", k: "random", run: () => $("#shuffleBtn").click() });
  command({ t: "Download Adobe swatches (.ase)", i: "⤓", k: "export illustrator photoshop", run: () => $("#aseBtn").click() });
  command({ t: "Download PNG swatch sheet", i: "⤓", k: "export image", run: () => $("#pngBtn").click() });
  [["", "Normal vision"], ["protan", "Protanopia"], ["deutan", "Deuteranopia"], ["tritan", "Tritanopia"], ["achroma", "Achromatopsia"]].forEach(([v, n]) => command({ t: "Simulate: " + n, i: "◉", k: "colour blind accessibility vision", run: () => { $("#sim").value = v; $("#sim").dispatchEvent(new Event("change")); } }));
  shortcut(ED.MOD + "Z", "Undo a palette change"); shortcut("⇧" + ED.MOD + "Z", "Redo");

  function save() { try { localStorage.setItem("ed-palette-v1", JSON.stringify({ count: S.count, mood: S.mood, naming: S.naming, space: S.space })); } catch {} }
  try { Object.assign(S, JSON.parse(localStorage.getItem("ed-palette-v1") || "{}")); } catch {}
  $("#count").value = S.count; $("#countV").textContent = S.count; $("#mood").value = S.mood; $("#naming").value = S.naming; $("#gradSpace").value = S.space; paintAll();
  loadImage("/portrait.webp", "sample portrait");
})();
