// Pro unlock: stateless signed token in localStorage. Everything stays free unless GATING is turned on.
const KEY = "ed-pro-v1";
export const GATING = false; // flip to true to lock Pro-only features behind the unlock
export const token = () => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const isPro = () => !!token();
const post = async (url, body) => { const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }; };
export async function checkout() {
  const r = await post("/api/checkout", {});
  if (!r.ok) throw new Error(r.data.error || "Checkout unavailable");
  try { sessionStorage.setItem("ed-pro-sid", r.data.session_id); } catch {}
  let u; try { u = new URL(r.data.checkout_url); } catch {}
  if (!u || u.protocol !== "https:") throw new Error("Checkout unavailable");
  location.href = u.href;
}
export async function claim() { // after returning from checkout
  let sid = ""; try { sid = sessionStorage.getItem("ed-pro-sid") || ""; } catch {}
  if (!sid) return { state: "none" };
  for (let i = 0; i < 8; i++) {
    const r = await post("/api/verify", { session_id: sid });
    if (r.ok && r.data.token) { localStorage.setItem(KEY, r.data.token); sessionStorage.removeItem("ed-pro-sid"); return { state: "pro" }; }
    if (r.status !== 202) return { state: "error" };
    await new Promise((s) => setTimeout(s, 1500)); // payment may take a moment to settle
  }
  return { state: "pending" };
}
export async function restore(tok) { const r = await post("/api/verify", { token: tok.trim() }); if (r.data.pro) { localStorage.setItem(KEY, tok.trim()); return true; } return false; }
/** Use in gated features: `if (!(await need("8K export"))) return;` */
export async function need(feature) {
  if (!GATING || isPro()) return true;
  if (confirm(`${feature} is part of Pro. Open the Pro page?`)) location.href = "/pro";
  return false;
}
