// A player's season so far from player_game_log: the "current stats" strip over the Season Simulations Percentile panel.
// The game log keeps one combined touchdown count (receiving + rushing + passing) and no interceptions, so the line
// shows "TDs" as a total and has no INT figure. Target share = his targets over his team's targets in the games he
// played (every player's row counts toward his team's weekly total).

// The game-log columns this needs (added to the page's and the history route's game reads).
export const LINE_COLUMNS = "targets, receptions, rec_yards, rush_att, rush_yards, pass_yards, tds";

// What each position shows, left to right: [field, label].
export const LINE_FIELDS = {
  QB: [["games", "Games"], ["pass_yards", "Pass Yds"], ["rush_yards", "Rush Yds"], ["tds", "TDs"]],
  RB: [["games", "Games"], ["rush_att", "Carries"], ["rush_yards", "Rush Yds"], ["receptions", "Rec"], ["rec_yards", "Rec Yds"], ["tds", "TDs"]],
  WR: [["games", "Games"], ["targets", "Targets"], ["receptions", "Rec"], ["rec_yards", "Rec Yds"], ["tds", "TDs"], ["target_share", "Tgt Share"]],
  TE: [["games", "Games"], ["targets", "Targets"], ["receptions", "Rec"], ["rec_yards", "Rec Yds"], ["tds", "TDs"], ["target_share", "Tgt Share"]],
};

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// Team targets per "TEAM|week".
export function teamTargetIndex(rows) {
  const out = {};
  for (const g of rows || []) {
    if (!g.team) continue;
    const k = `${g.team}|${g.week}`;
    out[k] = (out[k] || 0) + num(g.targets);
  }
  return out;
}

// His totals through week `through` (all loaded weeks by default). null when he has no games by then.
export function seasonLine(games, teamTargets, through = Infinity) {
  const played = (games || []).filter((g) => g.week <= through);
  if (played.length === 0) return null;
  const line = { games: played.length, targets: 0, receptions: 0, rec_yards: 0, rush_att: 0, rush_yards: 0, pass_yards: 0, tds: 0 };
  let teamTgt = 0;
  for (const g of played) {
    for (const k of ["targets", "receptions", "rec_yards", "rush_att", "rush_yards", "pass_yards", "tds"]) line[k] += num(g[k]);
    teamTgt += num(teamTargets?.[`${g.team}|${g.week}`]);
  }
  line.target_share = teamTgt > 0 ? Math.round((line.targets / teamTgt) * 1000) / 10 : null; // percent, one decimal
  return line;
}
