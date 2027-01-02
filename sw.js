// eternldraft Studio service worker: pages network-first (fresh when online, cached when offline), static files cache-first.
// SHELL is what a first visit stores for offline use; big libraries and AI models are cached the first time a tool uses them.
const VERSION = "ed-studio-2027-01-01c";
// Libraries and AI models (/vendor, /holospot, /draco) never change at a given path, so they live in their own cache
// that survives site updates: nobody re-downloads a 40 MB model because a page changed.
const LIBS = "ed-libs-v1", isLib = (p) => /^\/(vendor|holospot|draco)\//.test(p);
const SHELL = [
  "/share-image", "/assets/og-maker.js", "/assets/og-core.js", "/", "/tools", "/lab", "/holo", "/motion",
  "/mockup", "/media", "/icons", "/gradients", "/shots", "/palette", "/type", "/patterns",
  "/lower-thirds", "/svg", "/remove-bg", "/upscale", "/social", "/captions", "/lut", "/curves",
  "/brand", "/pro", "/support", "/assets/pro.js", "/privacy", "/assets/site.css", "/assets/common.js", "/assets/hub.js",
  "/assets/home.js", "/assets/home-hero.js", "/assets/holo-studio.js", "/assets/motion.js", "/assets/motion-studio.js", "/assets/mockup-studio.js", "/assets/media-toolkit.js", "/assets/icon-studio.js",
  "/assets/gradient-studio.js", "/assets/shot-studio.js", "/assets/palette-lab.js", "/assets/type-scale.js", "/assets/pattern-studio.js", "/assets/lower-thirds.js", "/assets/svg-optimizer.js", "/assets/svg-simplify.js",
  "/assets/bg-remover.js", "/assets/upscaler.js", "/assets/social-resizer.js", "/assets/captions.js", "/assets/whisper-worker.js", "/assets/lut-studio.js", "/assets/lut-engine.js", "/portrait.webp",
  "/assets/upscale-demo-hi.webp", "/assets/upscale-demo-lo.png", "/assets/cutout-demo.webp", "/assets/portrait-sm.webp", "/assets/brand.js", "/assets/lab-theme.css", "/assets/sigil.svg", "/assets/kit/kit.css",
  "/assets/kit/templates.js", "/assets/kit/export.js", "/assets/kit/store.js", "/assets/kit/logo3d.js", "/app.js", "/logo.svg", "/icon-192.png", "/icon-512.png",
  "/manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== LIBS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match("/"))));
    return;
  }
  if (isLib(url.pathname)) {
    e.respondWith(caches.open(LIBS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok && res.type === "basic" && res.status === 200) c.put(req, res.clone()); return res; }))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; });
    return hit ? (url.pathname.startsWith("/assets/") ? (net.catch(() => hit), hit) : hit) : net;
  }));
});
