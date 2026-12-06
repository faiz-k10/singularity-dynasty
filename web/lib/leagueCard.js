import { ELIGIBLE } from "./lineupSlots.js";
import { ordinal } from "./format.js";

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
const pct = (v) => (v >= 0.995 ? ">99%" : v <= 0.005 ? "<1%" : `${Math.round(v * 100)}%`);
const lastName = (n) => n.split(" ").slice(1).join(" ") || n;

// teams: [{ id, name, players: [{ name, pos, age, sim, future, dyn, dynRank, move }], playoffOdds }]
//   sim = season-sim median (or null), future = Rebuilder dynasty score, dyn = Contender dynasty score (or null),
//   move = his nine-game dynasty move, dynRank = his overall rank on the Dynasty Board (Contender)
// Returns { teams (sorted by power, with x, y, quadrant, rank, verdict) }.
export const STAR_RANK = 50; // "stars" = players in the Dynasty Board's top 50
export function buildLeagueCard(teams, rosterPositions) {
  const slots = lineupSlots(rosterPositions);
  const sf = isSuperflex(rosterPositions);
  const qbSlots = slots.filter((s) => s === "QB" || s === "SUPER_FLEX");
  const rows = teams.map((t) => {
    const now = bestLineup(t.players, slots, (p) => p.sim);
    const fut = bestLineup(t.players, slots, (p) => p.future);
    const ages = now.players.map((p) => p.age).filter(Number.isFinite);
    const moves = fut.players.map((p) => p.move).filter(Number.isFinite);
    const star = now.players.reduce((a, p) => (!a || p.sim > a.sim ? p : a), null);
    const asset = t.players.filter((p) => Number.isFinite(p.dyn)).reduce((a, p) => (!a || p.dyn > a.dyn ? p : a), null);
    return {
      id: t.id, name: t.name, playoffOdds: t.playoffOdds ?? null,
      nowPts: now.total, futurePts: fut.total,
      age: mean(ages), move: moves.reduce((s, v) => s + v, 0),
      star: star && now.total > 0 ? { name: star.name, share: star.sim / now.total } : null,
      asset,
      qbRoom: sf ? bestLineup(t.players.filter((p) => p.pos === "QB"), qbSlots.map(() => "QB"), (p) => p.sim).total : null,
      dead: t.players.filter((p) => p.sim == null && p.future == null).length,
      stars: t.players.filter((p) => p.dynRank != null && p.dynRank <= STAR_RANK).length,
      rooms: Object.fromEntries(["QB", "RB", "WR", "TE"].map((pos) => {
        const k = slots.filter((s) => s === pos).length;
        return [pos, k ? bestLineup(t.players.filter((p) => p.pos === pos), Array(k).fill(pos), (p) => p.sim).total : null];
      })),
    };
  });
  const xs = rankShare(rows.map((r) => r.nowPts)), ys = rankShare(rows.map((r) => r.futurePts));
  const maxNow = Math.max(...rows.map((r) => r.nowPts), 1), maxFut = Math.max(...rows.map((r) => r.futurePts), 1);
  const placed = rows.map((r, i) => {
    const x = xs[i], y = ys[i];
    // power = both numbers as a share of the league's best, averaged
    return { ...r, x, y, quadrant: quadrantOf(x, y), power: (r.nowPts / maxNow + r.futurePts / maxFut) / 2 };
  }).sort((a, b) => b.power - a.power || b.nowPts - a.nowPts);
  placed.forEach((r, i) => { r.rank = i + 1; });
  const rankBy = (key) => {
    const order = [...placed].sort((a, b) => b[key] - a[key]);
    return (t) => order.indexOf(t) + 1;
  };
  const nowRank = rankBy("nowPts"), futRank = rankBy("futurePts");
  placed.forEach((t) => { t.nowRank = nowRank(t); t.futRank = futRank(t); });
  assignVerdicts(placed, sf);
  return { teams: placed };
}

// THE VERDICTS (founder, Dec 6 2026: "guaranteed to lead to trash talk"): every team gets exactly ONE call-out, each a true statement about its
// own roster or odds, with the receipt that proves it (`text`, and `short` for the narrow wide card). Every rule below lists the teams it fits
// with how extreme the fit is (`sev`, about 0-2); the most extreme fits are handed out first, a verdict is used once, and a team nobody can
// say anything sharp about is "Painfully Mid" (also true: middle on both numbers). The last team is always The Void; the first, if it leads
// both numbers or nothing sharper fits, the Team To Beat.
export const VERDICTS = {
  teamToBeat: "Team To Beat", void: "The Void", robbed: "Robbed", fraud: "Fraud Watch", carried: "One-Man Show", retirement: "Retirement Home",
  daycare: "Daycare", stacked: "Stacked", noStars: "No Stars", cooked: "Future: Cooked", noRB: "No Running Backs", noWR: "Ghost Town At WR", noTE: "TE? What TE?", bleeding: "Bleeding Value", heater: "Heating Up", noQb: "No QB", deadWeight: "Dead Weight", lastRide: "Last Ride",
  fiveYear: "Five-Year Plan", bubble: "Bubble Watch", peaking: "Peaking Now", notYet: "Not Yet", wasted: "Wasted Asset", mid: "Painfully Mid",
};
// how each verdict reads: "good" (blue), "bad" (red), "plain"
export const VERDICT_TONE = { teamToBeat: "good", heater: "good", stacked: "good", daycare: "plain", fiveYear: "plain", lastRide: "plain", mid: "plain", bubble: "plain", peaking: "plain", notYet: "plain" };

export function assignVerdicts(teams, sf = false) {
  const n = teams.length;
  const half = n / 2, third = Math.max(1, Math.round(n / 3));
  const cands = [];
  const add = (t, key, sev, text, short) => cands.push({ t, key, sev, text, short });
  const first = teams[0], last = teams[n - 1];
  for (const t of teams) {
    const o = t.playoffOdds;
    // judged on THIS SEASON's lineup only, and only at the ends of the league (founder, Dec 6 2026: a 7th-of-12 "roster" with mixed-in future
    // value was called a fraud): Robbed = a top-third lineup this season under 25% to make the playoffs, Fraud Watch = a bottom-third one over 75%
    if (o != null && t.nowRank <= third && o < 0.25) add(t, "robbed", 1 + (third - t.nowRank + 1) / n + (0.25 - o), `${ordinal(t.nowRank)}-best lineup this season. ${pct(o)} to make the playoffs.`, `${ordinal(t.nowRank)}-best lineup, ${pct(o)} playoff odds`);
    if (o != null && t.nowRank > n - third && o > 0.75) add(t, "fraud", 1 + (t.nowRank - (n - third)) / n + (o - 0.75), `${ordinal(t.nowRank)}-best lineup this season. ${pct(o)} to make the playoffs anyway.`, `${ordinal(t.nowRank)}-best lineup, ${pct(o)} playoff odds`);
    if (t.star && t.star.share >= 0.13) add(t, "carried", Math.min(1.2, (t.star.share - 0.1) * 8), `${t.star.name} is ${Math.round(t.star.share * 100)}% of the whole lineup's projected season.`, `${lastName(t.star.name)} scores ${Math.round(t.star.share * 100)}% of the lineup`);
    if (t.nowRank <= third && t.futRank > n - third) add(t, "lastRide", 0.9 + (t.futRank - t.nowRank) / n, `${ordinal(t.nowRank)} this season. ${ordinal(t.futRank)} in the future. Enjoy it while it lasts.`, `${ordinal(t.nowRank)} now, ${ordinal(t.futRank)} in future`);
    if (t.futRank <= third && t.nowRank > n - third) add(t, "fiveYear", 0.9 + (t.nowRank - t.futRank) / n, `${ordinal(t.futRank)} in the future. ${ordinal(t.nowRank)} this season. "Next year" again.`, `${ordinal(t.nowRank)} now, ${ordinal(t.futRank)} in future`);
    // lighter call-outs, so a middle team still gets something to answer for
    if (o != null && o >= 0.35 && o <= 0.65) add(t, "bubble", 0.6 + (0.15 - Math.abs(o - 0.5)), `${pct(o)} to make the playoffs. Every Sunday is a sweat.`, `${pct(o)} playoff odds. Sweating.`);
    if (t.futRank - t.nowRank >= 4) add(t, "peaking", 0.5 + (t.futRank - t.nowRank) / n, `${ordinal(t.nowRank)} this season, ${ordinal(t.futRank)} in the future. This is the window.`, `${ordinal(t.nowRank)} now, ${ordinal(t.futRank)} in future`);
    if (t.nowRank - t.futRank >= 4) add(t, "notYet", 0.5 + (t.nowRank - t.futRank) / n, `${ordinal(t.futRank)} in the future, ${ordinal(t.nowRank)} this season. Wait till next year.`, `${ordinal(t.nowRank)} now, ${ordinal(t.futRank)} in future`);
    if (t.dead >= 4) add(t, "deadWeight", 0.5 + t.dead / 10, `${t.dead} roster spots with no projected value at all.`, `${t.dead} roster spots with zero value`);
  }
  const ext = (key, dir, test) => {
    const list = teams.filter((t) => Number.isFinite(t[key]));
    if (list.length < 3) return null;
    const sorted = [...list].sort((a, b) => dir * (b[key] - a[key]));
    if (sorted[0][key] === sorted[1][key] || !test(sorted[0])) return null;
    const spread = Math.abs(sorted[0][key] - sorted[sorted.length - 1][key]) || 1;
    return { t: sorted[0], gap: Math.abs(sorted[0][key] - sorted[1][key]) / spread };
  };
  let e;
  if ((e = ext("age", 1, (t) => t.age >= 27))) add(e.t, "retirement", 1 + e.gap, `Oldest starting lineup in the league: ${e.t.age.toFixed(1)} years on average.`, `Oldest lineup: ${e.t.age.toFixed(1)} years avg`);
  if ((e = ext("age", -1, (t) => t.age < 26))) add(e.t, "daycare", 0.7 + e.gap, `Youngest starting lineup in the league: ${e.t.age.toFixed(1)} years on average.`, `Youngest lineup: ${e.t.age.toFixed(1)} years avg`);
  if ((e = ext("move", -1, (t) => t.move <= -3))) add(e.t, "bleeding", 1 + e.gap + Math.min(1, -e.t.move / 20), `Lost ${(-e.t.move).toFixed(1)} dynasty points over the last nine games. Worst slide in the league.`, `−${(-e.t.move).toFixed(1)} dynasty pts in 9 games`);
  if ((e = ext("move", 1, (t) => t.move >= 3))) add(e.t, "heater", 0.8 + e.gap, `Gained ${e.t.move.toFixed(1)} dynasty points over the last nine games. Hottest in the league.`, `+${e.t.move.toFixed(1)} dynasty pts in 9 games`);
  if ((e = ext("qbRoom", -1, () => true))) add(e.t, "noQb", 1.1 + e.gap, `Worst quarterback room in a superflex league.`, `Worst QB room, in superflex`);
  const ROOM = { RB: ["noRB", "running back room"], WR: ["noWR", "wide receiver room"], TE: ["noTE", "tight end room"] };
  for (const [pos, [key, words]] of Object.entries(ROOM)) {
    const list = teams.filter((t) => Number.isFinite(t.rooms?.[pos]));
    if (list.length < 3) continue;
    const order = [...list].sort((a, b) => a.rooms[pos] - b.rooms[pos]);
    if (order[0].rooms[pos] === order[1].rooms[pos]) continue;
    const spread = order[order.length - 1].rooms[pos] - order[0].rooms[pos] || 1;
    add(order[0], key, 0.75 + (order[1].rooms[pos] - order[0].rooms[pos]) / spread, `Worst ${words} in the league.`, `Worst ${words} in the league`);
  }
  if (!sf) {
    const list = teams.filter((t) => Number.isFinite(t.rooms?.QB));
    const order = [...list].sort((a, b) => a.rooms.QB - b.rooms.QB);
    if (order.length >= 3 && order[0].rooms.QB !== order[1].rooms.QB) add(order[0], "noQb", 0.75, "Worst quarterback room in the league.", "Worst QB room");
  }
  if ((e = ext("stars", 1, (t) => t.stars >= 3))) add(e.t, "stacked", 0.85 + e.gap, `${e.t.stars} of the Dynasty Board's top ${STAR_RANK} on one roster.`, `${e.t.stars} top-${STAR_RANK} dynasty players`);
  if ((e = ext("stars", -1, (t) => t.stars <= 1))) add(e.t, "noStars", 0.9 + e.gap, e.t.stars ? `One player in the Dynasty Board's top ${STAR_RANK}. Just one.` : `Not one player in the Dynasty Board's top ${STAR_RANK}.`, e.t.stars ? `Just 1 top-${STAR_RANK} dynasty player` : `Zero top-${STAR_RANK} players`);
  const cookedT = teams.find((t) => t.futRank === n);
  if (cookedT && cookedT.nowRank <= n - 2) add(cookedT, "cooked", 0.95, `Last in the future. Whatever this season brings, nothing is coming after it.`, `Last in future value`);
  const topAsset = teams.map((t) => t.asset).filter(Boolean).reduce((a, p) => (!a || p.dyn > a.dyn ? p : a), null);
  const owner = topAsset && teams.find((t) => t.asset === topAsset);
  if (owner && owner.rank > half) add(owner, "wasted", 1 + (owner.rank - half) / n, `Owns ${topAsset.name}, the best dynasty asset in the league. Still ${ordinal(owner.rank)}.`, `Has ${lastName(topAsset.name)}. Still ${ordinal(owner.rank)}.`);

  const given = new Map(), used = new Set();
  const give = (t, key, text, short) => { given.set(t, { key, label: VERDICTS[key], tone: VERDICT_TONE[key] || "bad", text, short }); used.add(key); };
  if (n > 2) give(last, "void", `Last in league power. Closest to the void.`, `Last overall, now and future`);
  const crown = () => give(first, "teamToBeat", `${ordinal(first.nowRank)} this season, ${ordinal(first.futRank)} in the future. Everyone else is chasing.`, `${ordinal(first.nowRank)} now, ${ordinal(first.futRank)} in future`);
  if (first.nowRank === 1 && first.futRank === 1) crown(); // leads both: no roast sticks
  for (const c of cands.sort((a, b) => b.sev - a.sev)) {
    if (given.has(c.t) || used.has(c.key)) continue;
    give(c.t, c.key, c.text, c.short);
  }
  if (!given.has(first)) crown();
  for (const t of teams) {
    if (given.has(t)) continue;
    given.set(t, { key: "mid", label: VERDICTS.mid, tone: "plain", text: `${ordinal(t.nowRank)} this season, ${ordinal(t.futRank)} in the future. Nothing to see here.`, short: `${ordinal(t.nowRank)} now, ${ordinal(t.futRank)} in future` });
  }
  for (const t of teams) t.verdict = given.get(t);
}
