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

test("league card ranks teams by power and names the void honestly", () => {
  const teams = [
    { id: 1, name: "Champs", players: [P("a", "QB", 400, 9, { top: true }), P("b", "RB", 300, 8, { top: true, age: 31, move: 2 })] },
    { id: 2, name: "Middle", players: [P("c", "QB", 300, 6), P("d", "RB", 200, 5, { move: -1 })] },
    { id: 3, name: "Void", players: [P("e", "QB", 100, 2), P("f", "RB", 50, 1)] },
  ];
  const { teams: out, awards } = buildLeagueCard(teams, ["QB", "RB"]);
  assert.deepEqual(out.map((t) => [t.name, t.rank]), [["Champs", 1], ["Middle", 2], ["Void", 3]]);
  assert.equal(out[0].quadrant, "dynasty");
  assert.equal(out[2].quadrant, "void");
  const by = Object.fromEntries(awards.map((a) => [a.key, a]));
  assert.equal(by.void.team, "Void");
  assert.equal(by.chips.team, "Champs");
  assert.equal(by.hot.team, "Champs");
  assert.equal(by.cold.team, "Middle");
});

test("league card token: digits only", () => {
  assert.deepEqual(cleanCard({ k: "l", id: "1180123456789012345" }), { k: "l", id: "1180123456789012345" });
  assert.equal(cleanCard({ k: "l", id: "abc" }), null);
  assert.equal(cleanCard({ k: "l", id: 123456789 }), null);
});
