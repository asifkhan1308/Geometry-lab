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
const origin = (req) => process.env.SITE_URL || `https://${req.headers["x-forwarded-host"] || req.headers.host}`;
module.exports = { client, sign, verify, origin };
