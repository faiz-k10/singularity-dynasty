// Page state kept in the address bar (founder, Dec 6 2026: "a link reopens exactly that view"). Pages read their first state from the
// server's searchParams (so the server render and the browser agree) and write changes back with history.replaceState -- never a navigation,
// which would re-render the page on the server and drop full screen (see useClientSort).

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

// Writes several keys at once; null / "" / an empty list removes the key. Lists are joined with `sep`.
export function writeParams(values, sep = ",") {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(values)) {
      const list = Array.isArray(v) || v instanceof Set ? [...v] : null;
      if (v == null || v === "" || (list && list.length === 0)) url.searchParams.delete(k);
      else url.searchParams.set(k, list ? list.join(sep) : String(v));
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  } catch {
    // the view still changes on screen
  }
}
