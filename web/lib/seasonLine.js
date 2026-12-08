// A player's season so far from player_game_log: the "current stats" strip over the Season Simulations Percentile panel.
// It is keyed like the simulation's stat_ranges (passing_yards, rushing_tds, targets, ...), so the strip shows exactly
// the stats the bars under it show. Split touchdowns and interceptions come from the pass_tds / rush_tds / rec_tds / ints
// columns (migration 0050); a game log without them gives null for those, shown as a dash. Target share = his targets
// over his team's targets in the games he played (every player's row counts toward his team's weekly total).

const BASE_COLUMNS = "targets, receptions, rec_yards, rush_att, rush_yards, pass_yards";
const SPLIT_COLUMNS = "pass_tds, rush_tds, rec_tds, ints";

// The game-log columns to read: the split ones only once the table has them (a select naming a missing column fails,
// and these reads feed the whole page).
export async function lineColumns(client) {
  const { error } = await client.from("player_game_log").select(SPLIT_COLUMNS).limit(1);
  return error ? BASE_COLUMNS : `${BASE_COLUMNS}, ${SPLIT_COLUMNS}`;
}

// stat_ranges key -> game-log column.
const FROM_LOG = {
  passing_yards: "pass_yards",
  passing_tds: "pass_tds",
  passing_interceptions: "ints",
  rushing_yards: "rush_yards",
  rushing_tds: "rush_tds",
  targets: "targets",
  receptions: "receptions",
  receiving_yards: "rec_yards",
  receiving_tds: "rec_tds",
};

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// Team targets per "TEAM|week".
export function teamTargetIndex(rows) {
  const out = {};
  for (const g of rows || []) {
    if (!g.team) continue;
    const k = `${g.team}|${g.week}`;
    out[k] = (out[k] || 0) + (isNum(g.targets) ? g.targets : 0);
  }
  return out;
}

// His totals through week `through` (all loaded weeks by default), plus `games`. A stat the log doesn't carry is null.
// null when he has no games by then.
export function seasonLine(games, teamTargets, through = Infinity) {
  const played = (games || []).filter((g) => g.week <= through);
  if (played.length === 0) return null;
  const line = { games: played.length };
  for (const [key, col] of Object.entries(FROM_LOG)) {
    const vals = played.map((g) => g[col]);
    line[key] = vals.some(isNum) ? vals.reduce((a, v) => a + (isNum(v) ? v : 0), 0) : null;
  }
  let teamTgt = 0;
  for (const g of played) teamTgt += teamTargets?.[`${g.team}|${g.week}`] || 0;
  line.target_share = teamTgt > 0 && isNum(line.targets) ? Math.round((line.targets / teamTgt) * 1000) / 10 : null; // percent
  return line;
}
