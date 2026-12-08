// Pure tier-policy constants + helpers, no Supabase/Next imports so this
// stays unit-testable (test/tierLimits.test.mjs). tier.js re-exports these
// alongside the DB-touching resolveTier()/getUserTier().

// How many teams each tier can save in /my-team. null = unlimited.
// Mirrored by the DB trigger (0024_saved_teams_tier_limit.sql, raised for Explorer by 0037_explorer_team_cap.sql) --
// keep the two in sync. Stargazer 1, Explorer 10, Singularity unlimited, matching the pricing copy. The ladder is the
// usual league-sync one (FantasyPros caps active leagues per plan too): 10 covers the engaged multi-league player
// we sell Explorer to, so unlimited is a reason to move up to Singularity, not a reason to skip Explorer.
export const SAVED_TEAM_LIMITS = {
  stargazer: 1,
  explorer: 10,
  singularity: null,
};

// Returns the cap for a tier, or null for unlimited. Must use an `in`
// check, not `?? stargazer` -- `null` is a real value in the map
// (unlimited) and `??` would wrongly replace it with the stargazer cap.
export function savedTeamLimit(tier) {
  return tier in SAVED_TEAM_LIMITS ? SAVED_TEAM_LIMITS[tier] : SAVED_TEAM_LIMITS.stargazer;
}

// The reverse trial (founder, Nov 22 2026): every NEW account gets this many days of Explorer, no card, then drops to Stargazer on its own
// (a bonus tier, profiles.bonus_tier / bonus_until, read by lib/tier.js tierOf). Leagues past Stargazer's one are then paused, not deleted.
export const TRIAL_TIER = "explorer";
export const TRIAL_DAYS = 14;

// Singularity is capped at this many members at once (founder, Dec 6 2026: "Founding price, first 15 only"). Counted from Stripe
// (lib/billing.js singularityMembers: running Singularity subscriptions, monthly + yearly); checkout refuses a new one once it is
// reached, and a spot opens again when a member cancels.
export const SINGULARITY_CAP = 15;

// The trial clock starts when the email is CONFIRMED, not when the account is made (founder, Dec 7 2026: a member who confirmed days
// later had lost those days of a trial he couldn't use). startTrial still claims the Sleeper account at sign-up; on the first confirmed
// visit (/auth/confirm or sign-in, lib/trial.js restartTrialClock) this moves the 14 days to start at the confirmation.
// -> { trial_started_at, bonus_until } to write, or null. Idempotent: once moved, trial_started_at equals the confirmation time.
// Only a running-or-due trial moves (never a paid member, a Night Sky bonus, or a trial that would already be over), and it never shortens.
export function trialRestart(prof, confirmedAt, now = Date.now()) {
  const started = Date.parse(prof?.trial_started_at);
  const confirmed = Date.parse(confirmedAt);
  if (!prof || prof.tier !== "stargazer" || prof.bonus_tier !== TRIAL_TIER) return null;
  if (!Number.isFinite(started) || !Number.isFinite(confirmed)) return null;
  if (confirmed - started < 60_000) return null; // confirmed right away (or already moved): nothing lost
  const until = confirmed + TRIAL_DAYS * 86_400_000;
  if (until <= now || until <= Date.parse(prof.bonus_until || 0)) return null;
  return { trial_started_at: new Date(confirmed).toISOString(), bonus_until: new Date(until).toISOString() };
}
