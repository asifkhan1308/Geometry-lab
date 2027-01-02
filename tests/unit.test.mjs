// Unit + integration tests that need no browser: pure modules, the payment API (Dodo mocked), and site config.
// Run: node --test tests/unit.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
// the site's modules are plain browser ES modules without imports; load them from source
const mod = (f) => import("data:text/javascript;base64," + Buffer.from(read(f)).toString("base64"));
const require = createRequire(import.meta.url);

// ------------------------------------------------------------------ Share Image Maker helpers
const og = await mod("assets/og-core.js");
const measure = (s) => s.length * 10; // 10 px per character
test("wrap: splits at the width, keeps long words whole", () => {
  assert.deepEqual(og.wrap("aa bb cc dd", 50, measure), ["aa bb", "cc dd"]);
  assert.deepEqual(og.wrap("supercalifragilistic x", 50, measure), ["supercalifragilistic", "x"]);
  assert.deepEqual(og.wrap("   ", 50, measure), []);
});
test("fit: largest size that fits, ellipsis when nothing does", () => {
  const at = (s, px) => s.length * px * 0.5;
  const r = og.fit("hello world", { maxW: 100, maxLines: 1, max: 40, min: 10, measureAt: at });
  assert.equal(r.lines.length, 1); assert.ok(at(r.lines[0], r.size) <= 100); assert.ok(!r.cut);
  const c = og.fit("one two three four five six seven eight", { maxW: 60, maxLines: 2, max: 20, min: 20, measureAt: at });
  assert.equal(c.lines.length, 2); assert.ok(c.cut); assert.ok(c.lines[1].endsWith("…"));
});
test("lengthNotes flags empty and long text", () => {
  assert.equal(og.lengthNotes("", "")[0][0], "bad");
  assert.match(og.lengthNotes("x".repeat(80), "")[0][1], /80 characters/);
  assert.match(og.lengthNotes("ok", "y".repeat(170))[0][1], /170 characters/);
  assert.deepEqual(og.lengthNotes("Fine title", "Fine description"), []);
});
test("metaTags escapes every value and includes size and twitter card", () => {
  const t = og.metaTags({ title: `A "b" <c> & d`, desc: "", url: "https://x.test/p", image: "https://x.test/i.png", alt: "", w: 1200, h: 630, site: "" });
  assert.match(t, /og:title" content="A &quot;b&quot; &lt;c&gt; &amp; d"/);
  assert.match(t, /og:image:width" content="1200"/); assert.match(t, /twitter:card" content="summary_large_image"/);
  assert.doesNotMatch(t, /og:description|image:alt/); // empty values are left out
});
test("parseBatch and slug", () => {
  assert.deepEqual(og.parseBatch("A | one | two\n\n  B  \n|no title"), [{ title: "A", desc: "one | two" }, { title: "B", desc: "" }]);
  assert.equal(og.slug("Héllo, Wörld! 2027"), "hello-world-2027");
  assert.equal(og.slug("!!!"), "share-image");
  assert.ok(og.slug("x".repeat(100)).length <= 60);
});

// ------------------------------------------------------------------ LUT engine
const E = await mod("assets/lut-engine.js");
test("LUT: neutral grade bakes to identity and survives .cube round trip", () => {
  const L = E.bake(E.defaults(), 5);
  for (let i = 0, n = 0; n < 125; n++, i += 3) { const x = n % 5, y = Math.floor(n / 5) % 5, z = Math.floor(n / 25); assert.ok(Math.abs(L.data[i] - x / 4) < 1e-3 && Math.abs(L.data[i + 1] - y / 4) < 1e-3 && Math.abs(L.data[i + 2] - z / 4) < 1e-3); }
  const back = E.parseCube(E.writeCube(L, 'my "look"'));
  assert.equal(back.size, 5); assert.equal(back.title, "my 'look'");
  assert.ok(back.data.every((v, i) => Math.abs(v - L.data[i]) < 1e-5));
});
test("LUT: parseCube rejects broken files", () => {
  assert.throws(() => E.parseCube("hello"), /no LUT_3D_SIZE/);
  assert.throws(() => E.parseCube("LUT_3D_SIZE 2\n0 0 0\n"), /expected 8 entries/);
  assert.throws(() => E.parseCube("LUT_3D_SIZE 999\n"), /expected/);
});
test("LUT: normalise repairs bad saved settings", () => {
  const p = E.normalise({ lift: { x: 0.1 }, curves: { m: [] }, mixer: null });
  assert.equal(p.lift.x, 0.1); assert.ok("l" in p.lift, "missing lift channels filled in");
  assert.ok(p.curves.m.length >= 2, "broken curve reset"); assert.equal(p.mixer.length, E.defaults().mixer.length);
});

// ------------------------------------------------------------------ SVG simplify
const V = await mod("assets/svg-simplify.js");
test("SVG simplify: path round trip and node reduction", () => {
  const d = "M0 0L10 0L20 0L30 0L30 10Z";
  const out = V.simplifyD(d, 0.5);
  assert.equal(out.before, V.countNodes(V.parsePath(d))); assert.ok(out.after < out.before, `collinear points removed (${out.before} → ${out.after})`);
  assert.equal(V.simplifyD("", 1), null);
  const svg = `<svg viewBox="0 0 30 10"><path d="${d}"/></svg>`;
  assert.equal(V.simplifySvg(svg, 0).svg, svg, "level 0 leaves the file untouched");
});

// ------------------------------------------------------------------ payment API (Dodo mocked)
const dodoPath = require.resolve("dodopayments", { paths: [root] });
let dodo = {};
require.cache[dodoPath] = { id: dodoPath, filename: dodoPath, loaded: true, exports: class { constructor() { return dodo; } } };
process.env.PRO_TOKEN_SECRET = "test-secret-test-secret-123456";
const lib = require(path.join(root, "api/_lib.js"));
const checkout = require(path.join(root, "api/checkout.js"));
const verifyFn = require(path.join(root, "api/verify.js"));
const webhook = require(path.join(root, "api/webhook.js"));
let ipN = 0;
const req = (method, body, headers = {}) => ({ method, body, headers: { "x-real-ip": "10.0.0." + ++ipN, ...headers } });
function res() { const r = { code: 0, data: null, status(c) { r.code = c; return r; }, json(d) { r.data = d; return r; }, end() { return r; } }; return r; }

test("tokens: sign/verify, tamper, expiry, missing secret", () => {
  const t = lib.sign({ plan: "pro", exp: Math.floor(Date.now() / 1000) + 60 });
  assert.equal(lib.verify(t).plan, "pro");
  assert.equal(lib.verify(t.slice(0, -2) + "xx"), null);
  assert.equal(lib.verify(lib.sign({ plan: "pro" }).replace(/^[^.]+/, Buffer.from('{"plan":"pro","admin":true}').toString("base64url"))), null);
  assert.equal(lib.verify(lib.sign({ plan: "pro", exp: 1 })), null);
  assert.equal(lib.verify("garbage"), null); assert.equal(lib.verify(undefined), null);
  const s = process.env.PRO_TOKEN_SECRET; process.env.PRO_TOKEN_SECRET = "short";
  assert.throws(() => lib.sign({})); process.env.PRO_TOKEN_SECRET = s;
});
test("origin never comes from request headers", () => {
  delete process.env.SITE_URL; process.env.VERCEL_PROJECT_PRODUCTION_URL = "shop.example.com";
  assert.equal(lib.origin(), "https://shop.example.com");
  process.env.SITE_URL = "https://site.example/"; assert.equal(lib.origin(), "https://site.example");
});
test("body(): tolerates bad JSON", () => {
  assert.deepEqual(lib.body({ body: "{oops" }), {}); assert.deepEqual(lib.body({ body: '{"a":1}' }), { a: 1 }); assert.deepEqual(lib.body({ body: { b: 2 } }), { b: 2 });
});
test("checkout: method, config, return URL, rate limit", async () => {
  let r = res(); await checkout(req("GET"), r); assert.equal(r.code, 405);
  delete process.env.DODO_PRODUCT_PRO; r = res(); await checkout(req("POST"), r); assert.equal(r.code, 503);
  process.env.DODO_PRODUCT_PRO = "pdt_1"; process.env.DODO_PAYMENTS_API_KEY = "k";
  let seen; dodo = { checkoutSessions: { create: async (o) => { seen = o; return { checkout_url: "https://checkout.dodo.test/s", session_id: "cks_123456" }; } } };
  r = res(); await checkout(req("POST", {}, { host: "evil.test", "x-forwarded-host": "evil.test" }), r);
  assert.equal(r.code, 200); assert.equal(r.data.session_id, "cks_123456");
  assert.equal(seen.return_url, "https://site.example/pro?return=1", "return URL ignores a forged Host header");
  const same = { "x-real-ip": "1.2.3.4" }; let last;
  for (let i = 0; i < 12; i++) { last = res(); await checkout({ method: "POST", headers: same }, last); }
  assert.equal(last.code, 429);
  dodo = { checkoutSessions: { create: async () => { throw new Error("down"); } } };
  r = res(); await checkout(req("POST"), r); assert.equal(r.code, 502); assert.doesNotMatch(JSON.stringify(r.data), /down/);
});
test("verify: validation, pending, success without personal data, token check", async () => {
  let r = res(); await verifyFn(req("POST", "{not json"), r); assert.equal(r.code, 400, "bad JSON is a 400, not a crash");
  r = res(); await verifyFn(req("POST", { session_id: "../../etc" }), r); assert.equal(r.code, 400);
  dodo = { checkoutSessions: { retrieve: async () => ({ payment_status: "processing" }) } };
  r = res(); await verifyFn(req("POST", { session_id: "cks_123456" }), r); assert.equal(r.code, 202);
  dodo = { checkoutSessions: { retrieve: async () => ({ payment_status: "succeeded", customer_email: "buyer@example.com" }) } };
  r = res(); await verifyFn(req("POST", { session_id: "cks_123456" }), r);
  assert.equal(r.code, 200); assert.ok(r.data.token); assert.equal(r.data.email, undefined, "no email in the response");
  const tok = r.data.token;
  r = res(); await verifyFn(req("POST", { token: tok }), r); assert.equal(r.data.pro, true);
  r = res(); await verifyFn(req("POST", { token: tok + "x" }), r); assert.equal(r.data.pro, false);
  r = res(); await verifyFn(req("POST", { token: "a".repeat(5000) }), r); assert.equal(r.code, 400);
  r = res(); await verifyFn(req("GET"), r); assert.equal(r.code, 405);
});
test("webhook: rejects bad signatures, accepts good ones", async () => {
  const { Readable } = await import("node:stream");
  const mk = (headers) => Object.assign(Readable.from([Buffer.from('{"type":"payment.succeeded"}')]), { method: "POST", headers });
  dodo = { webhooks: { unwrap: (body, { headers }) => { if (headers["webhook-signature"] !== "good") throw new Error("bad"); return JSON.parse(body); } } };
  let r = res(); await webhook(mk({ "webhook-signature": "bad" }), r); assert.equal(r.code, 401);
  r = res(); await webhook(mk({ "webhook-signature": "good" }), r); assert.equal(r.code, 200);
  r = res(); await webhook({ method: "GET", headers: {} }, r); assert.equal(r.code, 405);
});

// ------------------------------------------------------------------ site configuration
const vj = JSON.parse(read("vercel.json"));
const pages = fs.readdirSync(root).filter((f) => f.endsWith(".html")).map((f) => "/" + f.slice(0, -5));
test("vercel.json: no redirect hides a real page", () => {
  for (const r of vj.redirects || []) assert.ok(!pages.includes(r.source), `${r.source} redirects away from an existing page`);
});
test("vercel.json: security headers on every page", () => {
  const all = vj.headers.find((h) => h.source === "/(.*)").headers, get = (k) => all.find((h) => h.key === k)?.value || "";
  const csp = get("Content-Security-Policy");
  for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'"]) assert.ok(csp.includes(d), d);
  assert.doesNotMatch(csp, /'unsafe-eval'/);
  assert.equal(get("X-Frame-Options"), "DENY"); assert.equal(get("X-Content-Type-Options"), "nosniff");
  assert.match(get("Permissions-Policy"), /camera=\(\).*microphone=\(\)/);
  assert.equal(vj.headers.find((h) => h.source === "/api/(.*)").headers[0].value, "no-store");
});
test("every tool in tools.json has a page, a sitemap entry and an offline cache entry", () => {
  const tools = JSON.parse(read("scripts/tools.json")).categories.flatMap((c) => c.tools), sm = read("sitemap.xml"), sw = read("sw.js");
  const keys = tools.map((t) => t.key); assert.equal(new Set(keys).size, keys.length, "G-key shortcuts are unique");
  for (const t of tools) {
    assert.ok(pages.includes(t.slug), t.slug + " page"); assert.ok(sm.includes(t.slug + "<"), t.slug + " sitemap");
    assert.ok(sw.includes(`"${t.slug}"`), t.slug + " offline");
  }
});
test("no secrets committed", () => {
  const files = ["api/_lib.js", "api/checkout.js", "api/verify.js", "api/webhook.js", "assets/pro.js", "vercel.json", ".env.example"];
  for (const f of files) assert.doesNotMatch(read(f), /(dodo_(live|test)_[A-Za-z0-9]{12,}|whsec_[A-Za-z0-9]{12,}|sk_live_)/, f);
  assert.match(read(".gitignore"), /^\.env\*$/m);
});
