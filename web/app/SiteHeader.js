import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { fetchAllRows, must, cachedOrElse } from "@/lib/fetchAllRows";
import ThemeToggle from "./ThemeToggle";
import SkyTasks from "./SkyTasks";
import InteractiveScript from "./InteractiveScript";
import TickerTrack from "./TickerTrack";
import ToolLink from "./ToolLink";
import HeaderNavLink from "./HeaderNavLink";
import { HeaderPlans, HeaderLetter } from "./HeaderMenus";
import ToolsMenuRows from "./ToolsMenu";
import { resolveTier } from "@/lib/tier";
import BrandMark from "./BrandMark";
import { getAchievements } from "./tools/achievements";
import { getCachedWeekData } from "./tools/player-simulations/data";
import { ARCHETYPE_SHORT } from "@/lib/archetypes";
import { SEASON_LABELS } from "@/lib/seasonLabels";
import { getCachedRedraftData, getCachedTdProfile, getCachedUsageProfile, computeRanks } from "./tools/redraft-rankings/data";
import { computeRegressionScore } from "@/lib/regressionScore";
import { buildTeamWeeks, indexGameLog, teamGamesThrough } from "@/lib/teamGames";
import {
  fetchAchievementInputs,
  fetchLatestRedraftFieldsByName,
  fetchWoprPercentileByName,
  buildAchievementRow,
} from "./tools/achievementsData";

// The full badge set (achievementsData.js) needs a per-game floor/
// ceiling join across ALL of redraft_rankings' publish history plus the
// whole player_game_log table -- real weight for a component mounted on
// EVERY page of the site. Cached for 60s (same window Player Season
// Simulations already uses for its own weekly-data fetch) so that cost
// is paid once per minute total, not once per page load -- the random
// SAMPLING below still runs fresh on every request against whatever the
// cache last returned, so "re-rolled on every site refresh" still holds
// for the picks themselves, just not for the underlying data fetch.
// The ticker is the top 20 of this week's rankings, three entries each (founder, Dec 8 2026): his Weekly Projection Rankings badges, his
// Season Simulations vs-pace number and one random Player Progress tag (role, level or trend). Up to 60 entries, shuffled in TickerTrack.
const TICKER_PLAYERS = 20;

const EMPTY_TICKER = { topRows: [], paceByName: {}, achievementInputs: null, redraftFieldsByName: {}, woprPercentileByName: {}, groupRankByName: {} };
const getCachedTickerInputs = cachedOrElse(
  async () => {
    const publicSupabase = createPublicClient();
    const latestRedraft = must(
      await publicSupabase.from("redraft_rankings").select("season, week").order("season", { ascending: false }).order("week", { ascending: false }).limit(1).maybeSingle()
    );
    if (!latestRedraft) return EMPTY_TICKER;

    const [topRes, achievementInputs, redraftFieldsByName, woprPercentileByName, rankingData, tdProfile, usageProfile] = await Promise.all([
      publicSupabase
        .from("redraft_rankings")
        .select("player_name, position")
        .eq("season", latestRedraft.season)
        .eq("week", latestRedraft.week)
        .order("rank", { ascending: true })
        .limit(TICKER_PLAYERS),
      fetchAchievementInputs(publicSupabase, latestRedraft.season),
      fetchLatestRedraftFieldsByName(publicSupabase),
      fetchWoprPercentileByName(publicSupabase),
      // For the Elite Role / Elite Player badges: where each ticker player stands in his position's Role and Player groups (the same ranking the
      // opened-player panel uses, over the whole ranked pool).
      getCachedRedraftData(),
      getCachedTdProfile(),
      getCachedUsageProfile(),
    ]);
    const topRows = must(topRes);
    const allGroupRanks = rankingData?.rows?.length ? computeRanks({ cached: rankingData, tdProfile, usageProfile }).groupRank : {};
    const groupRankByName = Object.fromEntries((topRows || []).filter((r) => allGroupRanks[r.player_name]).map((r) => [r.player_name, allGroupRanks[r.player_name]]));

    // "vs. pace" per player: points scored so far minus what the latest
    // season projection implied through his team's games so far (same
    // formula as the Player Season Simulations pace panel,
    // lib/regressionScore.js).
    const paceByName = {};
    const names = (topRows || []).map((r) => r.player_name);
    if (names.length) {
      const latestSim = must(
        await publicSupabase.from("player_simulations").select("season, week").order("season", { ascending: false }).order("week", { ascending: false }).limit(1).maybeSingle()
      );
      if (latestSim) {
        // Their games from the season's game log (the same points
        // player_actual_production holds -- it is built from this table).
        const [simsRes, ownRows] = await Promise.all([
          publicSupabase
            .from("player_simulations")
            .select("player_name, median")
            .eq("season", latestSim.season)
            .eq("week", latestSim.week)
            .in("player_name", names),
          fetchAllRows(publicSupabase, "player_game_log", "player_name, team, week, fantasy_points_ppr", (q) =>
            q.eq("season", latestSim.season).in("player_name", names).order("week", { ascending: true }).order("player_name", { ascending: true })
          ),
        ]);
        const sims = must(simsRes);
        const pts = {};
        for (const g of ownRows || []) {
          if (typeof g.fantasy_points_ppr === "number") (pts[g.player_name] ??= []).push(g.fantasy_points_ppr);
        }
        // Games each player's team has played, so games he missed count against
        // his pace like they do on Player Season Simulations (lib/teamGames.js).
        // Every game has a QB row, so the QBs' rows alone give each team's
        // played weeks cheaply. Optional: without it, falls back to games played.
        let teamIdx = null;
        try {
          const qbRows = await fetchAllRows(publicSupabase, "player_game_log", "player_name, team, week", (q) =>
            q.eq("season", latestSim.season).eq("position", "QB").order("week", { ascending: true }).order("player_name", { ascending: true })
          );
          teamIdx = { gamesByName: indexGameLog(ownRows).gamesByName, teamWeeks: buildTeamWeeks(qbRows) };
        } catch (e) {
          console.error("[ticker] team games unavailable, using games played:", e.message);
        }
        for (const sim of sims || []) {
          const elapsed = teamIdx ? teamGamesThrough(teamIdx, sim.player_name) : null;
          const r = computeRegressionScore(pts[sim.player_name], sim.median / 17, elapsed);
          if (r) paceByName[sim.player_name] = r.regressionScore;
        }
      }
    }
    return { topRows: topRows || [], paceByName, achievementInputs, redraftFieldsByName, woprPercentileByName, groupRankByName };
  },
  ["site-header-ticker-inputs"],
  // 10 minutes: the picks are re-rolled on every request anyway, and the data underneath only changes when a week is published.
  { revalidate: 3600, tags: ["model-data"] },
  EMPTY_TICKER
);

// The ticker's picks, worked out from getCachedTickerInputs and handed to TickerTrack. A SEPARATE async component inside a Suspense boundary (SiteHeader below),
// so the heaviest data on every page (the whole season's game log and the ranking data) never holds the page's first byte back: the nav and the page render
// at once and the strip fills in a moment later (right away when the cache is warm; after a deploy the first visitor used to wait for all of it).
async function TickerFeed() {
  const [inputs, sims] = await Promise.all([
    getCachedTickerInputs(),
    getCachedWeekData().catch(() => null), // the Player Progress tags; optional, a failed read just leaves them out
  ]);
  const { topRows, paceByName, achievementInputs, redraftFieldsByName, woprPercentileByName, groupRankByName } = inputs;
  const tickerItems = [];
  for (const r of topRows || []) {
    const name = r.player_name;
    // 1. His badges as icons (Established / Building left out: common enough among the top players to crowd out every rarer flag).
    if (achievementInputs) {
      const badges = getAchievements({
        ...buildAchievementRow(name, r.position, { ...achievementInputs, redraftFieldsByName, woprPercentileByName }),
        groupRank: groupRankByName?.[name],
      })
        .filter((a) => a.key !== "confidence")
        .map((a) => ({ key: a.key, variant: a.variant, ...(a.tier ? { tier: a.tier } : {}) }));
      if (badges.length) tickerItems.push({ name, badges });
    }
    // 2. His vs-pace number from the season simulation.
    const v = paceByName?.[name];
    if (typeof v === "number") tickerItems.push({ name, key: "pace", variant: v >= 0 ? "hot" : "cold", label: `${v >= 0 ? "+" : ""}${v.toFixed(2)}` });
    // 3. ONE of his Player Progress tags (role, level or trend), picked at random in the browser (TickerTrack), in its tag colour.
    const role = sims?.archetypeByName?.[name]?.a;
    const tags = [
      ...(role ? [{ label: ARCHETYPE_SHORT[role] || role, tone: "role" }] : []),
      ...(sims?.seasonLabelsByName?.[name] || []).filter((k) => SEASON_LABELS[k]).map((k) => ({ label: SEASON_LABELS[k].name, tone: SEASON_LABELS[k].tone })),
    ];
    if (tags.length) tickerItems.push({ name, key: "tags", tags }); // TickerTrack shows one of them, picked at random
  }
  return <TickerTrack items={tickerItems} />;
}

// The ticker strip on its own: the empty bar now, its picks streamed in after the page. Used by SiteHeader and by the landing page
// (EventHorizon has its own header, so it renders just this above it).
export function SiteTicker() {
  return (
    <>
      {/* A scrolling strip of names and numbers: decorative for screen readers (every figure in it is on the tool pages). */}
      <div className="ticker-bar" aria-hidden="true">
        <div className="ticker-track" id="tickerTrack"></div>
      </div>
      <Suspense fallback={null}>
        <TickerFeed />
      </Suspense>
    </>
  );
}

// Shared by every page: the fixed telemetry ticker + full-width site banner
// (brand, section nav with The Observatory, the pricing pill, Account at the right end, hamburger + radial-menu mobile
// fallback). Nav links use /#section so they work whether the visitor is
// already on the homepage (smooth-scroll, see InteractiveScript) or on a
// tool/auth/legal page (full navigation back to the homepage section).
export default async function SiteHeader({ scripts = true }) {
  const supabase = await createClient();
  const { user, tier } = await resolveTier(supabase); // the tier sets what the Tools menu says each tool gives this viewer

  return (
    <>
      <SiteTicker />

      <ThemeToggle />
      <button
        className="menu-btn"
        id="menuBtn"
        aria-label="Open menu"
        aria-expanded="false"
      >
        ☰
      </button>

      {/* Same shape as the landing page's bar (founder, Nov 10 2026): Tools / Plans / Newsletter on the left (My Team and The
          Observatory live in the Tools dropdown), the mark and the name in the middle, Sign in on the right (the theme switch after it), quiet mono links that turn ink on hover and for the open page. */}
      <header className="site-header">
        <nav className="top-nav-bar sh-left" id="topNavBar" aria-label="Primary">
          <div className="nav-dropdown">
            <Link href="/#tools">Tools</Link>
            {/* Foldout: a ladder of tools, one rung each (icon, name, what it does, who it is for). CSS-only (:hover / :focus-within). */}
            <div className="nav-foldout tmenu-panel">
              <div className="tmenu-panel-inner">
                <ToolsMenuRows tier={tier} />
              </div>
            </div>
          </div>
          <HeaderPlans />
          <HeaderLetter />
        </nav>
        <ToolLink href="/" className="brandmark">
          <BrandMark />The Dynasty Singularity
        </ToolLink>
        <nav className="top-nav-bar sh-right" aria-label="Account">
          {user && <SkyTasks />}
          <HeaderNavLink href={user ? "/account" : "/login"} className="tn-box tn-account">
            {user ? "Account" : "Sign in"}
          </HeaderNavLink>
        </nav>
      </header>

      <div className="radial-menu" id="radialMenu">
        <nav>
          <Link href="/#tools">Tools</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/#feed">Feed</Link>
          <ToolLink href="/my-team">My Team</ToolLink>
          <ToolLink href="/tools/lab">The Observatory</ToolLink>
          <Link href="/how-it-works">How It Works</Link>
          <Link href={user ? "/account" : "/login"}>
            {user ? "Account" : "Sign In"}
          </Link>
          <Link href="/#pricing" className="rm-cta">
            Get Started →
          </Link>
        </nav>
        {/* the Night Sky checklist, laid out open (no hover on a phone) */}
        {user && <div className="rm-sky"><SkyTasks inline /></div>}
      </div>

      {scripts && <InteractiveScript />}
    </>
  );
}
