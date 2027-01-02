// POST → { checkout_url, session_id }. The product id lives on the server, never in the browser.
const { client, origin, limited } = require("./_lib");
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (limited(req, 10)) return res.status(429).json({ error: "Too many attempts. Wait a minute." });
  const product = process.env.DODO_PRODUCT_PRO;
  if (!product || !process.env.DODO_PAYMENTS_API_KEY) return res.status(503).json({ error: "Payments are not configured yet." });
  try {
    const session = await client().checkoutSessions.create({
      product_cart: [{ product_id: product, quantity: 1 }],
      return_url: `${origin()}/pro?return=1`,
      metadata: { plan: "pro" },
    });
    res.status(200).json({ checkout_url: session.checkout_url, session_id: session.session_id });
  } catch (e) {
    console.error("checkout", e && e.message);
    res.status(502).json({ error: "Could not start checkout. Try again." });
  }
};
