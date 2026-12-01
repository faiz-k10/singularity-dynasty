import { GROUP_NAMES } from "../dynastyBoard.js";
import { LEVEL_FAMILY, SEASON_LABELS } from "../seasonLabels.js";
import { BADGE_FILTERS } from "../../app/tools/badgeFilters.js";

// Distilled, cacheable facts about a user's cross-league portfolio --
// NOT a replacement for lib/portfolio.js's buildPortfolio()/
// aggregateGames(), which stay exactly as they are: pure, synchronous,
// re-run on every filter click in MyAnalysisPanel. Persisting THAT
// (every filter change) would be the wrong shape for this layer -- what
// belongs here is a handful of stable summary facts, computed once when
// the My Team page loads with 2+ saved teams, cheap to read elsewhere
// later (a badge, a share card, a future achievement threshold) without
// re-deriving them from scratch.
//
// input: the `rows` array buildPortfolio() already produces -- My Team's
// page.js has this on hand for the My Guys panel, so this needs no new
// data fetch of its own.
//
// `profile` is a 5-way risk-profile split built from real sim floor/
// ceiling data (ceiling-to-floor ratio), weighted by roster slots --
// re-derived fresh on every save, so it moves the moment a trade changes
// the underlying roster. Bucket cutoffs are a reasonable escalating
// scale, not a backtested threshold (same "product judgment, not
// validated" honesty the model's own README uses for similar calls).
//
// `tabs`: Age, Position, Dynasty, Season, Weekly -- see buildTabs. Age comes from Sleeper's player dictionary
// (attached to rows by the caller), not from model/player_meta.R.

const PROFILE_BUCKETS = [
  { key: "bedrock", label: "Bedrock", test: (ratio) => ratio < 1.2 },
  { key: "floorSafe", label: "Floor-Safe", test: (ratio) => ratio >= 1.2 && ratio < 1.5 },
  { key: "balanced", label: "Balanced", test: (ratio) => ratio >= 1.5 && ratio < 2.0 },
  { key: "ceilingChaser", label: "Ceiling Chaser", test: (ratio) => ratio >= 2.0 && ratio < 2.8 },
  { key: "boomBust", label: "Boom/Bust", test: (ratio) => ratio >= 2.8 },
];

// Largest-remainder rounding (Hamilton's method): floor every bucket's
// exact share, then hand out the few leftover points (100 minus the sum of
// the floors, always a small non-negative number) to whichever buckets had
// the biggest fractional part rounded away. Guarantees every bucket is >= 0
// and they sum to exactly 100 -- the earlier "last bucket absorbs the
// remainder" approach could go NEGATIVE whenever the independently-rounded
// shares already summed past 100 (caught live: Bedrock 0 / Floor-Safe 28 /
// Balanced 56 / Ceiling Chaser 17 summed to 101, so Boom/Bust rendered -1%).
function toPercents(counts) {
  const total = counts.reduce((s, v) => s + v, 0);
  if (total <= 0) return counts.map(() => 0);
  const exact = counts.map((c) => (c / total) * 100);
  const floors = exact.map(Math.floor);
  const remainder = 100 - floors.reduce((s, v) => s + v, 0);
  const order = floors
    .map((_, i) => i)
    .sort((a, c) => (exact[c] - floors[c]) - (exact[a] - floors[a]));
  const pcts = [...floors];
  for (let i = 0; i < remainder; i++) pcts[order[i]] += 1;
  return pcts;
}

// Portfolio Pulse tabs (founder, Dec 1 2026: Age, Position, then one tab per board -- Dynasty, Season, Weekly). Every tab counts each
// DISTINCT player once (who is in your portfolio, not how heavily you own them) and reports how many it could classify (`rated` of
// `total`); a player a board doesn't list is left out rather than guessed. The three board tabs only classify players THIS ACCOUNT can see
// on that board: the rest are one LOCKED bucket, so the bar never says more than the tool would (the caller marks each row, see
// app/my-team/page.js):
//   age      -> row.age (Sleeper player dictionary)
//   position -> row.position
//   dynasty  -> row.dynasty: his group on the Dynasty Board (Superflex / Contender), or "locked"
//   season   -> row.season: his Season Simulations level label (League Winner ... Tank Commander), or "locked"
//   weekly   -> row.weekly: the Weekly Projection Rankings badges he carries (BADGE_FILTERS ids, Established / Building left out),
//               or "locked"; one player can add to several badges, so this tab is shown as counts

const AGE_BANDS = [
  { key: "rising", label: "Rising (\u226423)", test: (a) => a <= 23 },
  { key: "prime", label: "Prime (24\u201327)", test: (a) => a >= 24 && a <= 27 },
  { key: "veteran", label: "Veteran (28\u201330)", test: (a) => a >= 28 && a <= 30 },
  { key: "aging", label: "Aging (31+)", test: (a) => a >= 31 },
];
const POSITIONS = ["QB", "RB", "WR", "TE"];
const LOCKED = { key: "locked", label: "LOCKED" };
const DYNASTY_GROUPS = [...GROUP_NAMES.above, GROUP_NAMES.replacement, ...GROUP_NAMES.below].map((name) => ({ key: `dyn:${name}`, label: name }));
const SEASON_LEVELS = LEVEL_FAMILY.map((k) => ({ key: `season:${k}`, label: SEASON_LABELS[k].name }));
export const WEEKLY_BADGES = BADGE_FILTERS.filter((b) => b.id !== "established" && b.id !== "building");
const WEEKLY = WEEKLY_BADGES.map((b) => ({ key: `badge:${b.id}`, label: b.label }));

// A tab whose buckets are the ones that occur (in their display order), with LOCKED last.
// Age / Position keep every bucket (a 0% band still reads); the board tabs list only what occurs.
function tab(key, label, title, buckets, counts, total, extra = {}, keepAll = false) {
  const all = buckets.map((b, i) => ({ ...b, slots: counts[i] }));
  const shown = keepAll && all.some((b) => b.slots > 0) ? all : all.filter((b) => b.slots > 0);
  const pcts = toPercents(shown.map((b) => b.slots));
  const rated = shown.filter((b) => b.key !== "locked").reduce((s, b) => s + b.slots, 0);
  const locked = shown.find((b) => b.key === "locked")?.slots || 0;
  return {
    key, label, title, total, rated, locked, ...extra,
    buckets: shown.length ? shown.map((b, i) => ({ key: b.key, label: b.label, pct: pcts[i], slots: b.slots })) : null,
  };
}

function buildTabs(list) {
  const total = list.length;
  const age = AGE_BANDS.map(() => 0);
  const pos = POSITIONS.map(() => 0);
  const dyn = [...DYNASTY_GROUPS, LOCKED].map(() => 0);
  const season = [...SEASON_LEVELS, LOCKED].map(() => 0);
  const weekly = [...WEEKLY, LOCKED].map(() => 0);
  let weeklyPlayers = 0;

  for (const r of list) {
    if (typeof r.age === "number" && r.age > 0) {
      // the bands are in whole years: ages arrive with a decimal (23.5), which fell between two bands and went uncounted (Dec 1 2026)
      const i = AGE_BANDS.findIndex((b) => b.test(Math.floor(r.age)));
      if (i >= 0) age[i] += 1;
    }
    const pi = POSITIONS.indexOf(r.position);
    if (pi >= 0) pos[pi] += 1;

    if (r.dynasty === "locked") dyn[DYNASTY_GROUPS.length] += 1;
    else if (r.dynasty) {
      const i = DYNASTY_GROUPS.findIndex((g) => g.label === r.dynasty);
      if (i >= 0) dyn[i] += 1;
    }
    if (r.season === "locked") season[SEASON_LEVELS.length] += 1;
    else if (r.season) {
      const i = LEVEL_FAMILY.indexOf(r.season);
      if (i >= 0) season[i] += 1;
    }
    if (r.weekly === "locked") weekly[WEEKLY.length] += 1;
    else if (Array.isArray(r.weekly)) {
      if (r.weekly.length) weeklyPlayers += 1;
      for (const id of r.weekly) {
        const i = WEEKLY_BADGES.findIndex((b) => b.id === id);
        if (i >= 0) weekly[i] += 1;
      }
    }
  }
  return [
    tab("age", "Age", "Age profile", AGE_BANDS, age, total, {}, true),
    tab("position", "Position", "Position mix", POSITIONS.map((p) => ({ key: p.toLowerCase(), label: p })), pos, total, {}, true),
    tab("dynasty", "Dynasty", "Dynasty Board group (Superflex, Contender)", [...DYNASTY_GROUPS, LOCKED], dyn, total),
    tab("season", "Season", "Season Simulations outlook", [...SEASON_LEVELS, LOCKED], season, total),
    tab("weekly", "Weekly", "Weekly Projection Rankings badges", [...WEEKLY, LOCKED], weekly, total, { unit: "badges", players: weeklyPlayers }),
  ];
}

const TOP_EXPOSURE_COUNT = 5;

export async function computePortfolioSummary(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const totalSlots = list.reduce((s, r) => s + (r.teams || 0), 0);

  const topExposure = [...list]
    .sort((a, b) => (b.teams || 0) - (a.teams || 0))
    .slice(0, TOP_EXPOSURE_COUNT)
    .map((r) => ({ name: r.name, teams: r.teams, exposurePct: r.exposurePct }));

  const bucketSlots = Object.fromEntries(PROFILE_BUCKETS.map((b) => [b.key, 0]));
  let ratedSlots = 0;
  for (const r of list) {
    if (r.simFloor == null || r.simCeiling == null || r.simFloor <= 0) continue;
    ratedSlots += r.teams || 0;
    const ratio = r.simCeiling / r.simFloor;
    const bucket = PROFILE_BUCKETS.find((b) => b.test(ratio));
    bucketSlots[bucket.key] += r.teams || 0;
  }

  const profile = ratedSlots > 0
    ? PROFILE_BUCKETS.map((b, i) => ({
        key: b.key,
        label: b.label,
        pct: toPercents(PROFILE_BUCKETS.map((x) => bucketSlots[x.key]))[i],
      }))
    : null;

  const tabs = buildTabs(list);

  return {
    totalPlayers: list.length,
    totalSlots,
    topExposure,
    profile,
    tabs,
  };
}
