import { test } from "node:test";
import assert from "node:assert/strict";
import { seasonLine, teamTargetIndex } from "../lib/seasonLine.js";

const rows = [
  { player_name: "A", team: "DET", week: 1, targets: 8, receptions: 6, rec_yards: 70, tds: 1 },
  { player_name: "B", team: "DET", week: 1, targets: 12, receptions: 7, rec_yards: 90, tds: 0 },
  { player_name: "A", team: "DET", week: 2, targets: 5, receptions: 4, rec_yards: 30, tds: 0, rush_att: 2, rush_yards: 9 },
  { player_name: "B", team: "DET", week: 2, targets: 15, receptions: 9, rec_yards: 110, tds: 2 },
];
const idx = teamTargetIndex(rows);
const gamesOf = (n) => rows.filter((r) => r.player_name === n);

test("totals and target share over the games he played", () => {
  const a = seasonLine(gamesOf("A"), idx);
  assert.equal(a.games, 2);
  assert.equal(a.targets, 13);
  assert.equal(a.rec_yards, 100);
  assert.equal(a.rush_yards, 9);
  assert.equal(a.tds, 1);
  assert.equal(a.target_share, 32.5); // 13 of 40
});

test("through a week, and nothing before his first game", () => {
  assert.equal(seasonLine(gamesOf("B"), idx, 1).targets, 12);
  assert.equal(seasonLine(gamesOf("B"), idx, 1).target_share, 60);
  assert.equal(seasonLine(gamesOf("A"), idx, 0), null);
  assert.equal(seasonLine([], idx), null);
});

test("missing values count as zero and no team targets gives no share", () => {
  const l = seasonLine([{ team: null, week: 1, pass_yards: 250, tds: 2 }], {});
  assert.equal(l.pass_yards, 250);
  assert.equal(l.targets, 0);
  assert.equal(l.target_share, null);
});
