import "server-only"; // holds the beehiiv API key
import { BEEHIIV_API, issuesFrom, managerTypeBody, subscriptionBody, validPublication } from "@/lib/beehiivRules";

// beehiiv's API (pure rules in lib/beehiivRules.js). Both calls are optional: with no BEEHIIV_API_KEY / BEEHIIV_PUBLICATION_ID set,
// or beehiiv down, they do nothing and the site carries on (the landing page falls back to the `posts` table; the subscriber is
// still saved in our own `subscribers` table).
function config() {
  const key = process.env.BEEHIIV_API_KEY;
  const pub = process.env.BEEHIIV_PUBLICATION_ID;
  return key && validPublication(pub) ? { key, pub } : null;
}

export const beehiivReady = () => Boolean(config());

async function call(path, init = {}) {
  const c = config();
  if (!c) return null;
  const res = await fetch(`${BEEHIIV_API}/publications/${c.pub}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${c.key}`, "Content-Type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  return res;
}

// The newest live issues, or null when beehiiv isn't set up or didn't answer (the caller falls back). Throws nothing.
export async function latestIssues(n = 3) {
  try {
    const res = await call(`/posts?status=confirmed&platform=both&order_by=publish_date&direction=desc&limit=${Math.max(n * 2, 6)}`);
    if (!res) return null;
    if (!res.ok) {
      console.error("[beehiiv] posts", res.status);
      return null;
    }
    return issuesFrom(await res.json(), n);
  } catch (e) {
    console.error("[beehiiv] posts", e?.message || e);
    return null;
  }
}

// Adds someone who chose the newsletter to beehiiv. Never throws (a sign-up must not fail because of beehiiv). If beehiiv refuses
// the custom fields (not created there yet) it tries again without them.
export async function pushSubscriber(person) {
  try {
    const send = (fields) => call("/subscriptions", { method: "POST", body: JSON.stringify(subscriptionBody(person, { fields })) });
    let res = await send(true);
    if (!res) return { ok: false, reason: "not-configured" };
    if (!res.ok && res.status >= 400 && res.status < 500 && res.status !== 429) res = await send(false);
    if (!res.ok) console.error("[beehiiv] subscribe", res.status, (await res.text().catch(() => "")).slice(0, 200));
    // beehiiv leaves an existing subscriber's fields alone on this call, so a retaken quiz sets Manager Type separately
    if (res.ok && person.type) await setManagerType(person.email, person.type);
    return { ok: res.ok };
  } catch (e) {
    console.error("[beehiiv] subscribe", e?.message || e);
    return { ok: false };
  }
}

// A retaken quiz: changes Manager Type for someone already on the newsletter (founder, Dec 6 2026: the label carries no
// private information, so the newest answer wins, whoever typed the email). Someone not subscribed is left alone (404).
// Never throws.
export async function setManagerType(email, type) {
  const body = managerTypeBody(type);
  const addr = String(email || "").trim().toLowerCase();
  if (!body || !addr) return { ok: false };
  try {
    const res = await call(`/subscriptions/by_email/${encodeURIComponent(addr)}`, { method: "PUT", body: JSON.stringify(body) });
    if (!res) return { ok: false, reason: "not-configured" };
    if (!res.ok && res.status !== 404) console.error("[beehiiv] manager type", res.status, (await res.text().catch(() => "")).slice(0, 200));
    return { ok: res.ok };
  } catch (e) {
    console.error("[beehiiv] manager type", e?.message || e);
    return { ok: false };
  }
}
