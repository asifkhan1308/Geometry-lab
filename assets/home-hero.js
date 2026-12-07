// Live hero: the eternldraft sigil hot-stamped in rainbow foil on black paper (holospot engine, loaded after first paint).
const box = document.getElementById("heroCard"), fb = document.getElementById("heroFallback"), cap = document.getElementById("heroCap");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasGL2 = (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })();
const small = matchMedia("(max-width: 700px)").matches;

async function start() {
  const THREE = await import("three");
  const { Holo, shotCamera, shotRotation } = await import("holospot");
  const svg = (await (await fetch("/logo.svg")).text()).replace("<svg ", '<svg fill="#ffffff" ');
  const logo = "data:image/svg+xml;base64," + btoa(svg);
  const renderer = new THREE.WebGLRenderer();
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1 : 1.5));
  const holo = new Holo(renderer, { quality: small ? "low" : "medium" });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const card = holo.card({ material: "emboss", look: "plain", size: 1, settings: {
    "emboss.logo": logo, "emboss.foil": "rainbow", "emboss.width": 38, "emboss.height": 350, "emboss.paperColour": "#151513", "emboss.stock": "cotton", "emboss.thickness": 0.8 } });
  scene.add(card);
  holo.setScene({ "scene.background": "colour", "scene.bgColor": "#0b0b0c", "dof.on": false, "grain.amount": 0.06 });
  const obj = holo.get(card);
  await obj.ready;
  const size = () => { const r = box.getBoundingClientRect(); renderer.setSize(Math.round(r.width), Math.round(r.height), false); shotCamera(camera, obj, { aspect: r.width / r.height }); };
  box.prepend(renderer.domElement); size(); new ResizeObserver(size).observe(box);
  const rest = shotRotation(obj.pose), tgt = { x: 0, y: 0 }, now = { x: 0, y: 0 };
  let hover = false, visible = true;
  addEventListener("pointermove", (e) => { const r = box.getBoundingClientRect(); tgt.y = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)) * 20; tgt.x = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)) * 14; hover = true; });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(box);
  renderer.setAnimationLoop((ms) => {
    if (!visible || document.hidden) return;
    const t = ms / 1000;
    const ax = hover ? tgt.x : Math.sin(t * 0.7) * 8, ay = hover ? tgt.y : Math.sin(t * 0.45) * 18;
    now.x += (ax - now.x) * 0.08; now.y += (ay - now.y) * 0.08;
    card.rotation.set(rest.x + THREE.MathUtils.degToRad(now.x), rest.y + THREE.MathUtils.degToRad(now.y), rest.z);
    holo.render(scene, camera);
  });
  fb.style.transition = "opacity .6s"; fb.style.opacity = "0";
}
if (hasGL2 && !reduce) {
  const go = () => start().catch((e) => { console.warn("hero foil unavailable:", e); cap.textContent = "Foil preview unavailable on this device — open Holo Foil on a desktop browser"; });
  "requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 1500 }) : setTimeout(go, 400);
} else cap.textContent = reduce ? "Still image · Reduce Motion is on" : "Live foil needs WebGL 2 — open Holo Foil on a desktop browser";
