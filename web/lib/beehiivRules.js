// beehiiv, the pure parts (tested; also used by scripts/sync-beehiiv.mjs, which runs under plain node). The server calls live in
// lib/beehiiv.js. beehiiv is where The Singularity Drive is written and sent (founder, Dec 6 2026); the site only shows the newest
// issues and hands new subscribers over.

export const BEEHIIV_API = "https://api.beehiiv.com/v2";

// The custom fields the founder creates in beehiiv (Audience -> Custom fields). A field that doesn't exist there makes beehiiv
// refuse the whole call, so the caller retries without them (see pushSubscriber).
export const FIELDS = { first: "First Name", last: "Last Name", type: "Manager Type" };

// A beehiiv post -> what the newsletter list on the landing page shows. Null for anything not live and public.
export function issueFromPost(p) {
  if (!p || typeof p !== "object") return null;
  const url = typeof p.web_url === "string" && /^https:\/\//.test(p.web_url) ? p.web_url : null;
  const title = String(p.title || "").trim().slice(0, 200);
  const when = Number(p.publish_date);
  if (!url || !title || !Number.isFinite(when) || when <= 0) return null;
  if (p.status && p.status !== "confirmed") return null;
  return { from: "beehiiv", id: String(p.id || url), title, subtitle: String(p.subtitle || "").trim().slice(0, 300), url, published_at: new Date(when * 1000).toISOString() };
}

// The newest `n` live issues, newest first, from a posts response.
export function issuesFrom(json, n = 3) {
  const list = Array.isArray(json?.data) ? json.data : [];
  return list.map(issueFromPost).filter(Boolean).sort((a, b) => b.published_at.localeCompare(a.published_at)).slice(0, n);
}

// The body for POST /publications/{id}/subscriptions. `fields: false` leaves the custom fields out (the retry).
export function subscriptionBody({ email, first, last, type, source }, { fields = true } = {}) {
  const body = {
    email: String(email || "").trim().toLowerCase(),
    reactivate_existing: false, // someone who unsubscribed in beehiiv stays unsubscribed
    send_welcome_email: false, // the welcome comes from the beehiiv automation (trigger: Signed up, source API), not beehiiv's built-in email -- both would send two
    utm_source: "dynastysingularity.com",
    utm_medium: String(source || "website").replace(/[^a-z-]/gi, "").slice(0, 30) || "website",
  };
  const custom = [[FIELDS.first, first], [FIELDS.last, last], [FIELDS.type, type]]
    .filter(([, v]) => typeof v === "string" && v.trim())
    .map(([name, value]) => ({ name, value: value.trim().slice(0, 100) }));
  if (fields && custom.length) body.custom_fields = custom;
  return body;
}

// A publication id looks like pub_<uuid>.
export const validPublication = (id) => /^pub_[0-9a-f-]{20,}$/i.test(String(id || ""));

// The body that changes only Manager Type on someone already subscribed (a retaken quiz, founder Dec 6 2026). Null with no type.
export function managerTypeBody(type) {
  const v = typeof type === "string" ? type.trim().slice(0, 100) : "";
  return v ? { custom_fields: [{ name: FIELDS.type, value: v }] } : null;
}
