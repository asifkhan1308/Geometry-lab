// eternldraft Studio home: discipline switcher + scroll reveals
(() => {
  "use strict";
  const { $, $$ } = window.ED;
  const R = [
    { id: "design", name: "Designer", h: "Visual identity, campaigns, art direction.", p: "Explore looks fast, then lock a system: a palette pulled from the shoot, a premium foil treatment for the mark, and motion that matches the brand.",
      steps: [["04", "/palette", "Pull the palette from the shoot", "Drop a hero frame, lock the colours you love, export tokens and .ase for the team."], ["02", "/holo", "Mock up foil-stamped stationery", "Your logo on cotton, felt or kraft paper in rainbow, gold or silver foil. 4K stills for the deck."], ["01", "/lab", "Generate key visuals", "Turn portraits into geometric line art for posters and covers, up to A3 at 300 DPI."]],
      fmt: ["PNG 8K", "A3 300 DPI", ".ase", "SVG", "Design tokens"] },
    { id: "uiux", name: "UI/UX", h: "Interfaces that feel considered.", p: "Hand developers exact numbers instead of adjectives. Tune easing and springs on a real bottom sheet and staggered grid, build accessible colour scales, and drop a live foil element into a product page.",
      steps: [["03", "/motion", "Specify motion", "Bezier or spring, previewed on UI. Copy CSS, Tailwind, Framer Motion, SwiftUI, Compose or Flutter."], ["04", "/palette", "Build an accessible colour scale", "OKLCH 50–950 ramps per colour and a WCAG contrast matrix with AA/AAA ratings."], ["02", "/holo", "Ship a holographic element", "Copy a standalone three.js page for a tilting foil card or badge, ready for your site."]],
      fmt: ["CSS", "Tailwind", "Figma", "SwiftUI", "Compose", "Flutter", "DTCG JSON"] },
    { id: "graphic", name: "Graphic design", h: "Print, packaging, posters.", p: "Physically accurate foil previews before you pay for a die, halftone and engraved line effects for print, and swatch files that open in Illustrator and InDesign.",
      steps: [["02", "/holo", "Preview foil and emboss", "Rainbow, concentric, sparkle, silver and gold foil with real relief and paper stocks."], ["01", "/lab", "Print textures from photos", "Halftone, engraved lines, ASCII, contour maps and ink bleed at print resolution."], ["04", "/palette", "Swatches for Adobe apps", "Export .ase for Illustrator, Photoshop and InDesign, or a printable swatch sheet."]],
      fmt: ["PNG 8K", ".ase", "GPL", "SVG sheet"] },
    { id: "video", name: "Video editor", h: "Inserts, overlays, social cuts.", p: "Stylised inserts and end cards that cut straight into the timeline. Every ratio from 9:16 to 21:9, music-reactive motion, and frame-accurate image sequences.",
      steps: [["01", "/lab", "Stylise footage to the beat", "Load a clip, its audio drives the motion. Export MP4 or MOV in 9:16, 16:9, 1:1 and more."], ["02", "/holo", "Foil end cards and logo stings", "Seamless loops as video or a 30 fps PNG sequence for Premiere and Resolve."], ["04", "/palette", "Match colour to a frame", "Screenshot a frame, paste it in, and get the grade’s palette for titles and graphics."]],
      fmt: ["MP4", "MOV", "WebM", "PNG sequence", "9:16 · 16:9 · 1:1"] },
    { id: "motion", name: "Motion designer", h: "Curves, loops, CG looks.", p: "The numbers behind good motion. Exact Speed and Influence for After Effects keyframes, a spring expression, Lottie easing, and physically rendered holographic CG loops.",
      steps: [["03", "/motion", "Curves for After Effects and Lottie", "Keyframe Velocity values, a spring expression and Lottie o/i tangents from one curve."], ["02", "/holo", "Holographic CG loops", "Turntables of your own GLB in seven foils, rendered as frame-exact PNG sequences."], ["01", "/lab", "Generative line-art loops", "Node networks, 3D terrain and glitch looks that loop seamlessly with music."]],
      fmt: ["AE keyframes", "AE expression", "Lottie", "PNG sequence", "GLB"] },
  ];
  const ICON = { "/lab": "⬡", "/holo": "✦", "/motion": "〰", "/palette": "◐" };
  const tabs = $("#rtabs"), panel = $("#rpanel");
  tabs.innerHTML = R.map((r, i) => `<button role="tab" id="rt-${r.id}" aria-controls="rpanel" aria-selected="${i === 0}" data-r="${i}" tabindex="${i === 0 ? 0 : -1}">${r.name}</button>`).join("");
  function show(i, focus) {
    const r = R[i];
    $$("#rtabs button").forEach((b, j) => { b.setAttribute("aria-selected", String(i === j)); b.tabIndex = i === j ? 0 : -1; });
    if (focus) tabs.children[i].focus();
    panel.setAttribute("aria-labelledby", "rt-" + r.id);
    panel.innerHTML = `<div class="rcopy"><span class="eyebrow-t">For ${r.name.toLowerCase()}</span><h3 style="margin-top:8px">${r.h}</h3><p>${r.p}</p><div class="fmt">${r.fmt.map((f) => `<span>${f}</span>`).join("")}</div></div>
      <div class="recipes">${r.steps.map(([, href, b, t]) => `<a class="recipe" href="${href}"><em aria-hidden="true">${ICON[href]}</em><div><b>${b}</b><span>${t}</span></div></a>`).join("")}</div>`;
    panel.style.animation = "none"; void panel.offsetWidth; panel.style.animation = "";
    try { localStorage.setItem("ed-role", i); } catch {}
  }
  tabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(+b.dataset.r); });
  tabs.addEventListener("keydown", (e) => {
    const cur = R.findIndex((_, j) => tabs.children[j].getAttribute("aria-selected") === "true");
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); show((cur + 1) % R.length, true); }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); show((cur + R.length - 1) % R.length, true); }
  });
  const want = new URLSearchParams(location.search).get("for") || location.hash.slice(1);
  const hit = R.findIndex((r) => r.id === want);
  let saved = 0; try { saved = +(localStorage.getItem("ed-role") || 0) || 0; } catch {}
  show(hit >= 0 ? hit : saved);

  const { command } = window.ED;
  R.forEach((r, i) => command({ t: `Workflows for ${r.name.toLowerCase()}`, i: "→", k: "role discipline " + r.id, run: () => { show(i); $("#roles").scrollIntoView({ behavior: "smooth" }); } }));

  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
  $$(".reveal").forEach((el) => io.observe(el));
})();
