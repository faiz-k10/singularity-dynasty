// The Singularity founding price (founder, Dec 6 2026): the first 25 Singularity subscriptions on monthly billing pay $25 a
// month instead of $30, kept for as long as that subscription runs (Stripe keeps a subscription on the price it started on).
// A spot is "taken" by any subscription ever started on the founding price, cancelled ones included, so the first 25 stay the
// first 25. Pure: the count comes from lib/billing.js foundingTaken(), the page asks /api/founding.
export const FOUNDING_SPOTS = 25;
export const FOUNDING_MONTH = 25; // dollars a month; the regular monthly price is in PLANS (app/HeaderMenus.js)

export function foundingLeft(taken) {
  const n = typeof taken === "number" ? taken : NaN;
  if (!Number.isFinite(n) || n < 0) return 0; // unknown -> no founding price (never promise a spot we can't count)
  return Math.max(0, FOUNDING_SPOTS - Math.floor(n));
}

// The monthly price to show for a plan: the founding price while spots are left (Singularity only).
export function monthFor(plan, left) {
  return plan.id === "singularity" && left > 0 ? FOUNDING_MONTH : plan.month;
}
