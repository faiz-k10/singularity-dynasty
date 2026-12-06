// The opened player's one plain-English line (founder, Dec 6 2026: "Safe floor, low ceiling this week"), read off where his floor and
// ceiling sit against every other player at his position (row.statPct, 0-100) plus his Smash / Tough Spot. Words, not numbers.
import { isBye } from "./bye.js";

const HIGH = 70;
const LOW = 30;

export function weeklyRead(row) {
  if (!row) return null;
  if (isBye(row.opponent)) return "On a bye this week.";
  if (!(row.projection > 0)) return "Listed out this week.";
  const p = row.statPct || {};
  if (p.floor == null || p.ceiling == null) return null;
  const floor = p.floor >= HIGH ? "Safe floor" : p.floor <= LOW ? "Shaky floor" : "Steady floor";
  const ceiling = p.ceiling >= HIGH ? "big ceiling" : p.ceiling <= LOW ? "low ceiling" : "modest ceiling";
  let line = `${floor}, ${ceiling} this week.`;
  if (p.projection >= 90) line += " One of the best plays at his position.";
  else if (p.projection <= 15) line += " A deep-bench play at his position.";
  const call = row.defLean?.call;
  if (call === "SMASH") line += " The matchup helps.";
  else if (call === "AVOID") line += " The matchup hurts.";
  return line;
}
