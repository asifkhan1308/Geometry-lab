// Shared helpers for the payment functions. Stateless: no database.
const crypto = require("crypto");
const DodoPayments = require("dodopayments");

function client() {
  return new DodoPayments({
    bearerToken: process.env.DODO_PAYMENTS_API_KEY,
    webhookKey: process.env.DODO_PAYMENTS_WEBHOOK_KEY,
    environment: process.env.DODO_PAYMENTS_ENVIRONMENT === "live_mode" ? "live_mode" : "test_mode",
  });
}
const b64 = (b) => Buffer.from(b).toString("base64url");
function secret() { const s = process.env.PRO_TOKEN_SECRET; if (!s || s.length < 24) throw new Error("PRO_TOKEN_SECRET is not set"); return s; }
function sign(payload) { const body = b64(JSON.stringify(payload)); return body + "." + crypto.createHmac("sha256", secret()).update(body).digest("base64url"); }
function verify(token) {
  try {
    const [body, mac] = String(token).split(".");
    const good = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
    if (!mac || mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp && p.exp < Date.now() / 1000 ? null : p;
  } catch { return null; }
}
// Where Dodo sends the buyer back. Never taken from request headers (a forged Host could redirect buyers elsewhere):
// SITE_URL if set, else the production domain Vercel provides, else localhost for `vercel dev`.
function origin() {
  const u = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) || "http://localhost:3000";
  return u.replace(/\/+$/, "");
}
// JSON body, whether Vercel parsed it or not. Bad JSON → {} (the handlers then answer 400).
function body(req) { if (req.body && typeof req.body === "object") return req.body; try { return JSON.parse(req.body || "{}") || {}; } catch { return {}; } }
// Best-effort per-instance limit (serverless instances don't share memory; Vercel's firewall can add a global one).
const hits = new Map();
function limited(req, max = 30, windowMs = 60000) {
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "?", now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < windowMs); h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > max;
}
module.exports = { client, sign, verify, origin, body, limited };
