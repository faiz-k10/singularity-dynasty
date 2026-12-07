// One-time: copy the newsletter list (our `subscribers` table) into beehiiv, where The Singularity Drive is sent (Dec 6 2026).
//
//   node --env-file=.env.local scripts/sync-beehiiv.mjs                    dry run: counts only, sends nothing
//   node --env-file=.env.local scripts/sync-beehiiv.mjs --send             adds them to beehiiv
//   ... --include-signups                                                  also people added by account sign-up before Dec 6 2026
//
// Left out by default: anyone who unsubscribed, and source "signup" rows -- until Dec 6 2026 every new account was put on the list
// with no choice, and beehiiv only accepts people who opted in (importing them can get the publication's sending limited). Only
// add them with --include-signups if you're sure. Someone beehiiv already has, or who unsubscribed there, is left as beehiiv has
// them (reactivate_existing: false). New sign-ups reach beehiiv on their own (lib/beehiiv.js), so this is needed once.
import { createClient } from "@supabase/supabase-js";
import { BEEHIIV_API, subscriptionBody, validPublication } from "../lib/beehiivRules.js";
import { archetypeLabel } from "../lib/insights/gmArchetype.js";

const send = process.argv.includes("--send");
const withSignups = process.argv.includes("--include-signups");
const key = process.env.BEEHIIV_API_KEY;
const pub = process.env.BEEHIIV_PUBLICATION_ID;
if (send && (!key || !validPublication(pub))) {
  console.error("Set BEEHIIV_API_KEY and BEEHIIV_PUBLICATION_ID (pub_...) in .env.local first.");
  process.exit(1);
}

const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
async function readAll(cols) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("subscribers").select(cols).order("email").range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data);
    if (data.length < 1000) return out;
  }
}
let rows;
try {
  rows = await readAll("email, source, unsubscribed_at, first_name, last_name, archetype");
} catch {
  rows = await readAll("email, source, unsubscribed_at"); // before migration 0047
}
const live = rows.filter((r) => !r.unsubscribed_at);
const pick = live.filter((r) => withSignups || r.source !== "signup");
console.log(`${rows.length} on the list, ${live.length} subscribed, ${live.length - pick.length} sign-up adds left out, ${pick.length} to send.`);
if (!send) {
  console.log("Dry run. Add --send to add them to beehiiv.");
  process.exit(0);
}

let ok = 0, failed = 0;
for (const r of pick) {
  const person = { email: r.email, first: r.first_name, last: r.last_name, type: archetypeLabel(r.archetype), source: r.source || "import" };
  const post = (fields) =>
    fetch(`${BEEHIIV_API}/publications/${pub}/subscriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...subscriptionBody(person, { fields }), send_welcome_email: false }),
    });
  let res = await post(true);
  if (!res.ok && res.status >= 400 && res.status < 500 && res.status !== 429) res = await post(false);
  if (res.status === 429) {
    await new Promise((w) => setTimeout(w, 5000));
    res = await post(true);
  }
  if (res.ok) ok++;
  else {
    failed++;
    console.error(r.email.replace(/^(.).*@/, "$1***@"), res.status);
  }
  await new Promise((w) => setTimeout(w, 250)); // stay well under beehiiv's rate limit
}
console.log(`Done: ${ok} added, ${failed} failed.`);
