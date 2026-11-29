// Start / sit between two players: his weekly median projection, nothing added (founder, Nov 29 2026: "do not include the smash spot weight in
// the lineup decisions ... just like the number is not added on in the weekly projections"). A Smash / Tough Spot is still SHOWN beside a
// name as its badge; it no longer moves the decision. (Oct 24 2026 - Nov 29 2026 the full Smash / Tough effect was added: it picked the
// higher scorer more often in the start / sit backtest, but it is not part of the published projection, and a flat team-level effect
// over-boosted low-volume players -- e.g. a WR3 with an 8.0 median plus +4.1 against Tennessee.) Used by My Team's lineup advice and the
// start / sit share card. Pure; tested in test/shareCards.test.mjs.

export const startValue = (median) => (typeof median === "number" && Number.isFinite(median) ? median : null);

// a, b: { projection }. Returns { pick: "a" | "b" | null, gain }: null when it is closer than 0.1 points (a coin flip, said as such) or a
// value is missing.
export function pickStart(a, b) {
  const va = startValue(a?.projection);
  const vb = startValue(b?.projection);
  if (va == null || vb == null) return { pick: null, gain: 0 };
  const gain = Math.round(Math.abs(va - vb) * 10) / 10;
  if (gain < 0.1) return { pick: null, gain: 0 };
  return { pick: va > vb ? "a" : "b", gain };
}
