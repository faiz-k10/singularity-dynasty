import { unstable_cache } from "next/cache";
import { cookies } from "next/headers";
import EventHorizon from "./EventHorizon";
import { SiteTicker } from "./SiteHeader";
import { loadYourWeek } from "./hub/YourWeek";
import { getDynastyRows } from "@/lib/dynastyData";
import { buildBoard, scoreRows } from "@/lib/dynastyBoard";
import { isLiveReferralCode } from "@/lib/referrals";
import { REF_COOKIE, FRIEND_DISCOUNT_PERCENT } from "@/lib/referralRules";
import { fetchGameStates, nextKickoff } from "@/lib/gameStatus";
import { expectedWins, weekRows } from "@/lib/briefing";
import { formatWin } from "@/lib/standing";
import { createClient } from "@/lib/supabase/server";
import { resolveTier } from "@/lib/tier";
import { cachedOrElse, must } from "@/lib/fetchAllRows";
import { beehiivReady, latestIssues } from "@/lib/beehiiv";
import { createPublicClient } from "@/lib/supabase/public";

// The home page is the Event Horizon landing page (app/EventHorizon.js) for everyone (founder, Nov 9 2026). The design before
// it -- the orbit-chip hero, the hub, the rocket pricing and the members' week briefing -- is the git tag design-classic-2026-11-09.
// Always rendered per request (it reads the visitor's session); said out loud so `next build` never tries to prerender it.
export const dynamic = "force-dynamic";

// What the page reads that is the same for every visitor: this week's top five (the weekly section) and the
// three newest posts (the Singularity Drive). Cached 60s.
const getCachedHomeData = unstable_cache(
  async () => {
    const supabase = createPublicClient();
    const [postsRes, latestRes] = await Promise.all([
      supabase.from("posts").select("id, title, url, published_at").order("published_at", { ascending: false }).limit(3),
      supabase.from("redraft_rankings").select("season, week").order("season", { ascending: false }).order("week", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const posts = postsRes.data; // posts are optional (an empty letter list); the rankings week is not
    const latest = must(latestRes);
    let weekly = [];
    if (latest) {
      const { data } = await supabase
        .from("redraft_rankings")
        .select("rank, player_name, position, team, opponent, projection, floor, ceiling")
        .eq("season", latest.season)
        .eq("week", latest.week)
        .order("rank", { ascending: true })
        .limit(12);
      weekly = (data || []).filter((x) => x.projection > 0 && x.floor != null && x.ceiling > x.projection).slice(0, 5).map((x) => ({ rank: x.rank, name: x.player_name, pos: x.position, team: x.team, opp: x.opponent, floor: x.floor, median: x.projection, ceiling: x.ceiling }));
    }
    return { posts: posts || [], weekly, week: latest?.week ?? null };
  },
  ["landing-page-data-v3"],
  { revalidate: 3600, tags: ["model-data"] }
);

// The Singularity Drive's newest issues straight from beehiiv (lib/beehiiv.js), checked every 10 minutes so a new issue shows
// soon after it is sent. A beehiiv failure throws inside the cache (keeps the last good copy) and, with nothing cached, falls
// back to the hand-added `posts` table (getCachedHomeData).
const getCachedIssues = cachedOrElse(
  async () => {
    if (!beehiivReady()) return []; // not set up yet: quietly use the posts table
    const issues = await latestIssues(3);
    if (!issues) throw new Error("beehiiv unavailable");
    return issues;
  },
  ["beehiiv-issues-v1"],
  { revalidate: 600 },
  null
);

export default async function Home() {
  const supabase = await createClient();
  const [{ posts: handPosts, weekly }, issues, { user, tier }, states] = await Promise.all([
    getCachedHomeData(),
    getCachedIssues(),
    resolveTier(supabase),
    Promise.race([fetchGameStates().catch(() => null), new Promise((r) => setTimeout(() => r(null), 1500))]),
  ]);
  const posts = issues?.length ? issues : handPosts;
  // A member with saved leagues: the hole shows their week (leagues, wins to expect) instead of the lookup box.
  const week = user ? await loadYourWeek(supabase, user).catch(() => null) : null;
  let member = null;
  if (week) {
    week.rows = weekRows(week.teams, states); // read against the live scoreboard, so a finished matchup says Won / Lost
    const { wins, of } = expectedWins(week.rows);
    const matchups = week.rows.filter((r) => !r.bye && r.p != null).slice(0, 6).map((r) => ({ id: r.id, name: r.name, p: r.p, say: r.done ? r.label.toUpperCase() : `${r.label.toLowerCase()} · ${formatWin(r.p)}` }));
    // the matchups table shown inside the horizon (the classic page's "Your matchups"); plain values only, the client formats them
    const rows = week.rows.map((r) => ({ id: r.id, name: r.name, record: r.record, opponent: r.opponent, bye: r.bye, live: r.live, mine: r.mine, opp: r.opp, p: r.p, label: r.label, tone: r.tone }));
    member = { name: week.name, leagues: week.teams.length, wins, of, matchups, rows };
  }
  // Arrived through a friend's referral link (proxy.js remembers the code): say the discount is waiting.
  const refCode = (await cookies()).get(REF_COOKIE)?.value;
  const invited = !member && refCode ? await isLiveReferralCode(refCode) : false;

  // The Dynasty Board's top six (the same default view the free board shows: Superflex, Contender) with the tier each sits in.
  const { rows: dRows } = await getDynastyRows(false);
  const dList = scoreRows(dRows, "sf", "contender").slice(0, 30);
  const tiers = buildBoard(dList).tiers;
  const dynasty = dList.slice(0, 6).map((r, i) => ({ rank: i + 1, name: r.name, pos: r.pos, team: r.team, age: r.age, score: r.score, tier: tiers.findIndex((t) => i >= t.a && i <= t.b) + 1 }));

  return (
    <>
    <SiteTicker />
    <EventHorizon
      signedIn={Boolean(user)}
      tier={tier}
      member={member}
      invited={invited}
      discountPct={FRIEND_DISCOUNT_PERCENT}
      weekly={weekly}
      dynasty={dynasty}
      nextKickoff={nextKickoff(states)}
      posts={posts}
    />
    </>
  );
}
