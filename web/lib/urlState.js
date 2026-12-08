// Page state that arrives in a link (founder, Dec 6 2026: "a link reopens exactly that view"). Pages read their first state from the
// server's searchParams (so the server render and the browser agree), then clear it from the address so a refresh starts from the
// default view (Dec 8 2026). Changes made on the page are no longer written back to the address.

// One value from a searchParams object (Next hands an array when a key repeats).
export function strParam(params, key, fallback = "") {
  const v = params?.[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s == null || s === "" ? fallback : String(s);
}

// A list kept as one value joined by `sep` (names can hold commas, so names use "|").
export function listParam(params, key, sep = ",") {
  const s = strParam(params, key);
  return s ? s.split(sep).map((x) => x.trim()).filter(Boolean) : [];
}

// Takes the given keys out of the address without a navigation (founder, Dec 8 2026: a refresh returns a tool to its default state). A link
// still opens the view it names -- the page reads it once on arrival -- and the keys are then dropped, so reloading starts fresh.
export function clearParams(keys) {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    for (const k of keys) url.searchParams.delete(k);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  } catch {
    // nothing to do
  }
}
