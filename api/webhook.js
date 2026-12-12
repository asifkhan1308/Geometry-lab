// Dodo → us. Verifies the signature on the raw body. Pro access is granted through /api/verify,
// so this endpoint just acknowledges (and logs refunds so you can see them in Vercel logs).
const { client } = require("./_lib");
module.exports.config = { api: { bodyParser: false } };
const raw = (req) => new Promise((ok, no) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c).toString("utf8"))); req.on("error", no); });
module.exports = Object.assign(async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  let event;
  try {
    const body = await raw(req);
    event = client().webhooks.unwrap(body, { headers: {
      "webhook-id": req.headers["webhook-id"], "webhook-signature": req.headers["webhook-signature"], "webhook-timestamp": req.headers["webhook-timestamp"] } });
  } catch { return res.status(401).json({ error: "Invalid signature" }); }
  console.log("dodo webhook", event.type);
  res.status(200).json({ received: true });
}, { config: { api: { bodyParser: false } } });
