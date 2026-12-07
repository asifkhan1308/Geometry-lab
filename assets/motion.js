// Motion Curves — eternldraft. Bezier and spring easing with exports for web, motion and native tools.
(() => {
  "use strict";
  const { $, $$, copy, toast, paintAll, download, stamp } = window.ED;
  const NS = "http://www.w3.org/2000/svg";
  const S = { mode: "bezier", b: [0.2, 0, 0, 1], dur: 600, stg: 40, spring: { m: 1, k: 180, c: 14, v: 0 }, preset: "M3 standard", loop: true, ghost: true, from: 0, to: 100, tab: "CSS" };
  try { Object.assign(S, JSON.parse(localStorage.getItem("ed-motion-v1") || "{}")); } catch {}
  readHash();
  const save = () => { try { localStorage.setItem("ed-motion-v1", JSON.stringify(S)); } catch {} writeHash(); };
  const r3 = (x) => Math.round(x * 1000) / 1000, r2 = (x) => Math.round(x * 100) / 100;
  const fmt = (x) => String(r3(x)).replace(/^(-?)0\./, "$10.");

  // ------------------------------------------------------------ curve maths
  function bezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t, dX = (t) => (3 * ax * t + 2 * bx) * t + cx;
    const solve = (x) => {
      let t = x;
      for (let i = 0; i < 8; i++) { const e = X(t) - x, d = dX(t); if (Math.abs(e) < 1e-6) return t; if (Math.abs(d) < 1e-6) break; t -= e / d; }
      let lo = 0, hi = 1; t = x;
      for (let i = 0; i < 40; i++) { const v = X(t); if (Math.abs(v - x) < 1e-6) break; if (x > v) lo = t; else hi = t; t = (lo + hi) / 2; }
      return t;
    };
    return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : Y(solve(x)));
  }
  function springFn({ m, k, c, v }) {
    const w = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
    let e;
    if (z < 1) { const wd = w * Math.sqrt(1 - z * z), B = (v - z * w) / wd; e = (t) => Math.exp(-z * w * t) * (-Math.cos(wd * t) + B * Math.sin(wd * t)); }
    else if (z === 1) e = (t) => (-1 + (v - w) * t) * Math.exp(-w * t);
    else { const s = Math.sqrt(z * z - 1), r1 = -w * (z - s), r2 = -w * (z + s), C2 = (v + r1) / (r2 - r1), C1 = -1 - C2; e = (t) => C1 * Math.exp(r1 * t) + C2 * Math.exp(r2 * t); }
    // settle: last time |x-1| > 0.001
    let settle = 0; for (let t = 0; t < 12; t += 0.004) if (Math.abs(e(t)) > 0.001) settle = t;
    settle = Math.max(0.05, settle + 0.004);
    return { f: (u) => (u >= 1 ? 1 : 1 + e(u * settle)), settle, z, w };
  }
  let ease, springInfo;
  function rebuildEase() {
    if (S.mode === "bezier") { ease = bezier(...S.b); springInfo = null; }
    else { springInfo = springFn(S.spring); ease = springInfo.f; }
  }
  const curDur = () => (S.mode === "spring" ? Math.round(springInfo.settle * 1000) : S.dur);

  // ------------------------------------------------------------ editor (SVG)
  const svg = $("#curve");
  const P = (x, y) => [x * 200, 200 - y * 200];
  const el = (n, a, p = svg) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); p.appendChild(e); return e; };
  const g = el("g", { class: "grid" });
  for (let i = 0; i <= 4; i++) { el("line", { x1: i * 50, y1: 0, x2: i * 50, y2: 200 }, g); el("line", { x1: 0, y1: i * 50, x2: 200, y2: i * 50 }, g); }
  el("rect", { x: 0, y: 0, width: 200, height: 200, fill: "none", class: "axis" });
  el("text", { x: 0, y: 214 }).textContent = "0"; el("text", { x: 194, y: 214 }).textContent = "1"; el("text", { x: -10, y: 3 }).textContent = "1";
  el("text", { x: 80, y: 214 }).textContent = "time →"; el("text", { x: -10, y: 230 }).textContent = "value ↑ · double-click to replay";
  el("line", { x1: 0, y1: 200, x2: 200, y2: 0, class: "ref" });
  const speedPath = el("path", { class: "speed" }), path = el("path", { class: "path" });
  const arm1 = el("line", { class: "arm" }), arm2 = el("line", { class: "arm" });
  const h1 = el("circle", { r: 7, class: "h", tabindex: 0, "aria-label": "Handle 1", role: "slider" }), h2 = el("circle", { r: 7, class: "h", tabindex: 0, "aria-label": "Handle 2", role: "slider" });
  const playDot = el("circle", { r: 4.5, class: "play" });

  function draw() {
    let d = "", sd = "", maxS = 0; const N = 160, pts = [], sp = [];
    for (let i = 0; i <= N; i++) { const u = i / N; pts.push([u, ease(u)]); }
    for (let i = 0; i < N; i++) { const s = Math.abs((pts[i + 1][1] - pts[i][1]) * N); sp.push(s); maxS = Math.max(maxS, s); }
    pts.forEach(([u, v], i) => { const [x, y] = P(u, v); d += (i ? "L" : "M") + x.toFixed(2) + "," + y.toFixed(2); });
    sp.forEach((s, i) => { const x = ((i + 0.5) / N) * 200, y = 200 - (s / (maxS || 1)) * 70; sd += (i ? "L" : "M") + x.toFixed(2) + "," + y.toFixed(2); });
    path.setAttribute("d", d); speedPath.setAttribute("d", sd);
    const bz = S.mode === "bezier";
    [arm1, arm2, h1, h2].forEach((n) => (n.style.display = bz ? "" : "none"));
    if (bz) {
      const [a, b, c, e] = S.b, p1 = P(a, b), p2 = P(c, e);
      arm1.setAttribute("x1", 0); arm1.setAttribute("y1", 200); arm1.setAttribute("x2", p1[0]); arm1.setAttribute("y2", p1[1]);
      arm2.setAttribute("x1", 200); arm2.setAttribute("y1", 0); arm2.setAttribute("x2", p2[0]); arm2.setAttribute("y2", p2[1]);
      h1.setAttribute("cx", p1[0]); h1.setAttribute("cy", p1[1]); h2.setAttribute("cx", p2[0]); h2.setAttribute("cy", p2[1]);
      h1.setAttribute("aria-valuetext", `${fmt(a)}, ${fmt(b)}`); h2.setAttribute("aria-valuetext", `${fmt(c)}, ${fmt(e)}`);
    }
  }
  function toVal(evt) {
    const pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [Math.min(1, Math.max(0, q.x / 200)), Math.min(1.3, Math.max(-0.3, (200 - q.y) / 200))];
  }
  let drag = null;
  [h1, h2].forEach((h, i) => {
    h.addEventListener("pointerdown", (e) => { drag = i; h.classList.add("drag"); svg.setPointerCapture(e.pointerId); e.preventDefault(); });
    h.addEventListener("keydown", (e) => {
      const st = e.shiftKey ? 0.1 : 0.01, o = i * 2; let hit = true;
      if (e.key === "ArrowLeft") S.b[o] = Math.max(0, S.b[o] - st); else if (e.key === "ArrowRight") S.b[o] = Math.min(1, S.b[o] + st);
      else if (e.key === "ArrowUp") S.b[o + 1] += st; else if (e.key === "ArrowDown") S.b[o + 1] -= st; else hit = false;
      if (hit) { e.preventDefault(); S.preset = ""; changed(); }
    });
  });
  svg.addEventListener("pointermove", (e) => { if (drag === null) return; const [x, y] = toVal(e); S.b[drag * 2] = r2(x); S.b[drag * 2 + 1] = r2(y); S.preset = ""; changed(true); });
  svg.addEventListener("pointerup", () => { if (drag !== null) { [h1, h2][drag].classList.remove("drag"); drag = null; save(); syncPresets(); } });

  // ------------------------------------------------------------ presets
  const PRESETS = {
    "Standard": { linear: [0, 0, 1, 1], ease: [0.25, 0.1, 0.25, 1], "ease-in": [0.42, 0, 1, 1], "ease-out": [0, 0, 0.58, 1], "ease-in-out": [0.42, 0, 0.58, 1] },
    "Interface": { "M3 standard": [0.2, 0, 0, 1], "M3 decelerate": [0.05, 0.7, 0.1, 1], "M3 accelerate": [0.3, 0, 0.8, 0.15], "Swift out": [0.55, 0, 0.1, 1], "Snap": [0.5, 0, 0, 1], "Gentle": [0.4, 0.14, 0.3, 1], "Expressive": [0.7, 0, 0.2, 1], "Drawer": [0.32, 0.72, 0, 1] },
    "Motion design": { "Anticipate": [0.6, -0.28, 0.735, 0.045], "Overshoot": [0.175, 0.885, 0.32, 1.275], "Whip": [0.9, 0, 0.1, 1], "Cinematic": [0.77, 0, 0.175, 1], "Slam": [0.7, 0, 1, 0.6], "Float": [0.35, 0.25, 0.2, 1], "Elastic-ish": [0.5, 1.8, 0.4, 0.8], "Lazy": [0.6, 0.05, 0.4, 0.95] },
    "Classic in/out": {
      "sine in": [0.12, 0, 0.39, 0], "sine out": [0.61, 1, 0.88, 1], "sine in-out": [0.37, 0, 0.63, 1],
      "quad in": [0.11, 0, 0.5, 0], "quad out": [0.5, 1, 0.89, 1], "quad in-out": [0.45, 0, 0.55, 1],
      "cubic in": [0.32, 0, 0.67, 0], "cubic out": [0.33, 1, 0.68, 1], "cubic in-out": [0.65, 0, 0.35, 1],
      "quart in": [0.5, 0, 0.75, 0], "quart out": [0.25, 1, 0.5, 1], "quart in-out": [0.76, 0, 0.24, 1],
      "expo in": [0.7, 0, 0.84, 0], "expo out": [0.16, 1, 0.3, 1], "expo in-out": [0.87, 0, 0.13, 1],
      "circ in": [0.55, 0, 1, 0.45], "circ out": [0, 0.55, 0.45, 1], "circ in-out": [0.85, 0, 0.15, 1],
      "back in": [0.36, 0, 0.66, -0.56], "back out": [0.34, 1.56, 0.64, 1], "back in-out": [0.68, -0.6, 0.32, 1.6],
    },
  };
  const pBox = $("#presets");
  for (const [grp, items] of Object.entries(PRESETS)) {
    const h = document.createElement("div"); h.innerHTML = `<h3>${grp}</h3><div class="pgrid"></div>`; pBox.appendChild(h);
    for (const [name, b] of Object.entries(items)) {
      const f = bezier(...b); let d = "";
      for (let i = 0; i <= 30; i++) { const u = i / 30; d += (i ? "L" : "M") + (u * 40).toFixed(1) + "," + (30 - f(u) * 26).toFixed(1); }
      const btn = document.createElement("button"); btn.className = "pre"; btn.dataset.name = name; btn.title = `cubic-bezier(${b.join(", ")})`;
      btn.innerHTML = `<svg viewBox="0 -6 40 40"><path d="${d}"/></svg>${name}`;
      btn.addEventListener("click", () => { S.b = [...b]; S.preset = name; if (S.mode !== "bezier") setMode("bezier"); changed(); });
      h.querySelector(".pgrid").appendChild(btn);
    }
  }
  const syncPresets = () => $$(".pre").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.name === S.preset)));

  // ------------------------------------------------------------ outputs
  function linearCSS() {
    const n = Math.min(80, Math.max(24, Math.round(springInfo.settle * 40))), pts = [];
    for (let i = 0; i <= n; i++) pts.push(r3(ease(i / n)));
    return `linear(${pts.join(", ")})`;
  }
  function outputs() {
    const [x1, y1, x2, y2] = S.b.map(fmt), d = curDur(), ds = r3(d / 1000);
    if (S.mode === "bezier") {
      const cb = `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`;
      return {
        CSS: `:root {\n  --ease-custom: ${cb};\n  --dur-custom: ${d}ms;\n}\n\n.element {\n  transition: transform var(--dur-custom) var(--ease-custom),\n              opacity var(--dur-custom) var(--ease-custom);\n}`,
        Tailwind: `<!-- arbitrary values -->\n<div class="transition duration-[${d}ms] ease-[cubic-bezier(${x1},${y1},${x2},${y2})]"></div>\n\n// tailwind.config.js\ntheme: { extend: {\n  transitionTimingFunction: { custom: "${cb}" },\n  transitionDuration: { custom: "${d}ms" },\n} }`,
        JS: `element.animate(\n  [{ transform: "translateX(0)" }, { transform: "translateX(240px)" }],\n  { duration: ${d}, easing: "${cb}", fill: "forwards" }\n);`,
        GSAP: `gsap.registerPlugin(CustomEase);\nCustomEase.create("custom", "M0,0 C${x1},${y1} ${x2},${y2} 1,1");\n\ngsap.to(".element", { x: 240, duration: ${ds}, ease: "custom" });`,
        "Framer Motion": `<motion.div\n  animate={{ x: 240 }}\n  transition={{ duration: ${ds}, ease: [${x1}, ${y1}, ${x2}, ${y2}] }}\n/>`,
        "After Effects": aeText(),
        Lottie: `// keyframe easing in a Lottie (Bodymovin) JSON animated property\n{\n  "t": 0, "s": [0],\n  "o": { "x": [${x1}], "y": [${y1}] },\n  "i": { "x": [${x2}], "y": [${y2}] }\n},\n{ "t": ${Math.round((d / 1000) * 60)}, "s": [100] }   // end frame at 60 fps`,
        Figma: `Prototype › Animation › Custom bezier\n  ${x1}, ${y1}, ${x2}, ${y2}   Duration ${d}ms\n\n// Plugin API\n{ type: "CUSTOM_CUBIC_BEZIER",\n  easingFunctionCubicBezier: { x1: ${x1}, y1: ${y1}, x2: ${x2}, y2: ${y2} } }`,
        SwiftUI: `withAnimation(.timingCurve(${x1}, ${y1}, ${x2}, ${y2}, duration: ${ds})) {\n    isOpen.toggle()\n}`,
        Compose: `val CustomEasing = CubicBezierEasing(${x1}f, ${y1}f, ${x2}f, ${y2}f)\n\nanimateFloatAsState(\n    targetValue = target,\n    animationSpec = tween(durationMillis = ${d}, easing = CustomEasing)\n)\n\n// Android Views\nPathInterpolator(${x1}f, ${y1}f, ${x2}f, ${y2}f)`,
        Flutter: `const customCurve = Cubic(${x1}, ${y1}, ${x2}, ${y2});\n\nAnimatedContainer(\n  duration: const Duration(milliseconds: ${d}),\n  curve: customCurve,\n)`,
      };
    }
    const { m, k, c, v } = S.spring, z = springInfo.z, lin = linearCSS();
    return {
      CSS: `/* spring m=${m} k=${k} c=${c} v=${v} · settles in ${d}ms */\n:root {\n  --ease-spring: ${lin};\n  --dur-spring: ${d}ms;\n}\n.element { transition: transform var(--dur-spring) var(--ease-spring); }`,
      JS: `element.animate(\n  [{ transform: "translateX(0)" }, { transform: "translateX(240px)" }],\n  { duration: ${d}, easing: "${lin}", fill: "forwards" }\n);`,
      "Framer Motion": `<motion.div\n  animate={{ x: 240 }}\n  transition={{ type: "spring", mass: ${m}, stiffness: ${k}, damping: ${c}, velocity: ${v} }}\n/>`,
      "React Spring": `useSpring({ x: 240, config: { mass: ${m}, tension: ${k}, friction: ${c}, velocity: ${v} } })`,
      "After Effects": aeSpringExpr(),
      Figma: `Prototype › Animation › Spring › Custom\n  Mass ${m}   Stiffness ${k}   Damping ${c}\n\n// Plugin API\n{ type: "CUSTOM_SPRING",\n  easingFunctionSpring: { mass: ${m}, stiffness: ${k}, damping: ${c}, initialVelocity: ${v} } }`,
      SwiftUI: `withAnimation(.interpolatingSpring(mass: ${m}, stiffness: ${k}, damping: ${c}, initialVelocity: ${v})) {\n    isOpen.toggle()\n}`,
      Compose: `animateFloatAsState(\n    targetValue = target,\n    animationSpec = spring(\n        dampingRatio = ${r3(z)}f,\n        stiffness = ${r2(k / m)}f   // stiffness per unit mass\n    )\n)`,
      Flutter: `final spring = SpringDescription(mass: ${m}, stiffness: ${k}, damping: ${c});\ncontroller.animateWith(SpringSimulation(spring, 0, 1, ${v}));`,
    };
  }
  function aeNums() {
    const [x1, y1, x2, y2] = S.b, dv = S.to - S.from, avg = dv / (S.dur / 1000);
    const ox = Math.max(0.001, x1), ix = Math.max(0.001, 1 - x2);
    return { outSpeed: (avg * y1) / ox, outInf: Math.min(100, Math.max(0.1, x1 * 100)), inSpeed: (avg * (1 - y2)) / ix, inInf: Math.min(100, Math.max(0.1, (1 - x2) * 100)) };
  }
  function aeText() {
    const a = aeNums();
    return `Keyframe A (outgoing):  Speed ${r2(a.outSpeed)} units/sec   Influence ${r2(a.outInf)}%\nKeyframe B (incoming):  Speed ${r2(a.inSpeed)} units/sec   Influence ${r2(a.inInf)}%\n\nFor ${S.from} → ${S.to} over ${S.dur}ms. Set both keyframes to Bezier first\n(F9), then right-click › Keyframe Velocity… and enter the values.`;
  }
  function aeSpringExpr() {
    const { m, k, c, v } = S.spring;
    return `// Spring — eternldraft Motion Curves (m=${m} k=${k} c=${c} v=${v})
// Paste on any property with keyframes. Each keyframe springs
// toward the next one; space them at least ${curDur()}ms apart.
var m = ${m}, k = ${k}, c = ${c}, v0 = ${v};
var w = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m));
function e(t) {
  if (z < 1) { var wd = w * Math.sqrt(1 - z * z);
    return Math.exp(-z * w * t) * (-Math.cos(wd * t) + (v0 - z * w) / wd * Math.sin(wd * t)); }
  if (z == 1) return (-1 + (v0 - w) * t) * Math.exp(-w * t);
  var s = Math.sqrt(z * z - 1), r1 = -w * (z - s), r2 = -w * (z + s);
  var C2 = (v0 + r1) / (r2 - r1), C1 = -1 - C2;
  return C1 * Math.exp(r1 * t) + C2 * Math.exp(r2 * t);
}
var n = 0;
if (numKeys > 1) { n = nearestKey(time).index; if (key(n).time > time) n--; }
if (n < 1 || n >= numKeys) { value; } else {
  var a = key(n).value, b = key(n + 1).value, p = 1 + e(time - key(n).time);
  a + (b - a) * p;
}`;
  }
  const TABS_B = ["CSS", "Tailwind", "JS", "GSAP", "Framer Motion", "After Effects", "Lottie", "Figma", "SwiftUI", "Compose", "Flutter"];
  const TABS_S = ["CSS", "JS", "Framer Motion", "React Spring", "After Effects", "Figma", "SwiftUI", "Compose", "Flutter"];
  function renderTabs() {
    const list = S.mode === "bezier" ? TABS_B : TABS_S; if (!list.includes(S.tab)) S.tab = "CSS";
    $("#outTabs").innerHTML = list.map((t) => `<button role="tab" aria-selected="${t === S.tab}" data-t="${t}">${t}</button>`).join("");
    $$("#outTabs button").forEach((b) => b.addEventListener("click", () => { S.tab = b.dataset.t; save(); renderTabs(); renderOut(); }));
  }
  function renderOut() {
    const o = outputs(); $("#out").textContent = o[S.tab] || "";
    if (S.mode === "bezier") {
      const a = aeNums();
      $("#aeOut").innerHTML = `Speed ${r2(a.outSpeed)}<br>Influence ${r2(a.outInf)}%`;
      $("#aeIn").innerHTML = `Speed ${r2(a.inSpeed)}<br>Influence ${r2(a.inInf)}%`;
      const over = S.b[1] < 0 || S.b[1] > 1 || S.b[3] < 0 || S.b[3] > 1;
      $("#aeNote").textContent = over ? "This curve overshoots. Two keyframes give a close match; for the exact shape, add a keyframe at the overshoot peak." : "Units per second, for a 1D property (position on one axis, scale %, rotation, opacity).";
    }
  }
  $("#copyBtn").addEventListener("click", () => copy($("#out").textContent, S.tab + " copied"));

  // ------------------------------------------------------------ preview
  const dMove = $("#dMove"), gMove = $("#gMove"), dScale = $("#dScale"), dFade = $("#dFade"), dRot = $("#dRot"), sheet = $("#sheet"), stag = $("#stag");
  for (let i = 0; i < 12; i++) { const b = document.createElement("b"); b.style.backgroundPosition = `${(i % 4) * 33}% 0`; stag.appendChild(b); }
  const tiles = [...stag.querySelectorAll("b")];
  let t0 = performance.now(), playing = true;
  function frame(now) {
    const D = curDur(), hold = 700, stagTotal = D + S.stg * 11, cycle = Math.max(D, stagTotal) + hold;
    let el = now - t0; if (!playing) el = Math.min(el, cycle - 1);
    if (el > cycle) { if (S.loop) { t0 = now; el = 0; } else { playing = false; el = cycle; } }
    const u = Math.min(1, el / D), v = ease(u), mvW = dMove.parentElement.clientWidth - 56;
    dMove.style.transform = `translateX(${v * mvW}px)`;
    gMove.style.transform = `translateX(${u * mvW}px)`; gMove.style.display = S.ghost ? "" : "none";
    dScale.style.transform = `scale(${0.25 + 0.75 * v})`;
    dFade.style.opacity = Math.max(0, Math.min(1, v));
    dRot.style.transform = `rotate(${v * 180}deg)`;
    sheet.style.transform = `translateY(${(1 - v) * 115}%)`;
    tiles.forEach((t, i) => { const ui = Math.max(0, Math.min(1, (el - i * S.stg) / D)), vi = ease(ui); t.style.opacity = Math.max(0, Math.min(1, vi)); t.style.transform = `translateY(${(1 - vi) * 18}px) scale(${0.6 + 0.4 * vi})`; });
    const [px, py] = P(u, v); playDot.setAttribute("cx", px); playDot.setAttribute("cy", py);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  const restart = () => { t0 = performance.now(); playing = true; };
  $("#playBtn").addEventListener("click", restart);
  $("#loopBtn").addEventListener("click", (e) => { S.loop = !S.loop; e.currentTarget.setAttribute("aria-pressed", S.loop); save(); restart(); });
  $("#ghostBtn").addEventListener("click", (e) => { S.ghost = !S.ghost; e.currentTarget.setAttribute("aria-pressed", S.ghost); save(); });
  svg.addEventListener("dblclick", restart);

  // ------------------------------------------------------------ controls
  function setMode(m) {
    S.mode = m;
    $$(".modes button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === m)));
    $("#springSec").hidden = m !== "spring"; $("#presetSec").hidden = m !== "bezier"; $("#aeSec").hidden = m !== "bezier"; $("#bzVals").hidden = m !== "bezier";
    $("#curveLbl").textContent = m === "bezier" ? "Cubic Bezier · drag the handles" : "Spring · value over settle time";
    $("#dur").disabled = m === "spring";
    renderTabs(); changed();
  }
  $$(".modes button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  ["x1", "y1", "x2", "y2"].forEach((id, i) => $("#" + id).addEventListener("change", (e) => { let v = +e.target.value; if (i % 2 === 0) v = Math.min(1, Math.max(0, v)); S.b[i] = v; S.preset = ""; changed(); }));
  const bindR = (id, set, out) => { const e = $("#" + id); e.addEventListener("input", () => { set(+e.value); $("#" + id + "V").textContent = out(+e.value); changed(true); }); e.addEventListener("change", save); };
  bindR("dur", (v) => (S.dur = v), (v) => v + "ms"); bindR("stg", (v) => (S.stg = v), (v) => v + "ms");
  bindR("sm", (v) => (S.spring.m = v), (v) => v.toFixed(2)); bindR("sk", (v) => (S.spring.k = v), (v) => v); bindR("sd", (v) => (S.spring.c = v), (v) => v); bindR("sv", (v) => (S.spring.v = v), (v) => v);
  $$("#springPresets .chip").forEach((b) => b.addEventListener("click", () => { const [m, k, c, v] = b.dataset.s.split(",").map(Number); S.spring = { m, k, c, v }; syncInputs(); changed(); }));
  ["aeFrom", "aeTo"].forEach((id) => $("#" + id).addEventListener("input", (e) => { S[id === "aeFrom" ? "from" : "to"] = +e.target.value || 0; renderOut(); save(); }));

  function syncInputs() {
    ["x1", "y1", "x2", "y2"].forEach((id, i) => ($("#" + id).value = r2(S.b[i])));
    const set = (id, v, o) => { $("#" + id).value = v; $("#" + id + "V").textContent = o; };
    set("dur", S.dur, S.dur + "ms"); set("stg", S.stg, S.stg + "ms");
    set("sm", S.spring.m, (+S.spring.m).toFixed(2)); set("sk", S.spring.k, S.spring.k); set("sd", S.spring.c, S.spring.c); set("sv", S.spring.v, S.spring.v);
    $("#aeFrom").value = S.from; $("#aeTo").value = S.to;
    $("#loopBtn").setAttribute("aria-pressed", S.loop); $("#ghostBtn").setAttribute("aria-pressed", S.ghost);
    paintAll();
  }
  let saveT;
  function changed(light) {
    rebuildEase(); draw(); syncPresets(); renderOut();
    if (!light) syncInputs(); else ["x1", "y1", "x2", "y2"].forEach((id, i) => ($("#" + id).value = r2(S.b[i])));
    $("#durLbl").textContent = curDur() + " ms";
    if (springInfo) $("#springInfo").textContent = `Damping ratio ${r2(springInfo.z)} (${springInfo.z < 1 ? "bouncy" : springInfo.z === 1 ? "critical" : "no overshoot"}) · settles in ${curDur()} ms`;
    clearTimeout(saveT); saveT = setTimeout(save, 200);
  }

  // share via URL hash: #b=x1,y1,x2,y2&d=600  or  #s=m,k,c,v
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get("b")) { const b = h.get("b").split(",").map(Number); if (b.length === 4 && b.every(isFinite)) { S.mode = "bezier"; S.b = b; S.preset = ""; } }
    if (h.get("d") && isFinite(+h.get("d"))) S.dur = Math.min(3000, Math.max(80, +h.get("d")));
    if (h.get("s")) { const s = h.get("s").split(",").map(Number); if (s.length === 4 && s.every(isFinite)) { S.mode = "spring"; S.spring = { m: s[0], k: s[1], c: s[2], v: s[3] }; } }
  }
  function writeHash() {
    const h = S.mode === "bezier" ? `b=${S.b.map(r2).join(",")}&d=${S.dur}` : `s=${S.spring.m},${S.spring.k},${S.spring.c},${S.spring.v}`;
    history.replaceState(null, "", "#" + h);
  }

  // ------------------------------------------------------------ library + sharing
  const LIB = "ed-motion-lib-v1";
  let lib = []; try { lib = JSON.parse(localStorage.getItem(LIB) || "[]"); } catch {}
  const saveLib = () => { try { localStorage.setItem(LIB, JSON.stringify(lib)); } catch {} };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function springPts({ m, k, c, v }) {
    const w0 = Math.sqrt(k / m), z = c / (2 * Math.sqrt(k * m)), x0 = -1, T = Math.min(6, Math.max(0.3, 6 / (z * w0 || 1)));
    const at = (t) => { if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 + Math.exp(-z * w0 * t) * (x0 * Math.cos(wd * t) + ((z * w0 * x0 - v) / wd) * Math.sin(wd * t)); } const r = -w0; return 1 + (x0 + (-v + -r * x0) * t) * Math.exp(r * t); };
    return (u) => at(u * T);
  }
  function thumb(it) {
    const f = it.mode === "bezier" ? bezier(...it.b) : springPts(it.spring); let d = "";
    for (let i = 0; i <= 30; i++) { const u = i / 30; d += (i ? "L" : "M") + (u * 40).toFixed(1) + "," + (30 - f(u) * 26).toFixed(1); }
    return `<svg viewBox="0 -6 40 40"><path d="${d}"/></svg>`;
  }
  function renderLib() {
    $("#lib").innerHTML = lib.map((it, i) => `<button class="pre" data-i="${i}" title="${it.mode === "bezier" ? "cubic-bezier(" + it.b.join(", ") + ")" : "spring " + [it.spring.m, it.spring.k, it.spring.c].join(" / ")}">${thumb(it)}${esc(it.name)}<span class="x" role="button" aria-label="Delete ${esc(it.name)}" data-del="${i}">×</span></button>`).join("");
    $("#libEmpty").hidden = lib.length > 0;
  }
  $("#lib").addEventListener("click", (e) => {
    const del = e.target.closest("[data-del]");
    if (del) { e.stopPropagation(); const [gone] = lib.splice(+del.dataset.del, 1); saveLib(); renderLib(); toast(`Deleted “${gone.name}”`); return; }
    const b = e.target.closest(".pre"); if (!b) return; const it = lib[+b.dataset.i];
    if (it.mode === "bezier") { S.b = [...it.b]; S.preset = ""; } else S.spring = { ...it.spring };
    if (it.dur) S.dur = it.dur;
    if (S.mode !== it.mode) setMode(it.mode); else changed();
    toast(`Loaded “${it.name}”`);
  });
  $("#libSave").addEventListener("click", () => {
    const name = $("#libName").value.trim() || (S.mode === "bezier" ? "Curve " : "Spring ") + (lib.length + 1);
    lib.unshift({ name, mode: S.mode, b: [...S.b], spring: { ...S.spring }, dur: S.dur }); lib = lib.slice(0, 48);
    saveLib(); renderLib(); $("#libName").value = ""; toast(`Saved “${name}”`);
  });
  $("#libName").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#libSave").click(); });
  $("#shareBtn").addEventListener("click", () => { writeHash(); copy(location.href, "Share link copied"); });
  $("#libExport").addEventListener("click", () => {
    if (!lib.length) return toast("Save a curve first");
    download(new Blob([JSON.stringify({ eternldraftMotion: 1, curves: lib }, null, 2)], { type: "application/json" }), `eternldraft-curves-${stamp()}.json`);
  });
  renderLib();

  const { command, shortcut } = window.ED;
  command({ t: "Play preview", i: "▶", k: "animate replay", run: () => $("#playBtn").click() });
  command({ t: "Copy code", i: "‹›", k: "css export", run: () => $("#copyBtn").click() });
  command({ t: "Copy share link", i: "🔗", k: "url hash", run: () => $("#shareBtn").click() });
  command({ t: "Save curve to library", i: "★", k: "my curves favourite", run: () => $("#libSave").click() });
  command({ t: "Switch to Bezier", i: "⌇", k: "mode cubic", run: () => setMode("bezier") });
  command({ t: "Switch to spring", i: "∿", k: "mode physics", run: () => setMode("spring") });
  addEventListener("keydown", (e) => {
    if (e.target.closest?.("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === " " && !e.target.closest?.("button")) { e.preventDefault(); $("#playBtn").click(); }
    else if (e.key === "s" || e.key === "S") { e.preventDefault(); $("#libSave").click(); }
  });
  shortcut("Space", "Play the preview"); shortcut("S", "Save the curve to My curves");

  rebuildEase(); setMode(S.mode); syncInputs();
})();
