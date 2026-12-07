// Sets up the Stripe Customer Portal (what "Manage Billing" opens): payment method updates, invoice history, cancellation at
// the end of the period, and SWITCHING PLANS between Explorer and Singularity (monthly / annual, prorated). Plan switching
// matters because checkout sends anyone who already has a subscription here instead of starting a second one
// (app/api/checkout/route.js).
//
// Usage (test or live, whichever key it is given; scripts/stripe-go-live.mjs runs it for live):
//   node --env-file=.env.local scripts/setup-billing-portal.mjs
//
// Safe to re-run: it updates the existing configurations in place, or creates them.
//
// TWO configurations (Dec 6 2026, Singularity is capped at 15 members, lib/tierLimits.js):
//   - the DEFAULT one lets a member switch only between the Explorer prices, so nobody can move onto Singularity here and skip
//     the cap
//   - the FULL one (metadata sd_portal=full) lists every price; lib/billing.js portalSession() gives it to Singularity members
//     and to the upgrade screen checkout opens once it has checked a spot is free

import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const PRICE_ENV = ["STRIPE_PRICE_EXPLORER_MONTHLY", "STRIPE_PRICE_EXPLORER_ANNUAL", "STRIPE_PRICE_SINGULARITY_MONTHLY", "STRIPE_PRICE_SINGULARITY_ANNUAL"];

async function main() {
  const missing = PRICE_ENV.filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing ${missing.join(", ")} -- run create-stripe-products.mjs and set them first.`);

  // The portal lists switchable plans per product: { product, prices: [...] }.
  const byProduct = new Map();
  for (const k of PRICE_ENV) {
    const price = await stripe.prices.retrieve(process.env[k]);
    const product = typeof price.product === "string" ? price.product : price.product.id;
    byProduct.set(product, [...(byProduct.get(product) || []), price.id]);
  }

  const settingsFor = (products) => ({
    business_profile: { headline: "Dynasty Singularity subscription management" },
    features: {
      customer_update: { enabled: true, allowed_updates: ["email"] },
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: ["price"],
        proration_behavior: "create_prorations",
        products,
      },
    },
  });
  const all = [...byProduct].map(([product, prices]) => ({ product, prices }));
  const explorerProduct = (await stripe.prices.retrieve(process.env.STRIPE_PRICE_EXPLORER_MONTHLY)).product;
  const explorerOnly = all.filter((p) => p.product === (typeof explorerProduct === "string" ? explorerProduct : explorerProduct.id));

  const existing = await stripe.billingPortal.configurations.list({ limit: 100 });
  const full = existing.data.find((c) => c.active && c.metadata?.sd_portal === "full");
  const current = existing.data.find((c) => c.is_default) || existing.data.find((c) => c.active && c.id !== full?.id);
  if (current) {
    await stripe.billingPortal.configurations.update(current.id, settingsFor(explorerOnly));
    console.log(`Updated default billing portal configuration ${current.id} (switching between Explorer prices only).`);
  } else {
    const config = await stripe.billingPortal.configurations.create(settingsFor(explorerOnly));
    console.log(`Created default billing portal configuration: ${config.id}`);
  }
  if (full) {
    await stripe.billingPortal.configurations.update(full.id, settingsFor(all));
    console.log(`Updated full billing portal configuration ${full.id} (every plan).`);
  } else {
    const config = await stripe.billingPortal.configurations.create({ ...settingsFor(all), metadata: { sd_portal: "full" } });
    console.log(`Created full billing portal configuration: ${config.id}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
