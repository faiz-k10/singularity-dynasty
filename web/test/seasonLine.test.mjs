import { test } from "node:test";
import assert from "node:assert/strict";
import { seasonLine, teamTargetIndex } from "../lib/seasonLine.js";

const rows = [
  { player_name: "A", team: "DET", week: 1, targets: 8, receptions: 6, rec_yards: 70, rec_tds: 1, rush_tds: 0 },
  { player_name: "B", team: "DET", week: 1, targets: 12, receptions: 7, rec_yards: 90, rec_tds: 0 },
  { player_name: "A", team: "DET", week: 2, targets: 5, receptions: 4, rec_yards: 30, rec_tds: 0, rush_att: 2, rush_yards: 9, rush_tds: 1 },
  { player_name: "B", team: "DET", week: 2, targets: 15, receptions: 9, rec_yards: 110, rec_tds: 2 },
];
const idx = teamTargetIndex(rows);
const gamesOf = (n) => rows.filter((r) => r.player_name === n);

test("totals keyed like the simulation's stats, and target share", () => {
  const a = seasonLine(gamesOf("A"), idx);
  assert.equal(a.games, 2);
  assert.equal(a.targets, 13);
  assert.equal(a.receiving_yards, 100);
  assert.equal(a.rushing_yards, 9);
  assert.equal(a.receiving_tds, 1);
  assert.equal(a.rushing_tds, 1);
  assert.equal(a.target_share, 32.5); // 13 of 40
});

test("through a week, and nothing before his first game", () => {
  assert.equal(seasonLine(gamesOf("B"), idx, 1).targets, 12);
  assert.equal(seasonLine(gamesOf("B"), idx, 1).target_share, 60);
  assert.equal(seasonLine(gamesOf("A"), idx, 0), null);
  assert.equal(seasonLine([], idx), null);
});

test("a stat the log doesn't carry is null, not zero", () => {
  const l = seasonLine([{ team: null, week: 1, pass_yards: 250 }], {});
  assert.equal(l.passing_yards, 250);
  assert.equal(l.passing_tds, null); // no split columns yet (before migration 0050)
  assert.equal(l.passing_interceptions, null);
  assert.equal(l.target_share, null);
});
