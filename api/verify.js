// POST { session_id } → a signed Pro token once Dodo reports the payment succeeded.
// POST { token }      → { pro: true|false } (signature check only, no network).
const { client, sign, verify, body: readBody, limited } = require("./_lib");
const TEN_YEARS = 10 * 365 * 24 * 3600;
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (limited(req, 40)) return res.status(429).json({ error: "Too many attempts. Wait a minute." });
  const body = readBody(req);
  try {
    if (body.token) { if (String(body.token).length > 2000) return res.status(400).json({ error: "Bad token" }); const p = verify(body.token); return res.status(200).json({ pro: !!p, plan: p && p.plan }); }
    const id = String(body.session_id || "");
    if (!/^[\w-]{6,80}$/.test(id)) return res.status(400).json({ error: "Bad session" });
    const s = await client().checkoutSessions.retrieve(id);
    if (s.payment_status !== "succeeded") return res.status(202).json({ pro: false, status: s.payment_status || "pending" });
    const token = sign({ plan: "pro", sid: id, exp: Math.floor(Date.now() / 1000) + TEN_YEARS });
    res.status(200).json({ pro: true, plan: "pro", token });
  } catch (e) {
    console.error("verify", e && e.message);
    res.status(502).json({ error: "Could not verify the payment." });
  }
};
