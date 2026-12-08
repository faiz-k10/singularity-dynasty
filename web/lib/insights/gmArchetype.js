// Self-report GM Archetype quiz -- stage one of the two-stage Archetype
// design: a quick, no-roster-required quiz gives an immediate identity
// label (works for a brand new signed-in visitor who hasn't imported a
// team yet). Stage two -- scoring a user's ACTUAL roster the same way,
// from real age/variance/depth data, and comparing it against what they
// said about themselves here -- is a separate scope:"team" insight to
// add later, once model/player_meta.R is actually published to Supabase
// (see CLAUDE.md's Team Analysis gap list; it isn't yet). Not part of
// this bare-bones pass, but this module's shape doesn't need to change
// when that lands -- it's just one more registered insight.

// Ten scenarios (founder, Dec 8 2026: "as engaging as possible while still producing a very real and sensible result"). Every answer
// moves the manager on three traits, written as `w` = [timeline, risk, activity]:
//   timeline  + = win now, - = build for later
//   risk      + = chase the ceiling, - = protect the floor
//   activity  + = makes moves (trades, bids), - = holds what he has
// Each question measures one trait first (the big number) and sometimes nudges another. `value` is just the option's id (1-4), what
// the forms send and the server checks (lib/emailRules.js cleanQuizAnswers). No option is the "right" one; each is a real style.
const opt = (value, label, w) => ({ value, label, w });
export const GM_ARCHETYPE_QUESTIONS = [
  {
    key: "window",
    prompt: "Your team just missed the playoffs by one game. What now?",
    options: [
      opt(1, "Trade picks for proven vets. We're close.", [2, 0, 1]),
      opt(2, "Run it back and see how the young guys grow.", [1, 0, -1]),
      opt(3, "Sell a vet or two while the price is high.", [-1, 0, 1]),
      opt(4, "Full teardown. Stack picks for next year.", [-2, 0, 1]),
    ],
  },
  {
    key: "riskInDraft",
    prompt: "Rookie draft, your pick: a boom-or-bust athletic freak, or a polished prospect with a lower ceiling?",
    options: [
      opt(1, "The freak. Ceilings win titles.", [0, 2, 0]),
      opt(2, "Leaning freak, but it depends on the landing spot.", [0, 1, 0]),
      opt(3, "Leaning polished.", [0, -1, 0]),
      opt(4, "Polished. I'll take the sure thing.", [0, -2, 0]),
    ],
  },
  {
    key: "tradeStyle",
    prompt: "A leaguemate offers a one-for-one that's close in value. Your gut reaction?",
    options: [
      opt(1, "Let's talk. I love making moves.", [0, 0, 2]),
      opt(2, "Only if it clearly fits my timeline.", [0, 0, 1]),
      opt(3, "Probably not. I like my roster.", [0, 0, -1]),
      opt(4, "Hard pass. I'd rather develop what I have.", [0, 0, -2]),
    ],
  },
  {
    key: "ageCliff",
    prompt: "Your best running back just turned 27. Everyone knows the cliff is coming.",
    options: [
      opt(1, "Ride him until the wheels fall off.", [2, 0, -1]),
      opt(2, "Keep him this year, sell in the offseason.", [1, 0, 0]),
      opt(3, "Sell now, while he still fetches a stud's price.", [-1, 0, 1]),
      opt(4, "Sell now and get younger. Picks and rookies.", [-2, 0, 1]),
    ],
  },
  {
    key: "benchStash",
    prompt: "Your last bench spot: a backup with league-winning upside if the starter goes down, or a dull vet who can fill in any week?",
    options: [
      opt(1, "The backup. One injury and I win the league.", [0, 2, 0]),
      opt(2, "The backup, until a bye week forces my hand.", [0, 1, 0]),
      opt(3, "The vet. I hate empty lineup weeks.", [0, -1, 0]),
      opt(4, "The vet. A bench is insurance, not a lottery.", [0, -2, 0]),
    ],
  },
  {
    key: "rookiePick",
    prompt: "You hold the 1.01 in your rookie draft. What happens?",
    options: [
      opt(1, "Trade it for an established top-12 player.", [2, 0, 1]),
      opt(2, "Take the rookie who starts from day one.", [1, -1, 0]),
      opt(3, "Take the best prospect and be patient.", [-1, 1, -1]),
      opt(4, "Trade down for two firsts. More swings.", [-1, 1, 2]),
    ],
  },
  {
    key: "faab",
    prompt: "A starting running back tears his ACL on Sunday. His backup is on waivers, and you have 80% of your FAAB budget.",
    options: [
      opt(1, "Go big. 60% or more, I want him.", [1, 1, 2]),
      opt(2, "A solid bid, around 30%.", [0, 0, 1]),
      opt(3, "A small bid. I won't overpay for a backup.", [0, -1, -1]),
      opt(4, "Skip it. My budget is for later.", [-1, 0, -2]),
    ],
  },
  {
    key: "flexCall",
    prompt: "Sunday morning, one flex spot: a steady receiver who scores about 12 every week, or a deep threat who scores 3 or 30.",
    options: [
      opt(1, "The steady 12. Every single time.", [0, -2, 0]),
      opt(2, "The steady 12, unless I'm a big underdog.", [0, -1, 0]),
      opt(3, "The deep threat, unless I'm a big favorite.", [0, 1, 0]),
      opt(4, "The deep threat. Give me the 30.", [0, 2, 0]),
    ],
  },
  {
    key: "deadline",
    prompt: "Trade deadline. You're 6-6, holding the last playoff spot.",
    options: [
      opt(1, "Buy. Any seed can get hot.", [2, 1, 1]),
      opt(2, "A small move at the edges.", [0, 0, 1]),
      opt(3, "Stand pat and see what happens.", [0, -1, -2]),
      opt(4, "Sell. This team isn't winning it all.", [-2, 0, 1]),
    ],
  },
  {
    key: "titleDream",
    prompt: "Which title would mean the most to you?",
    options: [
      opt(1, "Best record all year, then finishing the job.", [1, -1, 0]),
      opt(2, "Sneaking in as the last seed and getting hot.", [1, 2, 0]),
      opt(3, "Three titles in five years from one long build.", [-2, -1, 0]),
      opt(4, "Winning with a rookie nobody else wanted.", [-1, 1, 0]),
    ],
  },
];

// Each trait's score is turned into -1..1 (its share of the most it can reach), and the manager gets the type whose profile is
// closest. Mixed answers pull every trait toward 0, so for the match each trait is doubled (STRETCH, capped at +-1): a clear lean
// counts. Checked over all 1,048,576 answer sets: Opportunist 31% (a balanced, value-minded manager, the most common), the other
// four 15-20% each; and on typical managers (a contender who buys -> Win-Now, a seller -> Architect, a holder who plays it safe ->
// Steady Hand, a trader with no lean -> Opportunist, an upside chaser -> Gambler).
const STRETCH = 2;
const TRAITS = ["timeline", "risk", "activity"];
const ARCHETYPES = [
  {
    key: "patient_architect",
    label: "The Patient Architect",
    at: [-1, 0, 0.1],
    blurb: "You build for three years from now, not three weeks from now.",
    edge: "You buy players before the league catches on and sell them before it moves on.",
    watch: "Waiting too long. A window you never open is just a rebuild that never ends.",
  },
  {
    key: "steady_hand",
    label: "The Steady Hand",
    at: [0.2, -1, -0.5],
    blurb: "You favor the safe, repeatable outcome over the home run swing.",
    edge: "You rarely lose a week to a dud, and you rarely lose a trade.",
    watch: "Titles usually need a few big swings. Safe can top out at second place.",
  },
  {
    key: "opportunist",
    label: "The Opportunist",
    at: [0, 0, 0.75],
    blurb: "You'll make a move when the value is right, but you're not chasing upside for its own sake.",
    edge: "You read your league's prices better than anyone and buy whatever is on sale.",
    watch: "Moving for value alone. Make sure every trade still points at a title.",
  },
  {
    key: "win_now_aggressor",
    label: "The Win-Now Aggressor",
    at: [1, 0.2, 0.5],
    blurb: "Your window is open, and you're spending everything to keep it that way.",
    edge: "When your team is good, you make sure it's great.",
    watch: "Picks run out. Every future first you trade is one fewer chance to reload.",
  },
  {
    key: "boom_bust_gambler",
    label: "The Boom/Bust Gambler",
    at: [0.1, 1, 0.2],
    blurb: "You'd rather swing for a title than play it safe for a playoff berth.",
    edge: "You own the players who win weeks single-handedly.",
    watch: "Ceilings come with floors. Two duds in a row can sink a whole season.",
  },
];

// How far each trait can go: the largest move any answer makes, added over every question.
const REACH = TRAITS.map((_, i) => GM_ARCHETYPE_QUESTIONS.reduce((sum, q) => sum + Math.max(...q.options.map((o) => Math.abs(o.w[i]))), 0));

// The manager's three traits, each -1..1, from the answers ({ window: 1, ... }). An unanswered question counts as nothing.
export function gmTraits(answers) {
  const total = [0, 0, 0];
  for (const q of GM_ARCHETYPE_QUESTIONS) {
    const o = q.options.find((x) => x.value === Number(answers?.[q.key]));
    if (o) o.w.forEach((v, i) => (total[i] += v));
  }
  return total.map((v, i) => Math.round((v / REACH[i]) * 100) / 100);
}

// A stored archetype key -> its name (the beehiiv sync, scripts/sync-beehiiv.mjs).
export const archetypeLabel = (key) => ARCHETYPES.find((a) => a.key === key)?.label || null;

export function scoreGmArchetype(answers) {
  const t = gmTraits(answers);
  const m = t.map((v) => Math.max(-1, Math.min(1, v * STRETCH)));
  const dist = (p) => p.at.reduce((sum, v, i) => sum + (v - m[i]) ** 2, 0);
  const a = ARCHETYPES.reduce((best, p) => (dist(p) < dist(best) ? p : best));
  return { key: a.key, label: a.label, blurb: a.blurb, edge: a.edge, watch: a.watch, traits: { timeline: t[0], risk: t[1], activity: t[2] } };
}

// The registered insight's compute() -- input is the raw answers map
// ({ window: 2, riskInDraft: 1, ... }). Persists the whole scored result,
// not just the raw answers, so every future reader (a badge, a share
// card, the eventual roster-reconciliation insight) reads one small JSON
// value instead of re-deriving it.
export async function computeGmArchetype(answers) {
  return scoreGmArchetype(answers || {});
}
