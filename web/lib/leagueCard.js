import { ELIGIBLE } from "./lineupSlots.js";

// The league share card ("The Event Horizon", Dec 6 2026): every team in one Sleeper league placed on two numbers, so each manager sees
// where they stand. Pure, tested in test/leagueCard.test.mjs; the data is gathered in lib/cardData.js (leagueCardData).
//   NOW    = the season-simulation medians (Player Season Simulations) of his best possible lineup -- the points that lineup projects to
//            score this season, banked games included
//   FUTURE = the Dynasty Board's Rebuilder scores of his best possible lineup (the board's best player = 10 a slot)
// Both lineups are filled from the league's own starting slots (K / DEF / IDP slots skipped), most restrictive slot first.
// Each team's spot on the map is its RANK in the league on each number (0 = last, 1 = first), so a league always spreads across the map.

export const QUADRANTS = {
  dynasty: "The Dynasty", // high now, high future
  lastRide: "Last Ride", // high now, low future: win now, the clock is running
  rising: "On the Rise", // low now, high future
  void: "The Void", // low both
};

const SLOT_ORDER = ["QB", "RB", "WR", "TE", "WRRB_FLEX", "REC_FLEX", "FLEX", "SUPER_FLEX"];

// The starting slots a lineup is built from, most restrictive first.
export function lineupSlots(rosterPositions) {
  return (rosterPositions || []).filter((s) => SLOT_ORDER.includes(s)).sort((a, b) => SLOT_ORDER.indexOf(a) - SLOT_ORDER.indexOf(b));
}

// Superflex when there is a SUPER_FLEX slot or two QB slots.
export const isSuperflex = (rosterPositions) => (rosterPositions || []).includes("SUPER_FLEX") || (rosterPositions || []).filter((s) => s === "QB").length > 1;

// The best lineup by `value(player)` (players with no value are skipped): each slot in order takes the best eligible player left.
export function bestLineup(players, slots, value) {
  const pool = players.map((p) => ({ p, v: value(p) })).filter((x) => Number.isFinite(x.v)).sort((a, b) => b.v - a.v);
  const used = new Set();
  const picked = [];
  for (const slot of slots) {
    const ok = ELIGIBLE[slot] || [];
    const hit = pool.find((x) => !used.has(x) && ok.includes(x.p.pos));
    if (!hit) continue;
    used.add(hit);
    picked.push(hit);
  }
  return { total: picked.reduce((s, x) => s + x.v, 0), players: picked.map((x) => x.p) };
}

// 0 for the lowest value in the list, 1 for the highest; ties share the average place.
export function rankShare(values) {
  const n = values.length;
  if (n < 2) return values.map(() => 0.5);
  return values.map((v) => {
    const below = values.filter((x) => x < v).length, same = values.filter((x) => x === v).length - 1;
    return (below + same / 2) / (n - 1);
  });
}

export const quadrantOf = (x, y) => (x >= 0.5 ? (y >= 0.5 ? "dynasty" : "lastRide") : y >= 0.5 ? "rising" : "void");

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

// teams: [{ id, name, players: [{ name, pos, age, sim, now, future, move, top }], playoffOdds }]
//   sim = season-sim median (or null), future = Rebuilder dynasty score (or null), now = Contender dynasty score (for "move" and "top"),
//   move = his nine-game dynasty move, top = true when he is in the Dynasty Board's top TOP_ASSETS
// Returns { teams (sorted by power, with x, y, quadrant, rank), awards }.
export const TOP_ASSETS = 24;
export function buildLeagueCard(teams, rosterPositions) {
  const slots = lineupSlots(rosterPositions);
  const rows = teams.map((t) => {
    const now = bestLineup(t.players, slots, (p) => p.sim);
    const fut = bestLineup(t.players, slots, (p) => p.future);
    const ages = now.players.map((p) => p.age).filter(Number.isFinite);
    const moves = fut.players.map((p) => p.move).filter(Number.isFinite);
    return {
      id: t.id, name: t.name, playoffOdds: t.playoffOdds ?? null,
      nowPts: now.total, futurePts: fut.total,
      age: mean(ages), move: moves.reduce((s, v) => s + v, 0),
      blueChips: t.players.filter((p) => p.top).length,
    };
  });
  const xs = rankShare(rows.map((r) => r.nowPts)), ys = rankShare(rows.map((r) => r.futurePts));
  const maxNow = Math.max(...rows.map((r) => r.nowPts), 1), maxFut = Math.max(...rows.map((r) => r.futurePts), 1);
  const placed = rows.map((r, i) => {
    const x = xs[i], y = ys[i];
    // power = both numbers as a share of the league's best, averaged
    return { ...r, x, y, quadrant: quadrantOf(x, y), nowShare: r.nowPts / maxNow, futureShare: r.futurePts / maxFut, power: (r.nowPts / maxNow + r.futurePts / maxFut) / 2 };
  }).sort((a, b) => b.power - a.power || b.nowPts - a.nowPts);
  placed.forEach((r, i) => { r.rank = i + 1; });
  return { teams: placed, awards: awardsFor(placed) };
}

const best = (list, key, dir = 1) => list.filter((t) => t[key] != null).reduce((a, t) => (!a || dir * (t[key] - a[key]) > 0 ? t : a), null);

// The four titles on the card; a title is left out when it can't be given honestly (a tie for the lead, no data).
export function awardsFor(teams) {
  const out = [];
  const unique = (t, key) => t && teams.filter((x) => x[key] === t[key]).length === 1;
  const pulled = teams[teams.length - 1];
  if (pulled && teams.length > 2) out.push({ key: "void", title: "Closest to the void", team: pulled.name, value: `#${pulled.rank} of ${teams.length} in league power` });
  const chips = best(teams, "blueChips");
  if (chips && chips.blueChips > 0 && unique(chips, "blueChips")) out.push({ key: "chips", title: "Most blue chips", team: chips.name, value: `${chips.blueChips} of the board's top ${TOP_ASSETS}` });
  const old = best(teams, "age");
  if (old && unique(old, "age")) out.push({ key: "old", title: "Oldest lineup", team: old.name, value: `${old.age.toFixed(1)} years on average` });
  const hot = best(teams, "move"), cold = best(teams, "move", -1);
  if (hot && hot.move > 0 && unique(hot, "move")) out.push({ key: "hot", title: "Hottest nine games", team: hot.name, value: `+${hot.move.toFixed(1)} dynasty points` });
  if (cold && cold.move < 0 && unique(cold, "move")) out.push({ key: "cold", title: "Coldest nine games", team: cold.name, value: `−${Math.abs(cold.move).toFixed(1)} dynasty points` });
  return out;
}
