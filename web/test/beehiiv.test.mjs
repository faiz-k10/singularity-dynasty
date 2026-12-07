import test from "node:test";
import assert from "node:assert/strict";
import { issueFromPost, issuesFrom, managerTypeBody, subscriptionBody, validPublication } from "../lib/beehiivRules.js";

const post = (o = {}) => ({ id: "post_1", title: "Week 14: buy the dip", subtitle: "Three names", web_url: "https://letter.example.com/p/week-14", publish_date: 1765000000, status: "confirmed", ...o });

test("a live post becomes an issue", () => {
  const i = issueFromPost(post());
  assert.equal(i.title, "Week 14: buy the dip");
  assert.equal(i.url, "https://letter.example.com/p/week-14");
  assert.equal(i.published_at, new Date(1765000000 * 1000).toISOString());
});

test("drafts, missing links and non-https links are dropped", () => {
  assert.equal(issueFromPost(post({ status: "draft" })), null);
  assert.equal(issueFromPost(post({ web_url: null })), null);
  assert.equal(issueFromPost(post({ web_url: "javascript:alert(1)" })), null);
  assert.equal(issueFromPost(post({ title: "  " })), null);
  assert.equal(issueFromPost(null), null);
});

test("issues come newest first, capped", () => {
  const json = { data: [post({ id: "a", publish_date: 100 }), post({ id: "b", publish_date: 300 }), post({ id: "c", publish_date: 200 }), post({ id: "d", status: "draft", publish_date: 400 })] };
  assert.deepEqual(issuesFrom(json, 2).map((i) => i.id), ["b", "c"]);
  assert.deepEqual(issuesFrom({}), []);
});

test("subscription body: lower-cased email, custom fields only when filled, never reactivates", () => {
  const b = subscriptionBody({ email: " Jo@Mail.com ", first: "Jo", last: "", type: "The Architect", source: "quiz" });
  assert.equal(b.email, "jo@mail.com");
  assert.equal(b.reactivate_existing, false);
  assert.equal(b.utm_medium, "quiz");
  assert.deepEqual(b.custom_fields.map((f) => f.name), ["First Name", "Manager Type"]);
  assert.equal(subscriptionBody({ email: "a@b.co", first: "Jo" }, { fields: false }).custom_fields, undefined);
});

test("publication id shape", () => {
  assert.equal(validPublication("pub_00000000-0000-0000-0000-000000000000"), true);
  assert.equal(validPublication("abc"), false);
});

test("a retaken quiz changes only Manager Type", () => {
  assert.deepEqual(managerTypeBody(" The Steady Hand "), { custom_fields: [{ name: "Manager Type", value: "The Steady Hand" }] });
  assert.equal(managerTypeBody(""), null);
  assert.equal(managerTypeBody(null), null);
});
