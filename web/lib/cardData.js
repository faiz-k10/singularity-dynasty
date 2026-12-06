import "server-only"; // holds a secret key: the build fails if a browser component ever imports this
import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { findBio, findNameKey, normalizePlayerName } from "@/lib/portfolio";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchSleeperLeague, fetchSleeperRosters, fetchSleeperLeagueUsers, getSleeperPlayers, getPlayerBiosByNamePos } from "@/lib/sleeper";
import { getCachedWeekData } from "@/app/tools/player-simulations/data";
import { buildLeagueCard, isSuperflex } from "@/lib/leagueCard";
import { indexLeans, flagFor } from "@/lib/defenseLeans";
import { isBye } from "@/lib/bye";
import { weekReceipts } from "@/lib/receipts";
import { smashSpots } from "@/lib/smashSpots";
import { readCardToken } from "@/lib/cardToken";
import { pickStart } from "@/lib/startSit";
import { rowsFromData, scoreRows, boardRows, buildBoard, FORMATS, MODES } from "@/lib/dynastyBoard";
import { getDynastyData, getDynastyRows } from "@/lib/dynastyData";
import { getAchievements } from "@/app/tools/achievements";
import { getCachedRedraftData, getCachedLeans, getCachedTdProfile, getCachedUsageProfile, enrichRankings } from "@/app/tools/redraft-rankings/data";

// Server-only: the numbers behind the share cards (app/c, app/receipts, app/smash). Every card reads the SAME published rows as the tool it comes
// from -- the latest week through the Weekly Projection Rankings loaders (so the badges match), earlier weeks straight from the tables.

// The key that signs card links (lib/cardToken.js). CARD_SECRET if set, else derived from the service-role key, which is already a server-only secret.
export function cardSecret() {
  const base = process.env.CARD_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base ? createHash("sha256").update(`sd-share-card:${base}`).digest() : null;
}

// ---- weeks -------------------------------------------------------------------------------------------------------------------------------

const weekRows = unstable_cache(
  async (season, week) =>
    fetchAllRows(createPublicClient(), "redraft_rankings", "rank, player_name, position, team, opponent, is_home, projection, floor, ceiling", (q) =>
      q.eq("season", season).eq("week", week).order("rank", { ascending: true }).order("player_name")
    ),
  ["card-week-rows-v2"],
  { revalidate: 3600, tags: ["model-data"] }
);

// The leans that were SHOWN with a week's rankings: the newest ones published through an earlier week (week 8's rankings carry the leans
// that run through week 7's games).
const leansShownWith = unstable_cache(
  async (season, week) => {
    const pub = createPublicClient();
    const { data: wk } = await pub.from("defense_leans").select("week").eq("season", season).lt("week", week).order("week", { ascending: false }).limit(1).maybeSingle();
    if (!wk) return [];
    const { data } = await pub.from("defense_leans").select("defense, position, call, score, effect, rank_now, rank_prior").eq("season", season).eq("week", wk.week);
    return data || [];
  },
  ["card-leans-shown-v1"],
  { revalidate: 3600, tags: ["model-data"] }
);

// The latest published week, enriched once per cached bundle exactly as Weekly Projection Rankings does it (full pool, so ranks and badges match).
const enrichedFor = new WeakMap();
async function latestEnriched() {
  const [cached, bioByNamePos, leanRows, tdProfile, usageProfile] = await Promise.all([getCachedRedraftData(), getPlayerBiosByNamePos(), getCachedLeans(), getCachedTdProfile(), getCachedUsageProfile()]);
  if (!cached.latest) return { latest: null, rows: [] };
  let rows = enrichedFor.get(cached);
  if (!rows) {
    rows = enrichRankings({ cached, hasFullAccess: true, tdProfile, usageProfile, leanRows, bioByNamePos });
    enrichedFor.set(cached, rows);
  }
  return { latest: cached.latest, rows, bioByNamePos };
}

export async function latestWeek() {
  return (await getCachedRedraftData()).latest;
}

const posLabels = (rows) => {
  const n = {};
  const out = new Map();
  for (const r of rows) {
    n[r.position] = (n[r.position] || 0) + 1;
    out.set(r.player_name, `${r.position}${n[r.position]}`);
  }
  return out;
};

function cardPlayer(r, extra = {}) {
  const bye = isBye(r.opponent);
  return {
    name: r.player_name,
    pos: r.position,
    team: r.team,
    opponent: bye ? null : r.opponent,
    isHome: r.is_home,
    bye,
    out: !bye && !(r.projection > 0),
    projection: r.projection,
    floor: r.floor,
    ceiling: r.ceiling,
    rank: r.rank,
    posLabel: r.positionLabel || null,
    ...extra,
  };
}

// One player's week for a card: { season, week, player } or null. `player` carries his badges when it is the latest week.
export async function weeklyCardPlayer(season, week, name, pos) {
  const latest = await latestEnriched();
  if (latest.latest?.season === season && latest.latest?.week === week) {
    const r = latest.rows.find((x) => x.player_name === name && x.position === pos);
    if (!r) return null;
    return {
      season,
      week,
      player: cardPlayer(r, {
        badges: getAchievements(r).map((b) => ({ variant: b.variant, label: b.label })),
        lean: r.defLean ? { call: r.defLean.call, effect: r.defLean.effect } : null,
        headshot: r.bio?.headshot || null,
        played: r.playedThisWeek,
      }),
    };
  }
  // An earlier week: the row as published (no badges -- they are worked out from the games before that week, which we don't rebuild).
  const [rows, leanRows, bios] = await Promise.all([weekRows(season, week), leansShownWith(season, week), getPlayerBiosByNamePos()]);
  const labels = posLabels(rows);
  const r = rows.find((x) => x.player_name === name && x.position === pos);
  if (!r) return null;
  const flag = flagFor(indexLeans(leanRows), r.opponent, r.position);
  return {
    season,
    week,
    player: cardPlayer(
      { ...r, positionLabel: labels.get(r.player_name) },
      { badges: [], lean: flag ? { call: flag.call, effect: flag.effect } : null, headshot: findBio(bios, name, pos)?.headshot || null, played: null }
    ),
  };
}

// Who a viewer may make a card for this week: everyone ranked for Explorer / Singularity, the top 50 otherwise (Weekly Projection Rankings' rule).
export async function canCardPlayer(name, pos, hasFullAccess) {
  const cached = await getCachedRedraftData();
  const rows = hasFullAccess ? cached.rows : cached.rows.slice(0, 50);
  return Boolean(cached.latest && rows.some((r) => r.player_name === name && r.position === pos));
}

// ---- dynasty --------------------------------------------------------------------------------------------------------------------------------

// One player's dynasty card in a format and mode: his score, range, ranks and tier exactly as the Rankings tab of the Dynasty Board draws them.
export async function dynastyCardPlayer(id, format, mode) {
  const dynastyData = await getDynastyData();
  const all = rowsFromData(dynastyData);
  const scored = scoreRows(all, format, mode);
  const i = scored.findIndex((r) => r.id === id);
  if (i < 0) return null;
  const p = scored[i];
  const L = boardRows(all, { format, mode, pos: "ALL" });
  const { tiers, groups } = buildBoard(L);
  const at = L.findIndex((r) => r.id === id);
  const tier = at < 0 ? null : tiers.find((t) => at >= t.a && at <= t.b);
  const m = MODES[mode];
  return {
    built: dynastyData.built,
    format: FORMATS[format].label,
    mode: m.label,
    weights: { prod: m.prod, age: m.age },
    player: {
      id: p.id, name: p.name, pos: p.pos, team: p.team, age: p.age, ppg: p.ppg, games: p.games,
      score: p.score, lo: p.lo, hi: p.hi, prod: p.prod, ageValue: p.ageValue,
      rank: i + 1,
      posRank: scored.filter((r) => r.pos === p.pos).findIndex((r) => r.id === id) + 1,
      tier: tier ? { n: tier.ti + 1, of: tiers.length, group: groups[tier.g].name } : null,
    },
  };
}

export async function canCardDynasty(id, hasFullAccess) {
  return (await getDynastyRows(hasFullAccess)).rows.some((r) => r.id === id);
}

// ---- receipts and smash spots ----------------------------------------------------------------------------------------------------------------

// The newest week that has both published rankings and finished games, as { season, week } (null before the first one).
export const latestReceiptsWeek = unstable_cache(
  async () => {
    const pub = createPublicClient();
    const latest = await latestWeek();
    if (!latest) return null;
    // the in-progress week is never "finished": only weeks before the latest published one
    const { data } = await pub.from("player_game_log").select("season, week").eq("season", latest.season).lt("week", latest.week).order("week", { ascending: false }).limit(1).maybeSingle();
    return data ? { season: data.season, week: data.week } : null;
  },
  ["card-receipts-latest-v1"],
  { revalidate: 3600, tags: ["model-data"] }
);

export const receiptsFor = unstable_cache(
  async (season, week) => {
    const latest = await latestWeek();
    if (!latest || season !== latest.season || week >= latest.week) return null; // only finished weeks
    const [rankRows, leanRows, games] = await Promise.all([
      weekRows(season, week),
      leansShownWith(season, week),
      fetchAllRows(createPublicClient(), "player_game_log", "player_name, position, fantasy_points_ppr", (q) => q.eq("season", season).eq("week", week).order("player_name").order("position")),
    ]);
    if (!rankRows.length || !games.length) return null;
    return { season, week, ...weekReceipts({ rankRows, games, leanRows }) };
  },
  ["card-receipts-v1"],
  { revalidate: 3600, tags: ["model-data"] }
);

export async function smashFor(season, week) {
  const latest = await latestWeek();
  if (!latest || season !== latest.season || week > latest.week) return null;
  const isLatest = week === latest.week;
  const [rankRows, leanRows] = isLatest ? [(await getCachedRedraftData()).rows, await getCachedLeans()] : await Promise.all([weekRows(season, week), leansShownWith(season, week)]);
  if (!rankRows.length) return null;
  return { season, week, ...smashSpots({ rankRows, leanRows }) };
}

// "2026-w8" <-> { season, week }
export const weekSlug = ({ season, week }) => `${season}-w${week}`;
export function parseWeekSlug(slug) {
  const m = /^(\d{4})-w(\d{1,2})$/.exec(String(slug || ""));
  return m ? { season: Number(m[1]), week: Number(m[2]) } : null;
}

// ---- a card link -> what it shows -----------------------------------------------------------------------------------------------------------

const one = (v) => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(1) : "—");
const range = (p) => (p.bye ? "on a bye" : p.out ? "listed out" : `${one(p.projection)} median, ${one(p.floor)} to ${one(p.ceiling)} range`);
const spot = (lean) => (lean ? ` · ${lean.call === "SMASH" ? "Smash" : "Tough"} Spot ${lean.effect > 0 ? "+" : "−"}${Math.abs(lean.effect).toFixed(1)}` : "");

// The card a signed token stands for, with its words: { card, data, title, description, caption, tool: { href, label } } or null.
export async function cardFromToken(token) {
  const card = readCardToken(token, cardSecret());
  if (!card) return null;
  if (card.k === "p") {
    const data = await weeklyCardPlayer(card.s, card.w, card.n, card.pos);
    if (!data) return null;
    const p = data.player;
    return {
      card,
      data,
      title: `${p.name}, week ${card.w}: ${range(p)}`,
      description: `${[p.posLabel, p.rank != null && `#${p.rank} overall`, p.opponent && `${p.isHome ? "vs" : "@"} ${p.opponent}`].filter(Boolean).join(" · ")}${spot(p.lean)}. From Dynasty Singularity's Weekly Projection Rankings.`,
      caption: `${p.name}, week ${card.w}: ${range(p)}.`,
      tool: { href: "/tools/redraft-rankings", label: "See every player's range" },
    };
  }
  if (card.k === "d") {
    const data = await dynastyCardPlayer(card.id, card.f, card.m);
    if (!data) return null;
    const p = data.player;
    return {
      card,
      data,
      title: `${p.name} in dynasty: ${p.score.toFixed(1)}, #${p.rank} overall (${data.format}, ${data.mode})`,
      description: `${p.pos}${p.posRank}${p.tier ? ` · Tier ${p.tier.n} of ${p.tier.of}` : ""} · ${p.age.toFixed(1)} years old · ${one(p.ppg)} PPR points a game. From Dynasty Singularity's Dynasty Board.`,
      caption: `${p.name} in dynasty: ${p.score.toFixed(1)}, ${p.pos}${p.posRank} and #${p.rank} overall (${data.format}, ${data.mode}).`,
      tool: { href: "/tools/draft-board", label: "See the whole dynasty board" },
    };
  }
  if (card.k === "l") {
    const data = await leagueCardData(card.id);
    if (!data) return null;
    const L = data.league, top = data.teams[0], last = data.teams[data.teams.length - 1];
    return {
      card,
      data,
      title: `${L.name}: the Event Horizon`,
      description: `Every team in ${L.name} on two numbers: this season's best lineup and its dynasty future. ${top.name} leads; ${last.name} is closest to the void. From Dynasty Singularity.`,
      caption: `Every team in ${L.name}, mapped. ${top.name} sits on top. ${last.name} is closest to the void. Where did yours land?`,
      tool: { href: "/tools/draft-board", label: "See the Dynasty Board" },
    };
  }
  const [a, b] = await Promise.all([weeklyCardPlayer(card.s, card.w, card.a[0], card.a[1]), weeklyCardPlayer(card.s, card.w, card.b[0], card.b[1])]);
  if (!a || !b) return null;
  const usable = (p) => !p.bye && !p.out;
  const choice = usable(a.player) && usable(b.player)
    ? pickStart({ projection: a.player.projection }, { projection: b.player.projection })
    : { pick: usable(a.player) ? "a" : usable(b.player) ? "b" : null, gain: Math.abs((a.player.projection || 0) - (b.player.projection || 0)) };
  const neither = !usable(a.player) && !usable(b.player); // both on a bye or listed out: no pick, and not a "coin flip" either
  const data = { season: card.s, week: card.w, a: a.player, b: b.player, ...choice, neither };
  const winner = choice.pick === "a" ? a.player : choice.pick === "b" ? b.player : null;
  const loser = choice.pick === "a" ? b.player : a.player;
  const projWord = (p) => (p.bye ? "bye" : p.out ? "out" : one(p.projection));
  return {
    card,
    data,
    title: winner ? `Start ${winner.name} over ${loser.name} (week ${card.w})` : neither ? `${a.player.name} or ${b.player.name}? Neither plays in week ${card.w}` : `${a.player.name} or ${b.player.name}? A coin flip in week ${card.w}`,
    description: `${a.player.name} ${projWord(a.player)} vs ${b.player.name} ${projWord(b.player)}, by median projection. From Dynasty Singularity.`,
    caption: `Start / sit, week ${card.w}: ${a.player.name} (${projWord(a.player)}) or ${b.player.name} (${projWord(b.player)})? ${winner ? `The pick: ${winner.name}.` : neither ? "Neither plays this week." : "Too close to call."}`,
    tool: { href: `/tools/compare-players?p1=${encodeURIComponent(a.player.name)}&p2=${encodeURIComponent(b.player.name)}`, label: "Compare them side by side" },
  };
}

// ---- the league card ------------------------------------------------------------------------------------------------------------------------

// One Sleeper league as the Event Horizon card (lib/leagueCard.js): every team's best lineup by the season simulations (NOW) and by the Dynasty
// Board's Rebuilder scores (FUTURE), in the league's own format. Rosters are read live from Sleeper (cached), playoff odds from the newest saved
// snapshot of the league. Null when Sleeper doesn't know the league.
const byPosName = (rows, nameOf, posOf) => {
  const out = {};
  for (const r of rows) (out[posOf(r)] ??= {})[normalizePlayerName(nameOf(r))] ??= r;
  return out;
};
export async function leagueCardData(leagueId) {
  const [league, rosters, users] = await Promise.all([fetchSleeperLeague(leagueId), fetchSleeperRosters(leagueId), fetchSleeperLeagueUsers(leagueId)]);
  if (!league?.league_id || !rosters.length) return null;
  const [dict, dyn, sims, saved] = await Promise.all([
    getSleeperPlayers(),
    getDynastyData(),
    getCachedWeekData(),
    createAdminClient().from("saved_teams").select("settings->season").eq("platform_league_id", String(leagueId)).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const sf = isSuperflex(league.roster_positions);
  const fmt = sf ? "sf" : "1qb";
  const all = rowsFromData(dyn);
  const contender = scoreRows(all, fmt, "contender");
  const dynRank = new Map(contender.map((r, i) => [r.id, i + 1]));
  const fut = byPosName(scoreRows(all, fmt, "rebuilder"), (r) => r.name, (r) => r.pos);
  const now = byPosName(contender, (r) => r.name, (r) => r.pos);
  const sim = byPosName(sims.rows || [], (r) => r.player_name, (r) => r.position);
  const at = (map, name, pos) => {
    const m = map[pos];
    const k = m && findNameKey(m, name);
    return k == null ? null : m[k];
  };
  const odds = new Map((saved.data?.season?.standings || []).map((s) => [String(s.id), s.playoffOdds]));
  const userOf = new Map(users.map((u) => [u.user_id, u]));
  const teams = rosters.map((r) => {
    const u = userOf.get(r.owner_id);
    const name = (u?.metadata?.team_name || u?.display_name || `Team ${r.roster_id}`).trim();
    const players = (r.players || []).map((id) => {
      const p = dict[id];
      if (!p || !["QB", "RB", "WR", "TE"].includes(p.position)) return null;
      const full = `${p.first_name || ""} ${p.last_name || ""}`.trim();
      const d = at(now, full, p.position), f = at(fut, full, p.position), s = at(sim, full, p.position);
      return { name: full, pos: p.position, age: d?.age ?? p.age ?? null, sim: s?.median ?? null, future: f?.score ?? null, dyn: d?.score ?? null, dynRank: d ? dynRank.get(d.id) : null, move: d?.move ?? null };
    }).filter(Boolean);
    const o = odds.get(String(r.roster_id));
    return { id: r.roster_id, name, players, playoffOdds: typeof o === "number" ? o : null };
  });
  const card = buildLeagueCard(teams, league.roster_positions);
  return {
    league: { id: String(league.league_id), name: league.name || "Your league", season: league.season, format: sf ? "Superflex" : "1QB", teams: teams.length },
    simWeek: sims.latest || null,
    dynastyBuilt: dyn.built,
    ...card,
  };
}
