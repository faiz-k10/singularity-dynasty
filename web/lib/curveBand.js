import { phi, Z10 } from "./normal.js";

// The hover band on the opened player's outcome curve (OutcomeCurveDetail.js, founder Dec 8 2026). Pointing at a height on the
// hump draws a level line across it; its two ends are the scores at that height below and above the median, and the band says how
// likely he is to land between them. The curve is a split normal around the median (the same as lib/winChance.js): the floor is
// its 10th percentile and the ceiling its 90th, so each side holds half the chance and the floor-to-ceiling band is 80%.
// The drawn hump is a raised cosine on each side, height h = 0.5 + 0.5 cos(pi t) at the fraction t of the way from the median
// out to the floor / ceiling, so a height maps back to t, t to the two scores and to the chance.

// h: height as a share of the peak (0 = baseline, 1 = the peak). Returns { t, lo, hi, chance } or null outside the hump.
export function bandAt(h, floor, median, ceiling) {
  if (!(h > 0 && h <= 1)) return null;
  const t = Math.acos(2 * h - 1) / Math.PI; // 0 at the peak, 1 at the floor / ceiling
  const chance = 2 * (phi(Z10 * t) - 0.5);
  return { t, lo: median - t * (median - floor), hi: median + t * (ceiling - median), chance };
}
