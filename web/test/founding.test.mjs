import { test } from "node:test";
import assert from "node:assert/strict";
import { foundingLeft, monthFor, FOUNDING_SPOTS } from "../lib/founding.js";

test("spots left count down and stop at zero", () => {
  assert.equal(foundingLeft(0), FOUNDING_SPOTS);
  assert.equal(foundingLeft(24), 1);
  assert.equal(foundingLeft(25), 0);
  assert.equal(foundingLeft(40), 0);
});

test("an unknown count promises nothing", () => {
  assert.equal(foundingLeft(null), 0);
  assert.equal(foundingLeft(undefined), 0);
  assert.equal(foundingLeft(-1), 0);
});

test("only Singularity gets the founding month, only while spots are left", () => {
  assert.equal(monthFor({ id: "singularity", month: 30 }, 3), 25);
  assert.equal(monthFor({ id: "singularity", month: 30 }, 0), 30);
  assert.equal(monthFor({ id: "explorer", month: 12 }, 3), 12);
});
