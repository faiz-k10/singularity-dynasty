import "server-only";
import { getDynastyRows, FREE_ROWS } from "./dynastyData";
import { viewBoard } from "./dynastyBoard";
import { getCachedWeekData, TEASER_LIMIT, PAID_TIERS as SIMS_TIERS } from "@/app/tools/player-simulations/data";
import { getWeekRankRows } from "./weekProjections";
import { fetchSleeperState } from "./sleeper";
import { nflSeason } from "./season";
import { createPublicClient } from "./supabase/public";
import { normalizePlayerName, findNameKey } from "./portfolio";
import { LEVEL_FAMILY } from "./seasonLabels";

// What My Team's Portfolio Pulse may say about each roster player on the three boards (founder, Dec 1 2026): his Dynasty Board group,
// his Season Simulations level label and whether his Weekly Projection Rankings badges are visible -- each ONLY when this account can see
// him on that board, else "locked". The cuts are the tool pages' own: Dynasty Board top FREE_ROWS (Superflex / Contender) and Weekly
// top 50 for Stargazer, Season Simulations top TEASER_LIMIT for everyone below Singularity. Each board loads on its own; one that fails
// just leaves its tab empty.
const WEEKLY_FREE = 50;
const WEEKLY_FULL = ["explorer", "singularity"];
const DYNASTY_FULL = ["explorer", "singularity"];

async function dynastyByName(tier) {
  const { rows } = await getDynastyRows(true);
  const { L, groups } = viewBoard(rows, { format: "sf", mode: "contender", pos: "ALL" });
  const out = {};
  for (const g of groups) {
    for (let i = g.a; i <= g.b; i++) {
      const k = normalizePlayerName(L[i].name);
      out[k] ??= DYNASTY_FULL.includes(tier) || i < FREE_ROWS ? g.name : "locked";
    }
  }
  return out;
}

async function seasonByName(tier) {
  const cached = await getCachedWeekData();
  const labels = cached.seasonLabelsByName || {};
  const out = {};
  (cached.rows || []).forEach((row, i) => {
    const k = normalizePlayerName(row.player_name);
    if (out[k] !== undefined) return;
    if (!SIMS_TIERS.includes(tier) && i >= TEASER_LIMIT) out[k] = "locked";
    else out[k] = (labels[row.player_name] || []).find((l) => LEVEL_FAMILY.includes(l)) || null;
  });
  return out;
}

async function weeklyByName(tier) {
  const { rows } = await getWeekRankRows(createPublicClient(), nflSeason(await fetchSleeperState()));
  const out = {};
  for (const r of rows) {
    const k = normalizePlayerName(r.player_name);
    out[k] ??= WEEKLY_FULL.includes(tier) || r.rank <= WEEKLY_FREE ? "open" : "locked";
  }
  return out;
}

const settle = (p) => p.catch((e) => {
  console.error("[pulse boards]", e?.message || e);
  return null;
});

// { dynasty(name), season(name), weekly(name, achievements) } -> the value each Pulse tab reads for that player (null = left out).
export async function loadPulseBoards(tier) {
  const [dyn, season, weekly] = await Promise.all([settle(dynastyByName(tier)), settle(seasonByName(tier)), settle(weeklyByName(tier))]);
  const look = (map, name) => {
    const k = map && findNameKey(map, name);
    return k == null ? null : map[k];
  };
  return {
    dynasty: (name) => look(dyn, name),
    season: (name) => look(season, name),
    // his badges as BADGE_FILTERS ids when visible; a player not on the weekly board has none to show
    weekly: (name, achievements, filters) => {
      const v = look(weekly, name);
      if (v === "locked") return "locked";
      if (v == null) return null;
      return filters.filter((f) => (achievements || []).some((a) => f.match(a))).map((f) => f.id);
    },
  };
}
