"use client";

import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import PositionBadge from "../PositionBadge";
import TeamBadge from "../TeamBadge";
import DynastyProfile from "./DynastyProfile";
import DynastyOrbit from "./DynastyOrbit";
import { FORMATS, MODES, MOVE_MIN, viewBoard } from "@/lib/dynastyBoard";
import { normalizePlayerName } from "@/lib/portfolio";
import { listParam, strParam, writeParams } from "@/lib/urlState";
import { MyPlayersFilter, MyPlayersNote, mineClass, useMyView } from "../MyPlayers";

const nameOfRow = (r) => r.name;

// the two context columns: short words, the full sentence for screen readers

const POSITIONS = ["QB", "RB", "WR", "TE"];

// 2D spread or 3D accretion map, remembered in this browser (read like My Team's remembered username: no setState in an effect)
const ORBIT_KEY = "dyb.orbit";
function readOrbit() {
  try { return localStorage.getItem(ORBIT_KEY) === "1"; } catch { return false; }
}
function subscribeOrbit(fn) {
  window.addEventListener(ORBIT_KEY, fn);
  return () => window.removeEventListener(ORBIT_KEY, fn);
}
function setOrbitView(on) {
  try { localStorage.setItem(ORBIT_KEY, on ? "1" : "0"); } catch {}
  window.dispatchEvent(new Event(ORBIT_KEY));
}

// One toggle: a recessed track of buttons, the picked one lit (the site's .board-toggle look).
function Toggle({ label, value, options, onChange }) {
  return (
    <div className="board-toggle dr-toggle" role="group" aria-label={label}>
      {options.map(([key, text]) => (
        <button key={key} type="button" className={value === key ? "active" : ""} aria-pressed={value === key} onClick={() => onChange(key)}>
          {text}
        </button>
      ))}
    </div>
  );
}

// The whole view on one axis (the "spread"): every player a mark at his score, stacked where scores are close, the tiers as
// alternating bands behind them and the groups as brackets under the axis. Click a mark to open that player.
// One row of labels for a row of brackets ([leftPct, rightPct] each), laid out after they render so none overlap: a label starts
// at its bracket (align "start") or is centred on it, then a pass left to right pushes each past the one before and a pass right
// to left pulls any that ran off the right edge back. If that still runs off the left edge, the text shrinks step by step (never
// below `minPx`); if it still doesn't fit and `twoRows`, alternate labels drop to a second line (phones). Returns
// { left: [px], row: [0 | 1] } (null until measured). Re-runs when the view changes (`key`) or the row resizes.
function useLabelRow(ref, spans, key, { align, gap, minPx = 6, twoRows = false }) {
  const [out, setOut] = useState(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const place = () => {
      const W = box.clientWidth, els = [...box.children];
      if (!W || els.length !== spans.length) return;
      const order = spans.map((_, i) => i).sort((i, j) => spans[i][0] - spans[j][0]);
      const lay = (idx, w, g) => {
        const left = [];
        let edge = -Infinity;
        for (const i of idx) {
          const a = (spans[i][0] / 100) * W, b = (spans[i][1] / 100) * W;
          left[i] = Math.max(align === "start" && b - a >= w[i] ? a : (a + b) / 2 - w[i] / 2, edge + g, 0);
          edge = left[i] + w[i];
        }
        let limit = W;
        for (const i of [...idx].reverse()) { left[i] = Math.min(left[i], limit - w[i]); limit = left[i] - g; }
        return { left, fits: idx.every((i) => left[i] >= -0.5) };
      };
      box.style.fontSize = "";
      let px = parseFloat(getComputedStyle(box).fontSize), g = gap, res;
      for (;;) {
        const w = els.map((e) => e.offsetWidth);
        res = lay(order, w, g);
        if (res.fits || px <= minPx) { res.w = w; break; }
        g = Math.min(gap, 2);
        px = Math.max(minPx, px * 0.93);
        box.style.fontSize = `${px}px`;
      }
      const row = spans.map(() => 0);
      if (!res.fits && twoRows) {
        const left = [];
        for (const r of [0, 1]) {
          const idx = order.filter((_, k) => k % 2 === r);
          const part = lay(idx, res.w, g);
          idx.forEach((i) => { left[i] = part.left[i]; row[i] = r; });
        }
        res.left = left;
      }
      setOut({ left: res.left, row });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box);
    return () => ro.disconnect();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return out;
}

function Spread(props) {
  return props.L.length ? <SpreadPlot {...props} /> : null;
}
function SpreadPlot({ L, tiers, groups, openId, onPick, mineIds }) {
  const lo = Math.floor(Math.min(...L.map((p) => p.score)) * 2) / 2, hi = Math.ceil(Math.max(...L.map((p) => p.score)) * 2) / 2;
  const x = (v) => ((v - lo) / (hi - lo || 1)) * 100;
  const stack = new Map();
  const marks = L.map((p) => {
    const bin = Math.round(p.score * 10);
    const k = stack.get(bin) || 0;
    stack.set(bin, k + 1);
    return { p, k };
  });
  // the chart is always MAX_STACK marks tall, in every view (founder, Nov 17 2026: same size); a taller pile is drawn with tighter spacing
  const MAX_STACK = 12;
  const depth = Math.max(...stack.values());
  const step = depth > MAX_STACK ? (MAX_STACK * 6) / depth : 6, shown = MAX_STACK;
  const ticks = [];
  for (let v = Math.ceil(lo); v <= hi; v++) ticks.push(v);
  const span = (a, b) => ({ left: `${x(L[b].score)}%`, width: `${Math.max(0.4, x(L[a].score) - x(L[b].score))}%` });
  // y axis: how many players share a score (marks stack `step` px apart); a few round counts with faint grid lines
  const every = depth <= 6 ? 2 : depth <= 15 ? 5 : 10;
  const yTicks = [];
  for (let c = every; c <= depth; c += every) yTicks.push(c);
  // every tier gets its "T<n>" label above its bracket and every group its name under its bracket, even when the bracket is too
  // narrow to hold it (useLabelRow)
  const tierRef = useRef(null), groupRef = useRef(null);
  const spanPct = (a, b) => [x(L[b].score), x(L[a].score)];
  const viewKey = tiers.map((t) => `${t.a}-${t.b}`).join(",") + "|" + groups.map((g) => `${g.a}-${g.b}`).join(",") + `|${lo}|${hi}`;
  const tierLeft = useLabelRow(tierRef, tiers.map((t) => spanPct(t.a, t.b)), viewKey, { align: "start", gap: 4 });
  const groupLeft = useLabelRow(groupRef, groups.map((g) => spanPct(g.a, g.b)), viewKey, { align: "center", gap: 10, twoRows: true });
  return (
    <div className="dyb-spread" style={{ "--depth": shown }}>
      <div className="dyb-spread-plot">
        <div className="dyb-spread-y" aria-hidden="true">
          {shown >= 7 && <span className="dyb-spread-y-title">Players</span>}
          {yTicks.map((c) => <span key={c} className="dyb-spread-y-tick" style={{ bottom: `${c * step + 2}px` }}>{c}</span>)}
        </div>
        {yTicks.map((c) => <div key={c} className="dyb-spread-grid" style={{ bottom: `${c * step + 2}px` }} aria-hidden="true" />)}
        {tiers.map((t, ti) => <div key={ti} className={`dyb-spread-tier${ti % 2 ? " is-alt" : ""}`} style={span(t.a, t.b)} />)}
        <div className="dyb-spread-tlabels" ref={tierRef} aria-hidden="true">
          {tiers.map((t, ti) => <span key={ti} style={tierLeft ? { left: `${tierLeft.left[ti]}px` } : { visibility: "hidden" }}>T{ti + 1}</span>)}
        </div>
        {marks.map(({ p, k }) => (
          <button
            key={p.id}
            type="button"
            className={`dyb-mark${p.id === openId ? " is-open" : ""}${mineIds?.has(p.id) ? " is-mine" : ""}`}
            style={{ left: `${x(p.score)}%`, bottom: `${k * step + 3}px` }}
            aria-label={`${p.name}, ${p.score.toFixed(1)}`}
            onClick={() => onPick(p.id)}
          />
        ))}
      </div>
      <div className="dyb-spread-axis">
        {ticks.map((v) => <span key={v} style={{ left: `${x(v)}%` }}>{v}</span>)}
      </div>
      <div className={`dyb-spread-groups${groupLeft?.row.some(Boolean) ? " is-two-rows" : ""}`}>
        {groups.map((g, gi) => <div key={gi} style={span(g.a, g.b)} />)}
        <div className="dyb-spread-glabels" ref={groupRef}>
          {groups.map((g, gi) => <span key={gi} style={groupLeft ? { left: `${groupLeft.left[gi]}px`, top: groupLeft.row[gi] ? "1.25em" : 0 } : { visibility: "hidden" }}>{g.name}</span>)}
        </div>
      </div>
    </div>
  );
}

// The same spread stood upright, for the left column beside the 3D map (founder, Nov 28 2026): score runs up the column (the
// board's best at the top, like the 2D axis read right to left), players sharing a score stack sideways, the tiers are bands
// across it with their "T<n>" on brackets to the right, the groups bracketed and named beside those. Marks open the player
// like the 2D ones. Labels are pushed apart vertically (spreadOut) so none overlap; it measures its own height to do that.
function spreadOut(centers, gap, H) {
  const order = centers.map((_, i) => i).sort((a, b) => centers[a] - centers[b]), out = [];
  let edge = -Infinity;
  for (const i of order) { out[i] = Math.max(centers[i], edge + gap); edge = out[i]; }
  let limit = H - gap / 2;
  for (const i of [...order].reverse()) { out[i] = Math.min(out[i], limit); limit = out[i] - gap; }
  return out;
}
function SpreadColumn({ L, tiers, groups, openId, onPick, mineIds }) {
  const plotRef = useRef(null);
  const [box, setBox] = useState({ w: 90, h: 360 });
  useLayoutEffect(() => {
    const el = plotRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth || 90, h: el.clientHeight || 360 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (!L.length) return null;
  const lo = Math.floor(Math.min(...L.map((p) => p.score)) * 2) / 2, hi = Math.ceil(Math.max(...L.map((p) => p.score)) * 2) / 2;
  const y = (v) => ((hi - v) / (hi - lo || 1)) * 100; // % from the top
  const px = (v) => (y(v) / 100) * box.h;
  // a mark is 5px: players closer than ~6px of score share a row and stack sideways
  const bin = 6 / (box.h / (hi - lo || 1));
  const stack = new Map();
  const marks = L.map((p) => {
    const k = Math.round(p.score / bin), n = stack.get(k) || 0;
    stack.set(k, n + 1);
    return { p, n };
  });
  const depth = Math.max(...stack.values());
  const step = Math.min(6, (box.w - 8) / depth);
  const ticks = [];
  const every = box.h / (hi - lo || 1) < 18 ? 2 : 1;
  for (let v = Math.ceil(lo); v <= hi; v++) if ((v - Math.ceil(lo)) % every === 0) ticks.push(v);
  const band = (a, b) => ({ top: `${y(L[a].score)}%`, height: `${Math.max(0.4, y(L[b].score) - y(L[a].score))}%` });
  const tierY = spreadOut(tiers.map((t) => (px(L[t.a].score) + px(L[t.b].score)) / 2), 11, box.h);
  const groupY = spreadOut(groups.map((g) => (px(L[g.a].score) + px(L[g.b].score)) / 2), 12, box.h);
  return (
    <div className="dyb-col" aria-label="Every player on one axis, upright">
      <div className="dyb-col-y" aria-hidden="true">
        {ticks.map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{v}</span>)}
      </div>
      <div className="dyb-col-plot" ref={plotRef}>
        {tiers.map((t, ti) => <div key={ti} className={`dyb-col-tier${ti % 2 ? " is-alt" : ""}`} style={band(t.a, t.b)} />)}
        {marks.map(({ p, n }) => (
          <button
            key={p.id}
            type="button"
            className={`dyb-mark${p.id === openId ? " is-open" : ""}${mineIds?.has(p.id) ? " is-mine" : ""}`}
            style={{ left: `${n * step + 3}px`, top: `calc(${y(p.score)}% - 2.5px)` }}
            aria-label={`${p.name}, ${p.score.toFixed(1)}`}
            onClick={() => onPick(p.id)}
          />
        ))}
      </div>
      <div className="dyb-col-brackets" aria-hidden="true">
        {tiers.map((t, ti) => <i key={ti} style={band(t.a, t.b)} />)}
        {tiers.map((t, ti) => <span key={ti} style={{ top: `${tierY[ti]}px` }}>T{ti + 1}</span>)}
      </div>
      <div className="dyb-col-brackets is-groups" aria-hidden="true">
        {groups.map((g, gi) => <i key={gi} style={band(g.a, g.b)} />)}
        {groups.map((g, gi) => <span key={gi} style={{ top: `${groupY[gi]}px` }}>{g.name}</span>)}
      </div>
    </div>
  );
}

// The dynasty rankings as a board: the spread on top, then the ranked list (group and tier headings between the rows, each
// player's 80% range on one shared axis, his tier's score span shaded behind it) and the picked player's profile beside it.
// Tiers, groups and ties come from lib/dynastyBoard.js.
// the rank, and when it changed over his last driftGames games: up = the new rank in cobalt over an up arrow from the old
// rank (grey); down = the old rank (grey) over a down arrow to the new rank in ember (founder, Nov 21 2026)
function RankCell({ now, was, games }) {
  if (!was || was === now) return <span className="dyb-rank mono">{now}</span>;
  const up = was > now;
  const label = `Rank ${now}, ${up ? "up" : "down"} from ${was} over his last ${games} games`;
  const cur = <b className={`dyb-rk-now is-${up ? "up" : "down"}`}>{now}</b>, old = <i className="dyb-rk-was">{was}</i>;
  return (
    <span className="dyb-rank dyb-rk mono" aria-label={label}>
      {up ? cur : old}
      {/* a solid triangle, the same mark as the key under the list */}
      <svg className={`dyb-rk-arrow is-${up ? "up" : "down"}`} viewBox="0 0 10 8" aria-hidden="true">
        <path d={up ? "M5 0L10 8H0Z" : "M0 0H10L5 8Z"} />
      </svg>
      {up ? old : cur}
    </span>
  );
}

// `params`: the page address. Format, mode, positions, the search, My players and the opened player live there too (founder, Dec 6 2026),
// so a copied link reopens exactly this view: ?fmt=1qb&mode=rebuilder&pos=QB,WR&q=&view=mine&player=<name>.
export default function DynastyBoard({ rows, meta, mine, gated, params }) {
  const [format, setFormat] = useState(() => (FORMATS[strParam(params, "fmt")] ? strParam(params, "fmt") : "sf"));
  const [mode, setMode] = useState(() => (MODES[strParam(params, "mode")] ? strParam(params, "mode") : "contender"));
  // positions work like Weekly Projection Rankings' pills (founder, Nov 22 2026): any combination, none = everyone. Exactly one picked
  // opens that position's own board (position ranks and tiers); two or three show the overall board with the others hidden.
  const [picked, setPicked] = useState(() => listParam(params, "pos").filter((p) => POSITIONS.includes(p)));
  const togglePos = (p) => setPicked((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  const pos = picked.length === 1 ? picked[0] : "ALL";
  const posMask = picked.length > 1 && picked.length < POSITIONS.length ? new Set(picked) : null;
  const [pickedId, setPickedId] = useState(() => {
    const name = strParam(params, "player");
    return (name && rows.find((r) => r.name === name)?.id) || null;
  });
  // the overview as the 2D spread or the 3D accretion map (DynastyOrbit.js); the choice is remembered in this browser
  const orbit = useSyncExternalStore(subscribeOrbit, readOrbit, () => false);
  const [query, setQuery] = useState(() => strParam(params, "q"));
  const listRef = useRef(null);
  // Full screen: just the controls, the list and the profile -- no page header or spread. Escape leaves it; the page doesn't scroll behind it.
  const [theater, setTheater] = useState(false);
  useEffect(() => {
    if (!theater) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => e.key === "Escape" && setTheater(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [theater]);

  // a free viewer is sent each view's top 20 (lib/dynastyData.js); this view shows only its own 20 (its ranks past 20 arrive locked)
  const viewRows = useMemo(() => (gated ? rows.filter((r) => r.ranks?.[`${format}:${mode}`]?.rank) : rows), [rows, gated, format, mode]);
  const { L, groups, tiers, ties } = useMemo(() => {
    return viewBoard(viewRows, { format, mode, pos }); // a position view keeps the all-positions groups
  }, [viewRows, format, mode, pos]);
  // All players / My players, like the other tools: hides rows the way the search does; counted over the board on screen
  const myView = useMyView(mine, L, nameOfRow, { on: strParam(params, "view") === "mine" });
  // the viewer's own players, marked on the list, the spread and the 3D map whatever the view
  const mineIds = useMemo(() => new Set(L.filter((p) => myView.ownedByName.has(p.name)).map((p) => p.id)), [L, myView.ownedByName]);

  // one axis for every row's range: whole numbers from 0, so grid line N is a score of N on every view (founder, Nov 16 2026);
  // a range reaching below zero runs off the left edge rather than squeezing every row
  const lo = 0, hi = L.length ? Math.ceil(Math.max(...L.map((p) => p.hi))) : 1;
  const x = (v) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100))}%`;
  const ticks = []; // labelled every other point when the axis is long; the grid keeps every point
  for (let v = lo; v <= hi; v += hi - lo > 8 ? 2 : 1) ticks.push(v);
  // the name search: rows that don't match are hidden (ranks, groups and tiers stay the board's), a heading shows only above a match
  const q = normalizePlayerName(query);
  // (the same hiding serves the position pills when two or three are picked)
  const myOnly = myView.on ? myView.ownedByName : null;
  const hit = q || posMask || myOnly ? L.map((p) => (!q || normalizePlayerName(p.name).includes(q)) && (!posMask || posMask.has(p.pos)) && (!myOnly || myOnly.has(p.name))) : null;
  const shows = (a, b) => !hit || hit.slice(a, b + 1).includes(true);
  const firstShown = (a, b) => (hit ? a + hit.slice(a, b + 1).indexOf(true) : a);
  // The pane shows the picked player while he is on the list (and matches the search), else the top one shown.
  const open = L.find((p, i) => p.id === pickedId && (!hit || hit[i])) || L.find((_, i) => !hit || hit[i]) || L.find((p) => p.id === pickedId) || L[0] || null;

  const openName = open?.id === pickedId ? open?.name : null;
  useEffect(() => {
    writeParams({
      fmt: format === "sf" ? null : format,
      mode: mode === "contender" ? null : mode,
      pos: picked.length && picked.length < POSITIONS.length ? picked : null,
      q: query.trim(),
      view: myView.on ? "mine" : null,
    });
    writeParams({ player: openName }, "|");
  }, [format, mode, picked, query, myView.on, openName]);

  // picking from the spread brings his row into view inside the list
  const pickAndShow = (id) => {
    setPickedId(id);
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }));
  };

  return (
    <div className={theater ? "dyb-theater" : undefined}>
      <div className="dr-controls">
        <Toggle label="Mode" value={mode} onChange={setMode} options={Object.entries(MODES).map(([k, v]) => [k, v.label])} />
        <Toggle label="League format" value={format} onChange={setFormat} options={Object.entries(FORMATS).map(([k, v]) => [k, v.label])} />
        <div className="rk-positions" role="group" aria-label="Position">
          {POSITIONS.map((p) => (
            <button key={p} type="button" className={picked.includes(p) ? "active" : ""} onClick={() => togglePos(p)} aria-pressed={picked.includes(p)}>
              {p}
            </button>
          ))}
        </div>
        <MyPlayersFilter mine={mine} view={myView} gated={gated} compact />
        <label className="rk-search dyb-search">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="6.5" />
            <path d="m20 20-4.2-4.2" />
          </svg>
          <input type="search" placeholder="Search a player's name…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search players" />
        </label>
        <button type="button" className={`rankings-theater-btn${theater ? " is-on" : ""}`} onClick={() => setTheater((v) => !v)} aria-label={theater ? "Exit full-screen view" : "Expand to full-screen view"}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {theater ? <path d="M9 4v3a2 2 0 0 1-2 2H4M20 9h-3a2 2 0 0 1-2-2V4M4 15h3a2 2 0 0 1 2 2v3M15 20v-3a2 2 0 0 1 2-2h3" /> : <path d="M9 4H6a2 2 0 0 0-2 2v3M20 9V6a2 2 0 0 0-2-2h-3M4 15v3a2 2 0 0 0 2 2h3M15 20h3a2 2 0 0 0 2-2v-3" />}
          </svg>
        </button>
      </div>
      {myView.on && (
        <div className="rk-status">
          <MyPlayersNote mine={mine} view={myView} gated={gated} />
        </div>
      )}

      {!theater && L.length > 0 && (
        <section className={`dyb-overview glass-panel${orbit ? " is-orbit" : ""}`} aria-label="Every player on one axis">
          <div className="dyb-overview-key">
            <div className="dyb-overview-n">{L.length}</div>
            <div className="dyb-overview-l mono">players on the board</div>
            <dl className="dyb-overview-dl mono">
              <dt>Tiers</dt><dd>{tiers.length}</dd>
              <dt>Groups</dt><dd>{groups.length}</dd>
            </dl>
            {/* 3D mode: the upright plot, then the button under it */}
            {orbit && <SpreadColumn L={L} tiers={tiers} groups={groups} openId={open?.id} onPick={pickAndShow} mineIds={mineIds} />}
            <button type="button" className={`dyb-3d-btn${orbit ? " is-on" : ""}`} aria-pressed={orbit} onClick={() => setOrbitView(!orbit)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                {orbit ? <path d="M3 18h18M6 18V9M10 18v-5M14 18V6M18 18v-8" /> : <><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" /><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(-18 12 12)" /><path d="M12 2.5v4M12 17.5v4" /></>}
              </svg>
              <span>{orbit ? "2D axis view" : "3D orbit view"}</span>
            </button>
          </div>
          {orbit
            ? <DynastyOrbit L={L} tiers={tiers} groups={groups} hit={hit} openId={open?.id} onPick={pickAndShow} mineIds={mineIds} />
            : <Spread L={L} tiers={tiers} groups={groups} openId={open?.id} onPick={pickAndShow} mineIds={mineIds} />}
        </section>
      )}

      <div className="dyb-shell">
        <div className="dyb-list glass-panel">
          <div className="dyb-rows" ref={listRef}>
            {/* the header scrolls inside the same box as the rows (pinned to its top), so the axis labels are laid out at exactly the rows' width */}
            <div className="dyb-head">
              <span>Rk</span>
              <span>Player</span>
              <span>Score</span>
              <span className="dyb-axis" style={{ "--n": hi - lo }}>
                {ticks.map((v) => <i key={v} style={{ left: x(v) }}>{v}</i>)}
              </span>
            </div>
            {L.map((p, i) => {
              const ti = tiers.findIndex((t) => i >= t.a && i <= t.b);
              const t = tiers[ti];
              const tie = !hit && ties.find((z) => i >= z.a && i <= z.b && z.b > z.a); // no tie brackets while searching (the tied rows may be hidden)
              const n = t.b - t.a + 1;
              const g = groups[t.g];
              const gn = g ? g.b - g.a + 1 : 0;
              const band = { left: x(L[t.b].score), width: `calc(${x(L[t.a].score)} - ${x(L[t.b].score)})` };
              return (
                <Fragment key={p.id}>
                  {g && i === firstShown(g.a, g.b) && shows(g.a, g.b) && (
                    <div className="dyb-group">
                      <span className="dyb-group-ix mono">{String(t.g + 1).padStart(2, "0")}</span>
                      <b>{g.name}</b>
                      <span className="dyb-group-n mono">{gn} player{gn > 1 ? "s" : ""} · {L[g.b].score.toFixed(1)}–{L[g.a].score.toFixed(1)}</span>
                    </div>
                  )}
                  {i === firstShown(t.a, t.b) && shows(t.a, t.b) && (
                    <div className="dyb-tier">
                      <b>Tier {ti + 1}</b>
                      <span className="mono">
                        {n} player{n > 1 ? "s" : ""}
                        {n > 1 && ` · ${L[t.b].score.toFixed(1)}–${L[t.a].score.toFixed(1)}`}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    data-id={p.id}
                    hidden={hit ? !hit[i] : undefined}
                    className={`dyb-row${open?.id === p.id ? " is-selected" : ""}${mineIds.has(p.id) ? " is-mine" : ""}${tie ? ` is-tie${i === tie.a ? " is-tie-a" : ""}${i === tie.b ? " is-tie-b" : ""}` : ""}`}
                    aria-pressed={open?.id === p.id}
                    onClick={() => setPickedId(p.id)}
                  >
                    <RankCell now={i + 1} was={p.prevRank} games={p.driftGames} />
                    <span className="dyb-who">
                      <span className="dyb-name-line">
                        <TeamBadge team={p.team} />
                        <b className={`dyb-name${mineClass(myView.ownedByName.has(p.name))}`}>{p.name}</b>
                        <PositionBadge position={p.pos} />
                      </span>
                      <span className="dyb-sub mono">
                        {p.age.toFixed(1)} yrs
                      </span>
                    </span>
                    <span className="dyb-score">{p.score.toFixed(1)}</span>
                    <span className="dyb-plot" style={{ "--n": hi - lo }} role="img" aria-label={`80% range ${p.lo.toFixed(1)} to ${p.hi.toFixed(1)}`}>
                      <i className="dyb-band" style={band} />
                      <i className="dyb-ci" style={{ left: x(p.lo), width: `calc(${x(p.hi)} - ${x(p.lo)})` }} />
                      <i className="dyb-pt" style={{ left: x(p.score) }} />
                      {/* his move over the last driftGames games, drawn from where his score was to where it is: cobalt right = up, ember left = down */}
                      {p.move != null && Math.abs(p.move) >= MOVE_MIN && (
                        <i
                          className={`dyb-move is-${p.move > 0 ? "up" : "down"}`}
                          style={{ left: x(Math.min(p.score, p.score - p.move)), width: `calc(${x(Math.max(p.score, p.score - p.move))} - ${x(Math.min(p.score, p.score - p.move))})` }}
                          role="img"
                          aria-label={`Score ${p.move > 0 ? "up" : "down"} ${Math.abs(p.move).toFixed(1)} over his last ${p.driftGames} games`}
                        />
                      )}
                    </span>
                  </button>
                </Fragment>
              );
            })}
            {hit && !hit.includes(true) && <p className="dyb-none mono">{q ? <>No player on this board matches “{query}”.</> : myOnly ? "None of your players are on this board." : "No player on this board."}</p>}
          </div>
          <div className="dyb-key mono">
            <span><i className="dyb-move is-up k-move" /><i className="dyb-move is-down k-move" /> score over his last 9 games: up / down</span>
            <span><b className="dyb-rk-now is-up">▲</b> <b className="dyb-rk-now is-down">▼</b> rank change over his last 9 games: new rank colored, old rank gray</span>
            <span><i className="k-tie" /> ≈ too close to call: the order inside is a coin flip</span>
            {mineIds.size > 0 && <span><i className="k-mine" /> gold ring / edge: one of your players</span>}
          </div>
        </div>
        <div className="dyb-pane">
          {open && <DynastyProfile key={`${open.id}-${format}-${mode}`} player={open} rows={viewRows} L={L} board={{ groups, tiers, ties }} format={format} mode={mode} meta={meta} gated={gated} />}
        </div>
      </div>
    </div>
  );
}
