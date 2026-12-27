// Only authenticated, completed live Stripe Checkout payments for the configured membership.
// No customer, user, Stripe session or invoice identifier is returned to analytics.
const ZERO_DECIMAL = new Set("BIF CLP DJF GNF JPY KMF KRW MGA PYG RWF VND VUV XAF XOF XPF".split(" "));
const THREE_DECIMAL = new Set(["BHD","JOD","KWD","OMR","TND"]);
export async function purchaseFromSession(session: any, userId: string, priceId: string, sessionId: string) {
  if (!session || session.id !== sessionId || session.object !== "checkout.session" ||
      session.client_reference_id !== userId || session.livemode !== true ||
      session.mode !== "subscription" || session.status !== "complete" || session.payment_status !== "paid" ||
      typeof session.subscription !== "string" || typeof session.invoice !== "string" ||
      !Array.isArray(session.line_items?.data) || session.line_items.has_more !== false ||
      session.line_items.data.length !== 1 || session.line_items.data[0]?.price?.id !== priceId ||
      session.line_items.data[0]?.quantity !== 1) return null;
  const currency = typeof session.currency === "string" ? session.currency.toUpperCase() : "";
  const total = session.amount_total, tax = session.total_details?.amount_tax;
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isSafeInteger(total) || !Number.isSafeInteger(tax) ||
      tax < 0 || total <= tax) return null;
  const units = ZERO_DECIMAL.has(currency) ? 1 : THREE_DECIMAL.has(currency) ? 1000 : 100;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nahtive:stripe-invoice:" + session.invoice));
  const transaction_id = "np_" + Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  return { transaction_id, currency, value: (total-tax)/units };
}

