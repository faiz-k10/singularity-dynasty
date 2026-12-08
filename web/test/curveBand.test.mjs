import { test } from "node:test";
import assert from "node:assert/strict";
import { bandAt } from "../lib/curveBand.js";

test("the baseline band is floor to ceiling, 80%", () => {
  const b = bandAt(1e-9, 8, 15, 30);
  assert.ok(Math.abs(b.lo - 8) < 1e-3 && Math.abs(b.hi - 30) < 1e-3);
  assert.ok(Math.abs(b.chance - 0.8) < 0.001);
});

test("halfway up, each end is halfway to the floor / ceiling", () => {
  const b = bandAt(0.5, 8, 15, 30);
  assert.ok(Math.abs(b.lo - 11.5) < 1e-9 && Math.abs(b.hi - 22.5) < 1e-9);
  assert.ok(b.chance > 0.45 && b.chance < 0.52); // 2 * (phi(0.64) - 0.5) = 0.478
});

test("the band shrinks to the median at the peak; outside the hump is null", () => {
  assert.ok(bandAt(1, 8, 15, 30).chance < 1e-6); // phi is accurate to ~1e-7
  assert.equal(bandAt(0, 8, 15, 30), null);
  assert.equal(bandAt(1.2, 8, 15, 30), null);
});
