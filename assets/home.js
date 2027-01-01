// eternldraft Studio home: discipline switcher + scroll reveals
(() => {
  "use strict";
  const { $, $$ } = window.ED;
  const R = [
    { id: "design", name: "Designer", h: "Visual identity, campaigns, art direction.", p: "Drop a logo and get a system: a brand book, a palette that opens in every app, a premium foil treatment for the mark, and logo animations that match the brand.",
      steps: [["/brand", "Generate the brand book", "Logo, colours and fonts become a guidelines PDF with clear space, colour specs, type and mock-ups."], ["/holo", "Mock up foil-stamped stationery", "Your logo on cotton, felt or kraft paper in rainbow, gold or silver foil. 4K stills for the deck."], ["/lab", "Generate key visuals", "Turn portraits into geometric line art for posters and covers, up to A3 at 300 DPI."]],
      fmt: ["Brand book PDF", ".ase · .aco", "Procreate", "PNG 8K", "Design tokens"] },
    { id: "uiux", name: "UI/UX", h: "Interfaces that feel considered.", p: "Ship motion as transparent video instead of describing it, hand developers exact curves, and export your colours as tokens.",
      steps: [["/motion", "Loaders, toasts and hero loops", "Templates that export transparent WebM with an MP4 fallback and the embed code."], ["/curves", "Specify easing", "Bezier or spring, previewed on UI. Copy CSS, Tailwind, Framer Motion, SwiftUI, Compose or Flutter."], ["/mockup", "Present screens in real devices", "Drop a screenshot onto a phone, laptop, tablet or watch. Long pages scroll; export a 4K PNG or a turntable video."], ["/brand", "Tokens and an accessible scale", "OKLCH 50–950 ramps, readable pairs and DTCG / Figma tokens from your palette."]],
      fmt: ["WebM alpha", "CSS", "Tailwind", "DTCG JSON", "Figma tokens"] },
    { id: "graphic", name: "Graphic design", h: "Print, packaging, posters.", p: "Physically accurate foil previews before you pay for a die, halftone and engraved line effects for print, and swatch files that open in Illustrator, InDesign and Procreate.",
      steps: [["/holo", "Preview foil and emboss", "Rainbow, concentric, sparkle, silver and gold foil with real relief and paper stocks."], ["/lab", "Print textures from photos", "Halftone, engraved lines, ASCII, contour maps and ink bleed at print resolution."], ["/brand", "Swatches for every app", "ASE, ACO, GPL and Procreate swatches, plus a brand book PDF for the client."]],
      fmt: ["PNG 8K", "PDF", ".ase", ".swatches", "SVG sheet"] },
    { id: "video", name: "Video editor", h: "Inserts, overlays, social cuts.", p: "Lower thirds, captions, logo stings and end cards that drop straight into the timeline — with real transparency.",
      steps: [["/motion", "Lower thirds and captions", "Type your words, pick your font, export a transparent WebM or PNG sequence for Premiere and Resolve."], ["/media", "Social cuts and deliverables", "Trim, crop to 9:16 or 1:1, compress to a target size, make GIFs and pull stills or audio — no upload."], ["/lab", "Stylise footage to the beat", "Load a clip, its audio drives the motion. Export MP4 or MOV in 9:16, 16:9, 1:1 and more."]],
      fmt: ["WebM alpha", "MP4", "PNG sequence", "GIF", "9:16 · 16:9 · 1:1"] },
    { id: "motion", name: "Motion designer", h: "Curves, loops, CG looks.", p: "Bring your After Effects work to the web: Lottie, PNG sequences or green-screen renders in, transparent WebM out. Plus exact keyframe curves and holographic CG loops.",
      steps: [["/motion", "After Effects to the web", "Lottie JSON, PNG sequence ZIP or video in — keyed, trimmed and looped — transparent WebM out."], ["/holo", "Holographic CG loops", "Your logo or GLB in seven foils as WebM, MP4, GIF, PNG sequence or GLB."], ["/curves", "Curves for After Effects and Lottie", "Keyframe Velocity values, a spring expression and Lottie o/i tangents from one curve."]],
      fmt: ["Lottie in", "WebM alpha", "AE keyframes", "PNG sequence", "GLB"] },
  ];
  const ICON = { "/lab": "⬡", "/holo": "✦", "/motion": "▶", "/curves": "〰", "/brand": "◈", "/mockup": "▣", "/media": "▤", "/icons": "◆", "/share-image": "▭", "/gradients": "✺", "/shots": "▢", "/palette": "◉", "/type": "Aa", "/patterns": "▦", "/lower-thirds": "▭", "/svg": "⟨⟩", "/upscale": "⤢", "/social": "▦", "/captions": "❝", "/lut": "◧", "/remove-bg": "✂︎" };
  const tabs = $("#rtabs"), panel = $("#rpanel");
  tabs.innerHTML = R.map((r, i) => `<button role="tab" id="rt-${r.id}" aria-controls="rpanel" aria-selected="${i === 0}" data-r="${i}" tabindex="${i === 0 ? 0 : -1}">${r.name}</button>`).join("");
  function show(i, focus) {
    const r = R[i];
    $$("#rtabs button").forEach((b, j) => { b.setAttribute("aria-selected", String(i === j)); b.tabIndex = i === j ? 0 : -1; });
    if (focus) tabs.children[i].focus();
    panel.setAttribute("aria-labelledby", "rt-" + r.id);
    panel.innerHTML = `<div class="rcopy"><span class="eyebrow-t">For ${r.name.toLowerCase()}</span><h3 style="margin-top:8px">${r.h}</h3><p>${r.p}</p><div class="fmt">${r.fmt.map((f) => `<span>${f}</span>`).join("")}</div></div>
      <div class="recipes">${r.steps.map(([href, b, t]) => `<a class="recipe" href="${href}"><em aria-hidden="true">${ICON[href]}</em><div><b>${b}</b><span>${t}</span></div></a>`).join("")}</div>`;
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
