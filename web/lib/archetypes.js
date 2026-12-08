// Player archetypes (role groups for RB/WR/TE) as the site displays them. The groups, and which
// player lands where, come from model/player_archetypes.R (table `player_archetypes`); this file
// only holds the wording shown next to a group. The blurbs are deliberately number-free (the stat
// table has the numbers); they describe each group's profile from the frozen fit in
// model/archetype_model.R -- if that model is ever refit, re-read them against the new groups.

// Below this confidence a player sits on the boundary with his runner-up group, so the panel says so
// instead of presenting the label as clear-cut.
export const ARCHETYPE_NEAR_CONFIDENCE = 0.15;

export const ARCHETYPE_BLURB = {
  // Purely descriptive on purpose: no workload numbers (the stat table beside it has those). One short sentence each (founder, Dec 8 2026).
  // RB
  "Dual-Threat Workhorse": "An every-down back who runs and catches.",
  "Lead Back": "His backfield's main runner, with some catches.",
  "Rotational Rusher": "Shares the backfield, mostly running on early downs.",
  "Receiving Back": "A pass-catching back with few carries.",
  // WR
  "Target Alpha": "His offense's top target.",
  "Outside Starter": "A starting outside receiver who works downfield.",
  "Slot / YAC Receiver": "A short-route receiver who gains after the catch.",
  "Deep-Threat Depth": "A low-volume deep threat.",
  // QB
  "Dual-Threat QB": "A quarterback who adds real rushing to his passing.",
  "Downfield Passer": "A pocket passer who attacks downfield.",
  "Balanced Starter": "A pass-first starter with some mobility.",
  "Pocket Distributor": "A high-volume passer working short to intermediate.",
  // TE
  "Featured Receiving TE": "A tight end at the center of the passing game.",
  "Balanced TE": "A mid-volume tight end used downfield.",
  "Low-Volume TE": "A low-volume tight end in short areas.",
};

// Short forms for the small pill under a comparison card's match % (that column is only ~52px wide).
// The full name is the pill's hover title.
export const ARCHETYPE_SHORT = {
  "Dual-Threat Workhorse": "Dual-Threat",
  "Lead Back": "Lead Back",
  "Rotational Rusher": "Rotational",
  "Receiving Back": "Receiving",
  "Target Alpha": "Target Alpha",
  "Outside Starter": "Outside",
  "Slot / YAC Receiver": "Slot / YAC",
  "Deep-Threat Depth": "Deep Threat",
  "Featured Receiving TE": "Featured TE",
  "Balanced TE": "Balanced TE",
  "Low-Volume TE": "Low-Volume",
  "Dual-Threat QB": "Dual-Threat",
  "Downfield Passer": "Downfield",
  "Balanced Starter": "Balanced",
  "Pocket Distributor": "Pocket",
};

// Colour family of each tag (a CSS class, see .tone-* in globals.css). Role pills have no entry and use the default.
export const TAG_TONE = {
  "Running Hot": "hot",
  "Running Cold": "cold",
  "In Line": "neutral",
  Ascending: "up",
  Prime: "prime",
  "Decline Watch": "warn",
  "Late Career": "late",
  Veteran: "neutral",
  // Season-long labels (lib/seasonLabels.js): mint = his season projection has risen, red = it has fallen
  "League Winner": "win",
  Breakout: "win",
  Riser: "win",
  "Tank Commander": "lose",
  Collapse: "lose",
  Faller: "lose",
  Neutral: "neutral",
  Steady: "neutral",
};

