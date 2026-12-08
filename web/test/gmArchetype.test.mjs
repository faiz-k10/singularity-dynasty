import { test } from "node:test";
import assert from "node:assert/strict";
import { GM_ARCHETYPE_QUESTIONS as Q, gmTraits, scoreGmArchetype } from "../lib/insights/gmArchetype.js";

const answers = (ids) => Object.fromEntries(Q.map((q, i) => [q.key, ids[i]]));

test("ten questions, four distinct options each, every weight a three-trait vector", () => {
  assert.equal(Q.length, 10);
  for (const q of Q) {
    assert.deepEqual(q.options.map((o) => o.value), [1, 2, 3, 4]);
    for (const o of q.options) assert.equal(o.w.length, 3);
  }
});

test("typical managers get the type that fits them", () => {
  assert.equal(scoreGmArchetype(answers([1, 2, 2, 1, 3, 1, 1, 2, 1, 1])).key, "win_now_aggressor");
  assert.equal(scoreGmArchetype(answers([4, 2, 2, 4, 2, 3, 4, 2, 4, 3])).key, "patient_architect");
  assert.equal(scoreGmArchetype(answers([2, 4, 4, 2, 4, 2, 3, 1, 3, 1])).key, "steady_hand");
  assert.equal(scoreGmArchetype(answers([3, 2, 1, 2, 2, 4, 2, 2, 2, 1])).key, "opportunist");
  assert.equal(scoreGmArchetype(answers([2, 1, 3, 2, 1, 3, 1, 4, 1, 2])).key, "boom_bust_gambler");
});

test("traits stay within -1..1 and the result carries the extra lines", () => {
  const r = scoreGmArchetype(answers([1, 1, 1, 1, 1, 1, 1, 4, 1, 2]));
  for (const v of Object.values(r.traits)) assert.ok(v >= -1 && v <= 1);
  assert.ok(r.edge && r.watch && r.label && r.blurb);
  assert.deepEqual(gmTraits({}), [0, 0, 0]);
});
