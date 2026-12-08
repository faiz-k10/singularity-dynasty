import { test } from "node:test";
import assert from "node:assert/strict";
import { SAVED_TEAM_LIMITS, savedTeamLimit } from "../lib/tierLimits.js";

test("savedTeamLimit: known tiers", () => {
  assert.equal(savedTeamLimit("stargazer"), 1);
  assert.equal(savedTeamLimit("explorer"), 10);
  assert.equal(savedTeamLimit("singularity"), null, "unlimited");
});

test("savedTeamLimit: null (unlimited) must not fall through to the stargazer cap", () => {
  // The bug this guards: `SAVED_TEAM_LIMITS[tier] ?? stargazer` would turn
  // a real `null` (unlimited) into 1. Paid tiers must stay uncapped.
  assert.equal(savedTeamLimit("singularity"), null);
  assert.notEqual(savedTeamLimit("singularity"), SAVED_TEAM_LIMITS.stargazer);
  assert.ok(savedTeamLimit("explorer") > SAVED_TEAM_LIMITS.stargazer);
});

test("savedTeamLimit: unknown / missing tier -> stargazer cap", () => {
  assert.equal(savedTeamLimit("bogus"), 1);
  assert.equal(savedTeamLimit(undefined), 1);
  assert.equal(savedTeamLimit(null), 1);
  assert.equal(savedTeamLimit(""), 1);
});

test("SAVED_TEAM_LIMITS shape stays in sync with the pricing copy", () => {
  assert.deepEqual(Object.keys(SAVED_TEAM_LIMITS).sort(), ["explorer", "singularity", "stargazer"]);
});

test("trialRestart moves the 14 days to the email confirmation", async () => {
  const { trialRestart } = await import("../lib/tierLimits.js");
  const D = 86_400_000, t0 = Date.parse("2026-12-01T19:29:00Z");
  const prof = { tier: "stargazer", bonus_tier: "explorer", trial_started_at: new Date(t0).toISOString(), bonus_until: new Date(t0 + 14 * D).toISOString() };
  const conf = new Date(t0 + 7 * D).toISOString();
  const p = trialRestart(prof, conf, t0 + 7 * D);
  assert.equal(p.trial_started_at, conf);
  assert.equal(p.bonus_until, new Date(t0 + 21 * D).toISOString());
  // idempotent once moved
  assert.equal(trialRestart({ ...prof, ...p }, conf, t0 + 8 * D), null);
  // confirmed right away: nothing to move
  assert.equal(trialRestart(prof, new Date(t0 + 30_000).toISOString(), t0 + D), null);
  // never for a paid member or a non-trial bonus
  assert.equal(trialRestart({ ...prof, tier: "explorer" }, conf, t0 + 7 * D), null);
  assert.equal(trialRestart({ ...prof, bonus_tier: "singularity" }, conf, t0 + 7 * D), null);
  // a trial that would already be over stays over
  assert.equal(trialRestart(prof, conf, t0 + 30 * D), null);
});
