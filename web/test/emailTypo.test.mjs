import { test } from "node:test";
import assert from "node:assert/strict";
import { emailTypo } from "../lib/emailTypo.js";
import { isLimited, recordHit } from "../lib/rateLimit.js";

test("emailTypo suggests the right domain", () => {
  assert.equal(emailTypo("rob@gmial.com"), "rob@gmail.com");
  assert.equal(emailTypo(" Rob.C@Hotmial.com "), "Rob.C@hotmail.com");
  assert.equal(emailTypo("rob@gmail.com"), null);
  assert.equal(emailTypo("rob"), null);
  assert.equal(emailTypo(""), null);
});

test("isLimited / recordHit count only what is recorded", () => {
  const m = new Map();
  assert.equal(isLimited(m, "a", 0, 2, 1000), false);
  recordHit(m, "a", 0, 1000); recordHit(m, "a", 10, 1000);
  assert.equal(isLimited(m, "a", 20, 2, 1000), true);
  assert.equal(isLimited(m, "a", 1500, 2, 1000), false);
});
