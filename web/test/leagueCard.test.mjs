import test from "node:test";
import assert from "node:assert/strict";
import { bestLineup, lineupSlots, isSuperflex, rankShare, quadrantOf, buildLeagueCard } from "../lib/leagueCard.js";
import { cleanCard } from "../lib/cardToken.js";

const P = (name, pos, sim, future, extra = {}) => ({ name, pos, age: 25, sim, future, move: 0, top: false, ...extra });

test("lineup slots: most restrictive first, K / DEF / bench dropped", () => {
  assert.deepEqual(lineupSlots(["SUPER_FLEX", "QB", "FLEX", "RB", "K", "DEF", "BN"]), ["QB", "RB", "FLEX", "SUPER_FLEX"]);
  assert.equal(isSuperflex(["QB", "SUPER_FLEX"]), true);
  assert.equal(isSuperflex(["QB", "QB"]), true);
  assert.equal(isSuperflex(["QB", "FLEX"]), false);
});

test("best lineup fills each slot with the best eligible player once", () => {
  const players = [P("q1", "QB", 300), P("q2", "QB", 250), P("r1", "RB", 200), P("w1", "WR", 220), P("t1", "TE", 100)];
  const { total, players: used } = bestLineup(players, ["QB", "RB", "FLEX", "SUPER_FLEX"], (p) => p.sim);
  assert.equal(total, 300 + 200 + 220 + 250);
  assert.deepEqual(used.map((p) => p.name), ["q1", "r1", "w1", "q2"]);
  assert.equal(bestLineup([P("x", "WR", null)], ["WR"], (p) => p.sim).total, 0); // no value -> skipped
});

test("rank share and quadrants", () => {
  assert.deepEqual(rankShare([10, 30, 20]), [0, 1, 0.5]);
  assert.deepEqual(rankShare([5, 5]), [0.5, 0.5]);
  assert.equal(quadrantOf(0.9, 0.9), "dynasty");
  assert.equal(quadrantOf(0.9, 0.1), "lastRide");
  assert.equal(quadrantOf(0.1, 0.9), "rising");
  assert.equal(quadrantOf(0.1, 0.1), "void");
});

test("league card ranks teams by power and gives every team one distinct, true verdict", () => {
  const teams = [
    { id: 1, name: "Champs", playoffOdds: 0.99, players: [P("a", "QB", 400, 9, { dyn: 9 }), P("b", "RB", 300, 8, { move: 2 })] },
    { id: 2, name: "Unlucky", playoffOdds: 0.05, players: [P("c", "QB", 300, 7), P("d", "RB", 280, 6)] },
    { id: 3, name: "Middle", playoffOdds: 0.5, players: [P("g", "QB", 200, 5), P("h", "RB", 200, 4)] },
    { id: 4, name: "Lucky", playoffOdds: 0.9, players: [P("i", "QB", 150, 3), P("j", "RB", 150, 2)] },
    { id: 5, name: "Void", playoffOdds: 0.01, players: [P("e", "QB", 100, 2), P("f", "RB", 50, 1)] },
  ];
  const { teams: out } = buildLeagueCard(teams, ["QB", "RB"]);
  assert.deepEqual(out.map((t) => t.name), ["Champs", "Unlucky", "Middle", "Lucky", "Void"]);
  const v = Object.fromEntries(out.map((t) => [t.name, t.verdict.key]));
  assert.equal(v.Champs, "teamToBeat"); // leads both numbers
  assert.equal(v.Void, "void");
  assert.equal(v.Unlucky, "robbed"); // top-third lineup this season, 5% playoffs
  assert.equal(v.Lucky, "fraud"); // bottom-third lineup this season, 90% playoffs
  assert.equal(new Set(out.map((t) => t.verdict.key)).size, out.length); // each verdict once
  for (const t of out) assert.ok(t.verdict.text && t.verdict.short && t.verdict.label);
});

test("league card token: digits only", () => {
  assert.deepEqual(cleanCard({ k: "l", id: "1180123456789012345" }), { k: "l", id: "1180123456789012345" });
  assert.equal(cleanCard({ k: "l", id: "abc" }), null);
  assert.equal(cleanCard({ k: "l", id: 123456789 }), null);
});
