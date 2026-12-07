"use server";

import { leagueName } from "@/lib/format";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { findRenewals } from "@/lib/leagueRenewal";
import { allowHit, clientIp } from "@/lib/rateLimit";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { resolveTier, savedTeamLimit } from "@/lib/tier";
import { guardTrial } from "@/lib/trial";
import { getAuthUser } from "@/lib/authUser";
import { computeAndSaveInsight } from "@/lib/insights";
import { getAchievements } from "../tools/achievements";
import {
  fetchAchievementInputs,
  fetchLatestRedraftFieldsByName,
  fetchWoprPercentileByName,
  buildAchievementRow,
} from "../tools/achievementsData";
import {
  fetchSleeperUser,
  fetchSleeperLeague,
  fetchSleeperLeagues,
  fetchSleeperRosters,
  fetchSleeperLeagueUsers,
  fetchSleeperMatchups,
  fetchSleeperState,
  getSleeperPlayers,
} from "@/lib/sleeper";
import { fetchGameStates } from "@/lib/gameStatus";
import { loadGameStats } from "@/lib/gameStats";
import { loadLivePlays } from "@/lib/playByPlay";
import { getWeekProjections, getWeekRankRows } from "@/lib/weekProjections";
import { findProjection, findNameKey, normalizePlayerName } from "@/lib/portfolio";
import { buildWaiverList, sleeperIndex } from "@/lib/waivers";
import { buildSide, matchupOutlook } from "@/lib/winChance";
import { buildBench } from "@/lib/h2hBench";
import { getLeagueSeason } from "@/lib/leagueSeason";
import { getAcquisitions } from "@/lib/leagueAcquisition";
import { scoringFrom } from "@/lib/playScoring";
import { fetchInjuryFeed } from "@/lib/injuryFeed";
import { nflSeason } from "@/lib/season";
import { after } from "next/server";
import { cleanQuizAnswers } from "@/lib/emailRules";
import { GM_ARCHETYPE_QUESTIONS } from "@/lib/insights/gmArchetype";
import { setSubscriberQuiz } from "@/lib/emailList";
import { setManagerType } from "@/lib/beehiiv";

// Sleeper's own player dictionary drops name suffixes ("Luther Burden"
// instead of "Luther Burden III"), but our hand-published
// redraft_rankings keeps them ("Brian Thomas Jr.") -- normalizing both
// sides the same way (lowercase, no periods, no trailing suffix) is what
// actually matches them up. Checked by hand against the live dataset:
// no two different players collide once normalized this way.
const normalizeName = normalizePlayerName; // the one shared copy (lib/portfolio.js)

// Same normalized-name matching problem as myProjByName below, just for
// achievementsData.js's maps (all raw-keyed by player_game_log/
// redraft_rankings' own naming) -- re-keys each one by normalizeName()
// once so a Sleeper roster player (whose name comes from Sleeper's own
// dictionary, suffix-less) can still look itself up in it.
function normalizedIndex(byName) {
  const out = {};
  for (const [name, value] of Object.entries(byName || {})) {
    out[normalizeName(name)] = value;
  }
  return out;
}

// This week's head-to-head for one roster, from the matchups feed: find
// my roster's matchup_id, then the other roster sharing it -> its owner's
// team name + record. matchupActual is Sleeper's own `points` on each
// entry -- 0 before kickoff (left null), then live-updating, final once
// games end. Opponent stays null when matchups aren't posted (offseason)
// or on a bye. Shared by the full lookup and the lightweight live poll.
function resolveMatchup(matchups, myRoster, rosters, leagueUsers) {
  const out = {
    weekOpponent: null,
    weekOpponentRecord: null,
    weekIsBye: false,
    matchupActual: null,
    mine: null,
    oppEntry: null,
  };
  if (!matchups) return out;
  // A future week's matchup entry can come back with no starters (starters: null) until that manager touches the lineup -- Sleeper
  // fills it in later. The roster's own starters are the lineup then, for both sides (founder, Dec 1 2026: an opponent's empty week-13
  // entry left the projection, live score and win chance blank).
  const withStarters = (entry, roster) => (entry?.starters?.length || !roster?.starters?.length ? entry : { ...entry, starters: roster.starters });
  const mine = withStarters(matchups.find((m) => m.roster_id === myRoster.roster_id), myRoster);
  if (!mine || mine.matchup_id == null) return out;
  out.mine = mine;
  const oppEntry = matchups.find(
    (m) => m.matchup_id === mine.matchup_id && m.roster_id !== myRoster.roster_id
  );
  if (!oppEntry) {
    out.weekIsBye = true;
    return out;
  }
  const oppRoster = rosters.find((r) => r.roster_id === oppEntry.roster_id);
  out.oppEntry = withStarters(oppEntry, oppRoster);
  const oppUser = oppRoster ? leagueUsers.find((u) => u.user_id === oppRoster.owner_id) : null;
  out.weekOpponent =
    oppUser?.metadata?.team_name || oppUser?.display_name || `Roster ${oppEntry.roster_id}`;
  const { wins: ow = 0, losses: ol = 0, ties: ot = 0 } = oppRoster?.settings || {};
  out.weekOpponentRecord = ot > 0 ? `${ow}-${ol}-${ot}` : `${ow}-${ol}`;
  const myPts = typeof mine.points === "number" ? mine.points : 0;
  const oppPts = typeof oppEntry.points === "number" ? oppEntry.points : 0;
  if (myPts > 0 || oppPts > 0) out.matchupActual = { mine: myPts, opp: oppPts };
  return out;
}

// My starting lineup (player ids in slot order). Sleeper's matchup entry is the source of truth: it reflects a lineup change at once, while the
// roster endpoint's `starters` can lag it by minutes (a QB swap showed in the matchup but not in the roster). Everything that reads "who is
// starting" -- the saved players' isStarter / slot, the poll's change detector, the matchup lineups -- uses this one list, so they never disagree.
// Falls back to the roster when there is no matchup (bye, offseason).
function myStarters(myRoster, mine) {
  return (mine?.starters?.length ? mine.starters : myRoster.starters) || [];
}

// Both lineups of this week's matchup, slot by slot, for the head-to-head view and the win chance
// (lib/winChance.js): starters + their points so far from the Sleeper matchup entries, names from infoFor, and our
// weekly projection / floor / ceiling by normalized name. Null on a bye or before the
// schedule is posted.
function buildH2H(mine, oppEntry, slots, infoFor, projByName) {
  if (!mine || !oppEntry) return null;
  const projFor = (name) => findProjection(projByName, name);
  return {
    mine: buildSide(mine.starters, slots, infoFor, projFor, mine.players_points),
    opp: buildSide(oppEntry.starters, slots, infoFor, projFor, oppEntry.players_points),
    // The benches (lib/h2hBench.js): shown under the starters, never part of the win chance or the totals.
    mineBench: buildBench(mine, infoFor, projFor),
    oppBench: buildBench(oppEntry, infoFor, projFor),
  };
}

// Sleeper dictionary entry -> the few fields buildSide needs.
function dictInfo(p) {
  if (!p) return null;
  return {
    name: `${p.first_name || ""} ${p.last_name || ""}`.trim(),
    pos: p.position || null,
    team: p.team || null,
    active: p.status ? p.status === "Active" : true,
  };
}

function formatRecord(settings) {
  const { wins = 0, losses = 0, ties = 0 } = settings || {};
  return ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
}

// Looks up every league a Sleeper username plays in for the current NFL
// season and returns just THEIR roster from each one, with player ids
// already resolved to real names/positions/teams via Sleeper's own
// player dictionary. The only Supabase read is the public, no-auth-
// required redraft_rankings projection lookup below -- this still works
// for a signed-out visitor previewing their team before deciding to
// sign in and save it, same as the pure-Sleeper data.
// opts.season: also gather standings + playoff odds per league (lib/leagueSeason.js, cached a day) -- only the saved
// teams' full refresh asks for it; the landing page box and the lookup preview stay fast.
// opts.acquired: also work out how each player got onto the roster (Drafted / Traded / Picked up, lib/leagueAcquisition.js,
// cached) -- the same full refresh; a save does it for its one league in withAcquired below.
// The public lookup (the landing page's Sleeper box, My Team's search): open to anyone and fairly heavy (several Sleeper + Supabase calls, ~2s), so each
// address gets LOOKUP_LIMIT lookups per LOOKUP_WINDOW_MS (per server instance, lib/rateLimit.js). It takes only a username: the heavy season /
// acquisition options are for the signed-in refresh, which calls lookupTeams() directly and isn't limited.
const LOOKUP_LIMIT = 20;
const LOOKUP_WINDOW_MS = 10 * 60 * 1000;
const lookupHits = new Map();

// The week My Team shows (matchups, scores, each player's points): Sleeper's own display_week, which only rolls to the next week on
// Wednesday, or the week our projections are published for if that is later -- they publish Tuesday, and for that day the page showed
// week 12's scores beside week 13's projections (founder, Dec 1 2026). One week everywhere.
function scoringWeek(state, projWeek) {
  const sleeperWeek = state.display_week || state.week || 1;
  return Math.max(sleeperWeek, Number.isFinite(projWeek) ? projWeek : 0);
}
export async function lookupSleeperTeams(username) {
  if (!allowHit(lookupHits, clientIp(await headers()), Date.now(), LOOKUP_LIMIT, LOOKUP_WINDOW_MS)) {
    return { error: "Too many lookups from your connection. Try again in a few minutes." };
  }
  return lookupTeams(username);
}

async function lookupTeams(username, opts = {}) {
  const trimmed = (username || "").trim();
  if (!trimmed) {
    return { error: "Enter a Sleeper username." };
  }

  const sleeperUser = await fetchSleeperUser(trimmed);
  if (!sleeperUser) {
    return { error: `No Sleeper user found for "${trimmed}".` };
  }

  const state = await fetchSleeperState();
  const season = String(nflSeason(state, { leagues: true })); // Sleeper's season, not the calendar year (January is still last season, lib/season.js)
  // Best-ball leagues are not supported: they are left out of every lookup (no lineup to compare, no head-to-head).
  const leagues = (await fetchSleeperLeagues(sleeperUser.user_id, season)).filter((l) => l.settings?.best_ball !== 1);
  if (!leagues.length) {
    return {
      error: `No ${season} Sleeper leagues found for "${trimmed}".`,
    };
  }

  const players = await getSleeperPlayers().catch(() => ({}));

  // Our own model's week 1 projection, alongside Sleeper's -- same
  // redraft_rankings table /tools/redraft-rankings reads from (public
  // read, no tier gate on the projection column itself), matched by
  // normalized player name since Sleeper IDs don't exist in that table.
  const pub = createPublicClient(); // published model tables: read with the server's key (lib/supabase/public.js)
  // Latest published week, with weekly floor/ceiling for the win chance (lib/weekProjections.js, cached 5 min).
  const [weekProj, gameStates] = await Promise.all([
    getWeekProjections(pub, Number(season)),
    fetchGameStates(),
  ]);
  // Which week's head-to-head matchup to surface: in season the later of Sleeper's week and our projections' (scoringWeek), else week 1.
  const matchupWeek = state.season_type === "regular" ? scoringWeek(state, weekProj.week) : 1;

  // Same achievement badges Weekly Projection Rankings shows (On Fire/On
  // Thin Ice/Risky Icarus/Steady Eddy/Buy Low/Sell High/Super Hero/
  // Honorable/Con Artist), applied here as-is -- not retuned for a roster context. Uses the
  // current season (the same one already resolved above for the
  // projection lookup) for Super Hero's own season-scoping.
  const [achievementInputs, redraftFieldsByName, woprPercentileByName] = await Promise.all([
    fetchAchievementInputs(pub, Number(season)),
    fetchLatestRedraftFieldsByName(pub),
    fetchWoprPercentileByName(pub),
  ]);
  const recentGamesByNormName = normalizedIndex(achievementInputs.recentGamesByName);
  const heroWinsByNormName = normalizedIndex(achievementInputs.heroWinsByName);
  const redraftFieldsByNormName = normalizedIndex(redraftFieldsByName);
  const woprPercentileByNormName = normalizedIndex(woprPercentileByName);

  const teams = await Promise.all(
    leagues.map(async (league) => {
      const [rosters, leagueUsers, matchups] = await Promise.all([
        fetchSleeperRosters(league.league_id),
        fetchSleeperLeagueUsers(league.league_id),
        fetchSleeperMatchups(league.league_id, matchupWeek),
      ]);
      const myRoster = rosters.find((r) => r.owner_id === sleeperUser.user_id);
      if (!myRoster) return null;

      // This week's opponent + projected score, from the matchups feed:
      // find my roster's matchup_id, then the other roster sharing it ->
      // its owner's team name + record, and our Singularity redraft
      // projection summed over each side's starting lineup (both sides
      // read from the feed's own `starters` arrays, so they're measured
      // the same way). weekOpponent stays null when matchups aren't
      // posted yet (offseason) or on a bye; matchupProj stays null
      // unless we projected at least 3 starters on each side.
      const {
        weekOpponent,
        weekOpponentRecord,
        weekIsBye,
        matchupActual,
        mine,
        oppEntry,
      } = resolveMatchup(
        matchups,
        myRoster,
        rosters,
        leagueUsers
      );
      // matchupProj stays null unless we projected at least 3 starters on
      // each side (both read from the feed's own `starters` arrays, so
      // they're measured the same way).
      let matchupProj = null;
      if (mine && oppEntry) {
        const sumProj = (starterIds) => {
          let sum = 0;
          let n = 0;
          for (const pid of starterIds || []) {
            if (!pid || pid === "0") continue;
            const pl = players[pid];
            if (!pl) continue;
            const nm = `${pl.first_name || ""} ${pl.last_name || ""}`.trim();
            const v = findProjection(weekProj.byName, nm)?.proj;
            if (typeof v === "number") {
              sum += v;
              n += 1;
            }
          }
          return { sum: Math.round(sum * 10) / 10, n };
        };
        const a = sumProj(mine.starters);
        const b = sumProj(oppEntry.starters);
        if (a.n >= 3 && b.n >= 3) {
          matchupProj = { mine: a.sum, opp: b.sum };
        }
      }

      // Only surface a week/matchup line when there's something to say:
      // the schedule is posted (matchups feed non-null) or we're in the
      // regular season. A pre-draft league looked up in the offseason
      // has no schedule yet -- show nothing rather than a bare "Week 1".
      const scheduleKnown = !!matchups || state.season_type === "regular";

      const teamName =
        leagueUsers.find((u) => u.user_id === sleeperUser.user_id)?.metadata
          ?.team_name || sleeperUser.display_name;

      // League format labels, straight from Sleeper's own league object --
      // no separate settings call needed, this is already fetched above.
      const recPts = league.scoring_settings?.rec || 0;
      const tePremium = league.scoring_settings?.bonus_rec_te || 0;
      // Active roster_positions alone undercounts total capacity -- taxi
      // squad slots hold real rostered players (they're part of
      // myRoster.players) but aren't in roster_positions at all. IR/
      // reserve_slots deliberately excluded from the denominator per
      // request -- filled (below) still includes anyone actually
      // stashed on IR, so a league that's using its IR slots can show
      // filled slightly over total; that's accepted as the tradeoff for
      // not counting IR capacity as "real" roster space.
      const totalRosterSpots =
        (league.roster_positions || []).length +
          (league.settings?.taxi_slots || 0) || null;
      const filledRosterSpots = (myRoster.players || []).length;
      // W-L, or W-L-T once any team in the league has an actual tie
      // (rare, so the third number stays hidden until it's ever
      // non-zero rather than always showing "-0").
      const record = formatRecord(myRoster.settings);
      // myRoster.starters is ordered to match roster_positions with BN
      // slots filtered out 1:1 (confirmed against real data: a 9-player
      // starters array lines up exactly with 9 non-BN roster_positions
      // entries in order) -- zipping them together is what actually
      // recovers which SLOT ("QB", "FLEX", "SUPER_FLEX", ...) each
      // starter fills, not just who happens to be a starter.
      const nonBenchSlots = (league.roster_positions || []).filter((p) => p !== "BN");
      // Head-to-head lineups + live win chance.
      const h2h = buildH2H(mine, oppEntry, nonBenchSlots, (id) => dictInfo(players[id]), weekProj.byName);
      const season = opts?.season
        ? await getLeagueSeason({
            league,
            rosters,
            users: leagueUsers,
            myRosterId: myRoster.roster_id,
            currentWeek: matchupWeek,
            currentMatchups: matchups,
            players,
            projByName: weekProj.byName,
            gameStates,
          }).catch((e) => {
            console.error("[lookupSleeperTeams] season odds failed:", e.message);
            return null;
          })
        : null;
      const settings = {
        record,
        week: scheduleKnown ? matchupWeek : null,
        opponent: weekOpponent,
        opponentRecord: weekOpponentRecord,
        isBye: weekIsBye,
        matchupProj,
        matchupActual,
        playerPoints: mine?.players_points || null,
        slots: nonBenchSlots,
        h2h,
        winChance: h2h ? matchupOutlook(h2h, gameStates)?.winChance ?? null : null,
        // Standings + playoff odds (full refresh only; see opts.season above).
        ...(season
          ? {
              season,
              playoffOdds: season.standings.find((t) => t.isMe)?.playoffOdds ?? null,
              playoffSettled: Boolean(season.standings.find((t) => t.isMe)?.settled),
            }
          : {}),
        // Sleeper's league type: 0 redraft, 1 keeper, 2 dynasty (the Sunday board's league-type filter).
        leagueType: ["redraft", "keeper", "dynasty"][league.settings?.type] || null,
        // The league's own point rates (per catch, per carry, passing TD, TE bonus, ...): the live totals score the plays in them (lib/playScoring.js).
        scoringSettings: scoringFrom(league.scoring_settings),
        teams: league.total_rosters || null,
        rosterSpots: totalRosterSpots
          ? `${filledRosterSpots}/${totalRosterSpots}`
          : null,
        qbFormat: (league.roster_positions || []).includes("SUPER_FLEX")
          ? "Superflex"
          : "1QB",
        scoring:
          recPts >= 1 ? "Full PPR" : recPts > 0 ? "Half PPR" : "Standard",
        tePremium: tePremium > 0 ? `+${tePremium} TE Premium` : null,
      };

      const slotByPlayerId = {};
      const slotIndexByPlayerId = {};
      myStarters(myRoster, mine).forEach((playerId, i) => {
        if (playerId && playerId !== "0") {
          slotByPlayerId[playerId] = nonBenchSlots[i] || null;
          slotIndexByPlayerId[playerId] = i;
        }
      });
      // How many starting slots this league actually has (9 in a
      // standard QB/RB/RB/WR/WR/TE/FLEX/FLEX/SUPER_FLEX league, etc) --
      // its own badge alongside Teams/Roster Spots/QB Format/Scoring.
      settings.starters = nonBenchSlots.length;

      const acquired = opts?.acquired
        ? await getAcquisitions({ league, rosterId: myRoster.roster_id, playerIds: myRoster.players }).catch(() => ({}))
        : {};
      const rosterPlayers = (myRoster.players || []).map((playerId) => {
        const p = players[playerId];
        const name = p ? `${p.first_name || ""} ${p.last_name || ""}`.trim() || playerId : playerId;
        // The rankings / game log can spell him differently from Sleeper (Chig / Chigoziem Okonkwo): resolve to their name once.
        const normName = findNameKey(redraftFieldsByNormName, name) ?? findNameKey(recentGamesByNormName, name) ?? normalizeName(name);
        const wk = findProjection(weekProj.byName, name);
        const myProjPts = wk?.proj ?? null;
        const achievements = getAchievements(
          buildAchievementRow(normName, p?.position || null, {
            recentGamesByName: recentGamesByNormName,
            heroWinsByName: heroWinsByNormName,
            redraftFieldsByName: redraftFieldsByNormName,
            woprPercentileByName: woprPercentileByNormName,
          })
        );
        return {
          player_id: playerId,
          name,
          achievements,
          position: p?.position || null,
          team: p?.team || null,
          // How he got onto this roster: "drafted" | "traded" | "pickup" (null when unknown or not asked for).
          acquired: acquired[playerId] ?? null,
          slot: slotByPlayerId[playerId] || null,
          isStarter: Boolean(slotByPlayerId[playerId]),
          // Index into the starting lineup's own slot order (QB, RB, RB,
          // WR, ... in whatever order this league's roster_positions
          // defines) -- what lets the default view show starters in
          // Sleeper's actual lineup order instead of an arbitrary one.
          slotIndex: slotIndexByPlayerId[playerId] ?? 999,
          myProjPts,
          // This week's weekly range (start / sit judges swaps by win chance from these, lib/lineupOptimizer.js).
          myFloor: wk?.floor ?? null,
          myCeiling: wk?.ceiling ?? null,
          // This week's Smash / Tough Spot trend for his opponent ({ call, effect } or null): moves his range in the start / sit win-chance comparison by the published points effect (lib/lineupOptimizer.js).
          myLean: wk?.lean ?? null,
        };
      });

      return {
        league_id: league.league_id,
        previous_league_id: league.previous_league_id || null, // the league it renewed from (lib/leagueRenewal.js)
        league_name: league.name,
        roster_id: myRoster.roster_id,
        team_name: teamName,
        settings,
        players: rosterPlayers,
      };
    })
  );

  return {
    sleeperUsername: sleeperUser.display_name,
    teams: teams.filter(Boolean),
  };
}

// Re-pulls every saved team from Sleeper (record, matchup, live score,
// roster, projections) and writes it back, so the page isn't stuck on
// whatever week the team was saved in. Reuses lookupSleeperTeams, one call
// per distinct Sleeper username.
// A full refresh can cost ~100 Sleeper calls per league on a cold cache, so each account gets REFRESH_LIMIT per window
// (the page's own automatic refreshes stay far below it; a script hammering the action does not).
const REFRESH_LIMIT = 30;
const REFRESH_WINDOW_MS = 10 * 60 * 1000;
const refreshHits = new Map();
// The leagues a plan keeps live (founder, Nov 22 2026): the oldest `savedTeamLimit(tier)` saved leagues -- 1 for Stargazer, 10 for
// Explorer, all for Singularity. The rest stay saved but PAUSED (their last snapshot, no refresh, no live scores): what an account sees
// after its Explorer trial ends, or after a downgrade. Rows must come sorted by created_at.
function activeRows(rows, tier) {
  const limit = savedTeamLimit(tier);
  return limit == null ? rows : rows.slice(0, limit);
}

export async function refreshSavedTeams() {
  const supabase = await createClient();
  const { user, tier } = await resolveTier(supabase); // read path: local JWT check, no round trip to Supabase Auth
  if (!user) return { error: "Sign in to refresh teams." };
  if (!allowHit(refreshHits, user.id, Date.now(), REFRESH_LIMIT, REFRESH_WINDOW_MS)) {
    return { error: "Too many refreshes in a short time. Try again in a few minutes." };
  }

  const { data: allRows } = await supabase
    .from("saved_teams")
    .select("id, platform_username, platform_league_id")
    .eq("user_id", user.id)
    .eq("platform", "sleeper")
    .order("created_at", { ascending: true });
  const rows = activeRows(allRows || [], tier);
  if (!rows.length) return { teams: {} };

  // Standings and playoff odds (the heavy season run) are part of Explorer and up; a free account's refresh leaves them out.
  const usernames = [...new Set(rows.map((r) => r.platform_username).filter(Boolean))];
  const looked = await Promise.all(usernames.map((u) => lookupTeams(u, { season: tier !== "stargazer", acquired: true })));
  const byLeague = {};
  for (const res of looked) {
    for (const t of res.teams || []) byLeague[t.league_id] = t;
  }

  const teams = {};
  // Dynasty / keeper leagues that renewed for a new season have a new league id: a saved league this season's lookup doesn't find is
  // moved to the league that names it as its predecessor (lib/leagueRenewal.js), so members don't have to re-save every February.
  const unmatched = rows.filter((r) => !byLeague[r.platform_league_id]);
  if (unmatched.length) {
    const fresh = Object.values(byLeague);
    const savedIds = (allRows || []).map((r) => r.platform_league_id);
    let renewals = findRenewals(savedIds, fresh);
    if (unmatched.some((r) => !renewals.has(String(r.platform_league_id)))) {
      // a season skipped (the league renewed twice since it was saved): walk each new league's chain back a few seasons
      const saved = new Set(savedIds.map(String));
      const ancestors = {};
      await Promise.all(
        fresh.filter((t) => !saved.has(String(t.league_id)) && t.previous_league_id).map(async (t) => {
          const ids = [];
          let p = t.previous_league_id;
          for (let i = 0; i < 3 && p && p !== "0"; i++) {
            p = (await fetchSleeperLeague(p).catch(() => null))?.previous_league_id;
            if (p && p !== "0") ids.push(String(p));
          }
          ancestors[t.league_id] = ids;
        })
      );
      renewals = findRenewals(savedIds, fresh, (id) => ancestors[id] || []);
    }
    await Promise.all(
      unmatched.map(async (row) => {
        const t = renewals.get(String(row.platform_league_id));
        if (!t) return;
        const move = {
          platform_league_id: String(t.league_id),
          platform_roster_id: t.roster_id != null ? String(t.roster_id) : null,
          league_name: t.league_name,
          team_name: t.team_name,
          settings: t.settings,
          players: t.players,
        };
        const { error } = await supabase.from("saved_teams").update(move).eq("id", row.id).eq("user_id", user.id);
        if (error) return console.error("[refresh] league renewal:", error.message);
        teams[row.id] = { ...move };
      })
    );
  }
  await Promise.all(
    rows.map(async (row) => {
      const fresh = byLeague[row.platform_league_id];
      if (!fresh) return;
      await supabase
        .from("saved_teams")
        .update({ team_name: fresh.team_name, settings: fresh.settings, players: fresh.players })
        .eq("id", row.id)
        .eq("user_id", user.id);
      teams[row.id] = { team_name: fresh.team_name, settings: fresh.settings, players: fresh.players };
    })
  );
  return { teams, gameStates: await fetchGameStates(), updatedAt: Date.now() };
}

// Lightweight poll for the live dashboard: record, week, opponent, the live
// score, both head-to-head lineups and the win chance for each saved team --
// cheap enough to run every ~30 seconds during games: projections come from a
// 5-minute memory cache (lib/weekProjections.js) and player names from the
// saved lineup, so Sleeper's big player dictionary (itself cached a day) is
// only touched when a starter we haven't seen appears. Returns only the fields
// that change by the minute; the client merges them over the saved settings.
export async function pollLiveScores() {
  const t0 = Date.now();
  const supabase = await createClient();
  // Live scores for every plan, but only for the leagues the plan keeps live (one on Stargazer: the Sunday habit is the free hook,
  // founder Nov 22 2026); checked here, not only in the browser.
  const { user, tier } = await resolveTier(supabase);
  if (!user) return { error: "Sign in required." };
  const tAuth = Date.now() - t0;

  // The league rows, the NFL week and the ESPN scoreboard + projections are independent, so they start together.
  const gameStatesP = fetchGameStates();
  const stateP = fetchSleeperState();
  const projP = stateP.then((st) => getWeekProjections(createPublicClient(), nflSeason(st))).catch(() => ({ byName: {} }));
  stateP.catch(() => {}); // no unhandled rejection if we return early below; the await further down still throws
  // Only the two parts of the snapshot the poll reads (the saved lineups and the slots), not the whole ~8.5KB settings blob per league -- this runs
  // every 15-30s for every member watching, so it is most of the site's database traffic on a game day.
  const { data: raw } = await supabase
    .from("saved_teams")
    .select("id, platform_league_id, platform_roster_id, h2h:settings->h2h, slots:settings->slots")
    .eq("user_id", user.id)
    .eq("platform", "sleeper")
    .order("created_at", { ascending: true });
  const rows = activeRows(raw || [], tier).map((r) => ({ ...r, settings: { h2h: r.h2h, slots: r.slots } }));
  if (!rows.length) return { live: {} };
  const tRows = Date.now() - t0;
  const state = await stateP;
  const tState = Date.now() - t0;
  const inSeason = state.season_type === "regular";
  const week = inSeason ? scoringWeek(state, (await projP).week) : null;

  // Names for the lineups: everyone already in a saved head-to-head, else the dictionary (loaded at most once).
  const known = {};
  for (const r of rows) {
    for (const p of [...(r.settings?.h2h?.mine || []), ...(r.settings?.h2h?.opp || []), ...(r.settings?.h2h?.mineBench || []), ...(r.settings?.h2h?.oppBench || [])]) {
      // A saved entry with no position and no team is a player our directory didn't know (shown as "Player <id>"); don't carry him forward -- and above
      // all not his old "out" flag, which the poll would keep copying back -- but look him up again, so he turns up as soon as the directory has him.
      if (p.id && (p.team || p.pos)) known[p.id] = { name: p.name, pos: p.pos, team: p.team, active: !p.out };
    }
  }
  let dictP = null;
  const fillInfo = async (ids) => {
    if (ids.every((id) => !id || id === "0" || known[id])) return;
    dictP ??= getSleeperPlayers().catch(() => ({}));
    const dict = await dictP;
    for (const id of ids) if (id && id !== "0" && !known[id]) known[id] = dictInfo(dict[id]);
  };

  const live = {};
  const lineups = {};
  await Promise.all(
    rows.map(async (row) => {
      const [rosters, leagueUsers, matchups] = await Promise.all([
        fetchSleeperRosters(row.platform_league_id),
        fetchSleeperLeagueUsers(row.platform_league_id),
        week ? fetchSleeperMatchups(row.platform_league_id, week) : Promise.resolve(null),
      ]);
      const myRoster = rosters.find((r) => String(r.roster_id) === String(row.platform_roster_id));
      if (!myRoster) return;
      const m = resolveMatchup(matchups, myRoster, rosters, leagueUsers);
      // Current starting lineup, so the client can tell when it changed in Sleeper and refresh (lib/rosterAlerts.js).
      lineups[row.id] = myStarters(myRoster, m.mine).filter((id) => id && id !== "0").map(String);
      let h2h = null;
      let winChance = null;
      if (m.mine && m.oppEntry) {
        await fillInfo([...(m.mine.starters || []), ...(m.oppEntry.starters || []), ...(m.mine.players || []), ...(m.oppEntry.players || [])]);
        const [proj, gameStates] = await Promise.all([projP, gameStatesP]);
        h2h = buildH2H(m.mine, m.oppEntry, row.settings?.slots, (id) => known[id], proj.byName);
        winChance = matchupOutlook(h2h, gameStates)?.winChance ?? null;
      }
      live[row.id] = {
        record: formatRecord(myRoster.settings),
        week: matchups || inSeason ? week : null,
        opponent: m.weekOpponent,
        opponentRecord: m.weekOpponentRecord,
        isBye: m.weekIsBye,
        matchupActual: m.matchupActual,
        // Each player's points so far this week in this league's scoring (the Starting Lineup's Points column).
        playerPoints: m.mine?.players_points || null,
        h2h,
        winChance,
      };
    })
  );
  const gameStates = await gameStatesP;
  // Timing of each stage (ms since the poll started), in the runtime logs, to see where a slow poll spends its time.
  console.info("[poll]", JSON.stringify({ leagues: rows.length, auth: tAuth, rows: tRows, state: tState, total: Date.now() - t0 }));
  return { live, lineups, gameStates, updatedAt: Date.now() };
}

// Recent plays for the players on the field right now (the Sunday board's "Playing now" panel, lib/playByPlay.js).
// The browser sends the panel's rows (it already knows who is live and on which side); nothing is stored.
export async function getLivePlays(players) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase); // read path: local JWT check, no round trip to Supabase Auth
  if (!user) return { error: "Sign in required." };
  if (!Array.isArray(players) || !players.length) return { plays: [] };
  const clean = players
    .slice(0, 240)
    .map((p) => ({
      playerId: String(p?.playerId ?? "").slice(0, 20),
      name: String(p?.name ?? "").slice(0, 60),
      pos: String(p?.pos ?? "").slice(0, 4),
      team: String(p?.team ?? "").slice(0, 4),
      side: p?.side === "theirs" ? "theirs" : "mine",
    }))
    .filter((p) => p.playerId && p.name && p.team);
  try {
    return await loadLivePlays(clean, await fetchGameStates()); // { plays, totals }
  } catch {
    return { plays: [], totals: {} };
  }
}

// One player's box-score line for this game (the matchup rows' click-the-score slide, app/my-team/GameStats.js, lib/gameStats.js).
export async function getGameStats(players) {
  const supabase = await createClient();
  const user = await getAuthUser(supabase);
  if (!user) return { error: "Sign in required." };
  const clean = (Array.isArray(players) ? players : [])
    .slice(0, 4)
    .map((p) => ({ name: String(p?.name ?? "").slice(0, 60), team: String(p?.team ?? "").slice(0, 4), pos: String(p?.pos ?? "").slice(0, 4) }))
    .filter((p) => p.name && p.team);
  try {
    return { stats: await loadGameStats(clean, await fetchGameStates()) };
  } catch {
    return { stats: {} };
  }
}

// "Best available" for one saved league (app/my-team/WaiverWire.js): QB / RB / WR / TE on no roster in that league,
// ranked by this week's projection, (lib/waivers.js). Depth follows the weekly
// rankings gate: Explorer and up see everyone; free accounts see available players inside the free top 50 plus a
// count of the rest. Read fresh from Sleeper each time the panel opens; nothing is stored.
let waiverIdx = { dict: null, idx: null };
export async function getWaiverWire(teamId) {
  const supabase = await createClient();
  const { user, tier } = await resolveTier(supabase);
  if (!user) return { error: "Sign in required." };
  const { data: row } = await supabase
    .from("saved_teams")
    .select("platform_league_id")
    .eq("id", teamId)
    .eq("user_id", user.id)
    .eq("platform", "sleeper")
    .maybeSingle();
  if (!row?.platform_league_id) return { error: "League not found." };
  const [rosters, dict, week] = await Promise.all([
    fetchSleeperRosters(row.platform_league_id, { fresh: true }).catch(() => null), // who is free right now, not 5 minutes ago
    getSleeperPlayers().catch(() => null),
    fetchSleeperState().then((st) => getWeekRankRows(createPublicClient(), nflSeason(st))),
  ]);
  if (!rosters?.length || !dict) return { error: "Couldn't read this league from Sleeper right now." };
  if (waiverIdx.dict !== dict) waiverIdx = { dict, idx: sleeperIndex(dict) };
  const rostered = new Set();
  for (const r of rosters) for (const id of [...(r.players || []), ...(r.reserve || []), ...(r.taxi || [])]) rostered.add(String(id));
  const full = tier === "explorer" || tier === "singularity";
  const { players, hidden } = buildWaiverList({ rows: week.rows, rostered, idx: waiverIdx.idx, maxRank: full ? Infinity : 50 });
  return { players, hidden, full, week: week.week };
}

// Injury + news for everyone on the signed-in user's saved rosters, from
// the live ESPN feed (lib/injuryFeed.js). Returns `items` (one per player,
// with the leagues they start / are rostered in, newest news first) for the news panel and
// `byTeam` (starters with an injury designation, per saved team) for
// the dashboard's Alerts column. Healthy players only appear if their latest news is under 72h old.
export async function getRosterNews() {
  const supabase = await createClient();
  const user = await getAuthUser(supabase); // read path: local JWT check, no round trip to Supabase Auth
  if (!user) return { error: "Sign in required." };

  const [{ data: teams }, feed] = await Promise.all([
    supabase.from("saved_teams").select("id, team_name, league_name, players").eq("user_id", user.id),
    fetchInjuryFeed(),
  ]);
  if (!feed) return { unavailable: true };

  const byKey = new Map();
  const byNorm = new Map();
  for (const f of feed) {
    byKey.set(`${f.norm}|${f.position}`, f);
    if (!byNorm.has(f.norm)) byNorm.set(f.norm, f);
  }
  const byNormObj = Object.fromEntries(byNorm); // for the nickname fallback (ESPN "Kenny Gainwell", Sleeper "Kenneth")

  const items = new Map();
  const byTeam = {};
  // Every rostered player's designation, keyed like the client's lib/rosterAlerts.js, so the browser can rebuild the
  // alerts from the current lineup (a player benched since this ran stops being an alert right away).
  const statusByKey = {};
  const cutoff = Date.now() - 72 * 3600 * 1000;
  for (const t of teams || []) {
    for (const p of t.players || []) {
      const norm = normalizeName(p.name);
      const f = byKey.get(`${norm}|${p.position}`) || byNorm.get(norm) || findProjection(byNormObj, p.name);
      if (!f) continue;
      const recent = f.date && new Date(f.date).getTime() > cutoff;
      const key = `${norm}|${p.position}`;
      if (f.severity > 0) statusByKey[key] = { status: f.status, severity: f.severity };
      if (f.severity === 0 && !recent) continue;
      if (!items.has(key)) {
        items.set(key, { ...f, key, team: p.team || f.team || null, starts: [], rosters: [] });
      }
      const it = items.get(key);
      const label = leagueName(t);
      it.rosters.push(label);
      if (p.isStarter) it.starts.push(label);
      // Dashboard alert: a STARTER carrying a designation (Questionable /
      // Doubtful / Out / IR) for the upcoming game.
      if (p.isStarter && f.severity > 0) {
        (byTeam[t.id] ??= []).push({ name: p.name, status: f.status, severity: f.severity });
      }
    }
  }
  // Newest news first (the 80-item cap then keeps the freshest, not the most severe).
  const list = [...items.values()].sort(
    (a, b) =>
      new Date(b.date || 0) - new Date(a.date || 0) || b.severity - a.severity
  );
  return { items: list.slice(0, 80), byTeam, statusByKey, updatedAt: Date.now() };
}

// Persists one already-looked-up team as a snapshot -- re-running the
// lookup and saving again is how a stale roster gets refreshed (upsert on
// user_id+platform+platform_league_id, see the migration's unique
// constraint), not a live re-sync on every page view.
// A save asks Sleeper how each rostered player was acquired, for that one league (best effort: a failure saves the roster without it).
async function withAcquired(leagueId, rosterId, players) {
  try {
    const [league, rosters] = await Promise.all([fetchSleeperLeague(leagueId), fetchSleeperRosters(leagueId, { fresh: true })]);
    const roster = rosters.find((r) => String(r.roster_id) === String(rosterId));
    if (!league || !roster) return players;
    const acquired = await getAcquisitions({ league, rosterId: roster.roster_id, playerIds: players.map((p) => p.player_id) });
    return players.map((p) => ({ ...p, acquired: acquired[p.player_id] ?? null }));
  } catch (e) {
    console.error("[saveTeam] acquisition lookup failed:", e.message);
    return players;
  }
}

export async function saveTeam({ sleeperUsername, leagueId, leagueName, teamName, rosterId, settings, players: lookedUp }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Sign in to save a team." };
  }
  // The browser sends the looked-up league; it only ever lands on the caller's own account, but it must look like one: a
  // Sleeper league id (digits) and a sane size, so a hand-made request can't store megabytes or odd ids.
  if (!/^\d{6,24}$/.test(String(leagueId || ""))) return { error: "That league couldn't be saved." };
  if (JSON.stringify({ settings, lookedUp, leagueName, teamName, sleeperUsername }).length > 1_500_000) return { error: "That league is too large to save." };

  // Only a NEW save counts against the tier cap -- re-saving an existing
  // team to refresh its roster is always allowed. The DB trigger
  // (0024_saved_teams_tier_limit.sql) enforces the same rule; this
  // pre-check just produces a friendlier message than the raw pg error.
  const { data: existing } = await supabase
    .from("saved_teams")
    .select("id")
    .eq("user_id", user.id)
    .eq("platform", "sleeper")
    .eq("platform_league_id", leagueId)
    .maybeSingle();

  if (!existing) {
    const { tier } = await resolveTier(supabase);
    const limit = savedTeamLimit(tier);
    if (limit != null) {
      const { count } = await supabase
        .from("saved_teams")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if ((count || 0) >= limit) {
        return {
          error:
            limit === 1
              ? "Stargazer saves 1 team. Upgrade to Explorer to save up to 10."
              : `Your plan saves up to ${limit} teams.`,
          limitReached: true,
        };
      }
    }
  }

  const players = await withAcquired(leagueId, rosterId, lookedUp || []);

  const { data: savedRow, error } = await supabase
    .from("saved_teams")
    .upsert(
      {
        user_id: user.id,
        platform: "sleeper",
        platform_username: sleeperUsername,
        platform_league_id: leagueId,
        platform_roster_id: rosterId ? String(rosterId) : null,
        league_name: leagueName,
        team_name: teamName,
        settings: settings || {},
        players,
      },
      { onConflict: "user_id,platform,platform_league_id" }
    )
    .select()
    .single();

  if (error) {
    // Trigger fallback, in case a concurrent save slipped past the check.
    if (error.code === "23514" || /Saved-team limit/.test(error.message || "")) {
      return {
        error: "Saved-team limit reached for your plan.",
        limitReached: true,
      };
    }
    return { error: error.message };
  }

  // Append-only history row (see 0031_team_snapshot_history.sql) plus a
  // refreshed season-record insight -- both best-effort: a failure here
  // shouldn't block the save itself from succeeding, since the roster is
  // already safely persisted in saved_teams above.
  if (savedRow) {
    await supabase.from("team_snapshot_history").insert({
      saved_team_id: savedRow.id,
      user_id: user.id,
      players,
      settings: settings || {},
    });
    await computeAndSaveInsight(supabase, {
      key: "season_record_badge",
      userId: user.id,
      savedTeamId: savedRow.id,
      input: { settings: settings || {} },
    }).catch((e) => console.error("[saveTeam] season_record_badge insight failed:", e.message));
  }

  // No revalidatePath here: the client appends the saved team to its own list
  // so several teams can be added back-to-back without the page re-rendering
  // after each one. (deleteTeam / setBuyIn still revalidate.)
  // During the Explorer trial, a league from a Sleeper account another account already trialled ends it (lib/trial.js guardTrial).
  const trial = savedRow ? await guardTrial(user.id, sleeperUsername) : {};
  return { success: true, id: savedRow?.id ?? null, trial: trial.trial || null };
}

// Scores the GM Archetype quiz (see lib/insights/gmArchetype.js) and
// persists it as a user-scoped insight -- no saved team required, so
// this works the moment someone signs in, before they've imported a
// roster at all.
export async function submitGmArchetypeQuiz(answers) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Sign in to take the quiz." };
  }

  let value;
  try {
    value = await computeAndSaveInsight(supabase, {
      key: "gm_archetype_quiz",
      userId: user.id,
      input: answers,
    });
  } catch (e) {
    console.error("[submitGmArchetypeQuiz] insight save failed:", e.message);
    return { error: "Couldn't save your result — try again in a moment." };
  }

  // A retake updates their Manager Type on the newsletter (our list and beehiiv), if they're on it (founder, Dec 6 2026)
  const email = user.email;
  const clean = cleanQuizAnswers(answers, GM_ARCHETYPE_QUESTIONS);
  if (email && value?.key && clean) {
    after(async () => {
      await setSubscriberQuiz(email, value.key, clean);
      await setManagerType(email, value.label);
    });
  }

  revalidatePath("/my-team");
  revalidatePath("/my-team/quiz");
  return { success: true, value };
}

// Sets (or clears, with null/"") the optional per-team buy-in used by
// the portfolio view. Its own action rather than part of saveTeam()
// since it's user-entered and independent of the Sleeper snapshot.
export async function setBuyIn(teamId, buyIn) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Sign in to manage saved teams." };
  }

  const n =
    buyIn === "" || buyIn === null || buyIn === undefined ? null : Number(buyIn);
  if (n !== null && (!Number.isFinite(n) || n < 0)) {
    return { error: "Enter a valid buy-in amount." };
  }

  const { error } = await supabase
    .from("saved_teams")
    .update({ buy_in: n })
    .eq("id", teamId)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  // No revalidatePath here: the page already shows the new amount (MyTeamClient keeps buyIns), and re-rendering /my-team re-read every
  // saved league, the player directory and the scoreboard -- typing a buy-in felt like a full page reload (founder, Dec 1 2026).
  return { success: true, buyIn: n };
}

export async function deleteTeam(id) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Sign in to manage saved teams." };
  }

  const { error } = await supabase
    .from("saved_teams")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/my-team");
  return { success: true };
}
