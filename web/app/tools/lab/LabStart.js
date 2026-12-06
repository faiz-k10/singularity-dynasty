"use client";

import { useState, useSyncExternalStore } from "react";

// The Observatory's way in (founder, Dec 6 2026: "it opens as a blank canvas and most people don't know what to ask"): ready-made questions
// that set the view, position and numbers in one click, one-click adds from the viewer's own rosters, and views saved in this browser.

// Each question is a whole state for LabClient's `apply` (view, pos, x, y, m). Keep the keys to metrics every tier can see.
export const QUESTIONS = [
  { q: "Who's getting volume but not points?", s: { view: "scatter", pos: "ALL", x: "avgXfp", y: "fpoe" } },
  { q: "Who's scoring more than his role says?", s: { view: "leaders", pos: "ALL", m: "fpoe" } },
  { q: "Is this week's projection backed by usage?", s: { view: "scatter", pos: "ALL", x: "avgXfp", y: "projection" } },
  { q: "Who's hot over the last three games?", s: { view: "scatter", pos: "ALL", x: "ppg", y: "l3" } },
  { q: "Which receivers own the targets?", s: { view: "leaders", pos: "WR", m: "u_tgt_share" } },
  { q: "Which backs get the goal-line work?", s: { view: "leaders", pos: "RB", m: "u_i5_tpg" } },
  { q: "Which quarterbacks add rushing?", s: { view: "scatter", pos: "QB", x: "u_att_pg", y: "u_rush_ypg" } },
  { q: "Who has the widest range this week?", s: { view: "leaders", pos: "ALL", m: "range" } },
];

const KEY = "sd-lab-views";
const EVENT = "sd-lab-views";
const MAX_SAVED = 12;
let cache = null, cacheRaw = null;
function read() {
  let raw = "[]";
  try { raw = localStorage.getItem(KEY) || "[]"; } catch {}
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try { cache = JSON.parse(raw); if (!Array.isArray(cache)) cache = []; } catch { cache = []; }
  }
  return cache;
}
const EMPTY = [];
function subscribe(cb) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}
function write(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_SAVED))); } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export default function LabStart({ current, apply, open: openFirst, mineNames, picked, onAdd, full }) {
  const saved = useSyncExternalStore(subscribe, read, () => EMPTY);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const pickedSet = new Set(picked.map((p) => p.name));
  const adds = mineNames.filter((n) => !pickedSet.has(n)).slice(0, 10);

  const save = (e) => {
    e.preventDefault();
    const label = name.trim() || `View ${saved.length + 1}`;
    write([{ label, s: current }, ...saved.filter((v) => v.label !== label)]);
    setNaming(false);
    setName("");
  };

  return (
    <div className="lab-start">
      <details className="lab-ask" open={openFirst}>
        <summary className="mono">Start with a question</summary>
        <div className="lab-ask-list">
          {QUESTIONS.map((x) => (
            <button key={x.q} type="button" className="lab-ask-q" onClick={() => apply(x.s)}>{x.q}</button>
          ))}
        </div>
      </details>

      {adds.length > 0 && (
        <div className="lab-quick">
          <span className="lab-field-label">From your teams</span>
          <div className="lab-quick-list">
            {adds.map((n) => (
              <button key={n} type="button" className="lab-quick-add" disabled={full} onClick={() => onAdd(n)} aria-label={`Add ${n}`}>
                + {n}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="lab-saved">
        <span className="lab-field-label">Saved views</span>
        <div className="lab-quick-list">
          {saved.map((v) => (
            <span key={v.label} className="lab-saved-chip">
              <button type="button" onClick={() => apply(v.s)}>{v.label}</button>
              <button type="button" className="lab-chip-x" aria-label={`Delete saved view ${v.label}`} onClick={() => write(saved.filter((x) => x.label !== v.label))}>×</button>
            </span>
          ))}
          {naming ? (
            <form className="lab-saved-form" onSubmit={save}>
              <input className="lab-select" autoFocus maxLength={40} placeholder="Name this view" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name this view" />
              <button type="submit" className="lab-copy">Save</button>
              <button type="button" className="lab-copy" onClick={() => setNaming(false)}>Cancel</button>
            </form>
          ) : (
            <button type="button" className="lab-copy" onClick={() => setNaming(true)}>Save this view</button>
          )}
        </div>
      </div>
    </div>
  );
}
