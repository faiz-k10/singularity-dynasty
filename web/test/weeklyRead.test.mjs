import test from "node:test";
import assert from "node:assert/strict";
import { weeklyRead } from "../lib/weeklyRead.js";

test("floor and ceiling words come from his percentiles", () => {
  assert.equal(weeklyRead({ opponent: "DAL", projection: 12, statPct: { floor: 80, ceiling: 20, projection: 50 } }), "Safe floor, low ceiling this week.");
  assert.equal(weeklyRead({ opponent: "DAL", projection: 12, statPct: { floor: 10, ceiling: 95, projection: 95 }, defLean: { call: "SMASH" } }),
    "Shaky floor, big ceiling this week. One of the best plays at his position. The matchup helps.");
});
test("bye, out and missing numbers", () => {
  assert.equal(weeklyRead({ opponent: "NA", projection: 0 }), "On a bye this week.");
  assert.equal(weeklyRead({ opponent: "DAL", projection: 0 }), "Listed out this week.");
  assert.equal(weeklyRead({ opponent: "DAL", projection: 9, statPct: {} }), null);
});
