// Every saved league's "Event Horizon of Truth" map, made ready each Tuesday (founder, Dec 6 2026: "each league's card ready automatically
// every Tuesday"). Run by weekly-run.mjs tuesday-full-run after the publish and the site refresh; never fatal there.
// For every Sleeper league someone has saved it asks the live site for that week's picture, wide and tall, so the image is drawn once and kept
// by the CDN for the day (app/c/[token]/image: a request carrying ?w=<week stamp> is cached 24 hours). The member's Share League Map button
// asks for the same address (app/api/card), so it opens at once.
//   node --env-file=.env.local scripts/make-league-cards.mjs
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { signCard } from "../lib/cardToken.js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.log("League cards skipped: no Supabase keys."); process.exit(0); }
const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://dynastysingularity.com").replace(/\/$/, "");
const secret = createHash("sha256").update(`sd-share-card:${process.env.CARD_SECRET || key}`).digest(); // same as lib/cardData.js cardSecret
const db = createClient(url, key, { auth: { persistSession: false } });

const [{ data: teams, error }, { data: wk }] = await Promise.all([
  db.from("saved_teams").select("platform_league_id"),
  db.from("redraft_rankings").select("season, week").order("season", { ascending: false }).order("week", { ascending: false }).limit(1).maybeSingle(),
]);
if (error) { console.log(`League cards skipped: ${error.message}`); process.exit(0); }
if (!wk) { console.log("League cards skipped: no published week."); process.exit(0); }
const stamp = wk.season * 100 + wk.week;
const ids = [...new Set((teams || []).map((t) => String(t.platform_league_id)).filter(Boolean))];

let made = 0, failed = 0;
for (const id of ids) {
  const token = signCard({ k: "l", id }, secret);
  if (!token) { failed++; continue; }
  const base = `${site}/c/${token}/image?w=${stamp}`;
  try {
    const rs = await Promise.all([fetch(base), fetch(`${base}&f=tall`)]);
    if (rs.every((r) => r.ok)) made++; else failed++;
    await Promise.all(rs.map((r) => r.arrayBuffer().catch(() => null)));
  } catch {
    failed++;
  }
}
console.log(`League cards: ${made} of ${ids.length} leagues ready for week ${wk.week}${failed ? ` (${failed} failed)` : ""}.`);
