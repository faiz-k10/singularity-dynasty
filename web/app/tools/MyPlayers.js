"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { joinHref } from "@/lib/joinLink";
import { ownedFor, myPlayerCount } from "@/lib/myPlayers";
import { ACQUIRED_LABEL } from "@/lib/acquisition";

// Shared "personal dimension" pieces for Player Season Simulations and Weekly Projection
// Rankings: one hook that owns the My-players view state, the toggle row, the star next to
// a player's name, and the "you own him" strip inside an opened player.

const byPlayerName = (r) => r.player_name;

// `nameOf`: how a row names its player (the Dynasty Board's rows say `name`); pass a stable function.
// `initial`: { on, league } from the page address; `on: undefined` = turn My players on by itself when the viewer has players in the
// list (founder, Dec 6 2026: signed-in members open on their own players).
export function useMyView(mine, rows, nameOf = byPlayerName, initial = { on: false }) {
  const [onPick, setOn] = useState(initial.on);
  const [league, setLeague] = useState(initial.league || "all");
  const ownedByName = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const o = ownedFor(mine, nameOf(r), league);
      if (o) m.set(nameOf(r), o);
    }
    return m;
  }, [mine, rows, league, nameOf]);
  const total = useMemo(() => myPlayerCount(mine, league), [mine, league]);
  const on = onPick ?? (!!mine?.signedIn && ownedByName.size > 0);
  return { on, setOn, league, setLeague, ownedByName, matched: ownedByName.size, total };
}

// The line under the filter toolbar when the My players view is on ("83 of your 118 players are here").
export function MyPlayersNote({ mine, view, gated }) {
  if (!mine?.signedIn || mine.teams.length === 0 || !view.on) return null;
  const { matched, total } = view;
  return (
    <span className="my-filter-note">
      {matched} of your {total} {total === 1 ? "player is" : "players are"} here
      {gated && matched < total && (
        <>
          {" · "}
          <Link href="/#pricing" prefetch={false}>
            see all
          </Link>
        </>
      )}
    </span>
  );
}

// `compact`: just the All players / My players switch (and the team picker once My players is on), for a toolbar row;
// the count line is MyPlayersNote.
export function MyPlayersFilter({ mine, view, gated, compact }) {
  const here = usePathname();
  if (!mine?.signedIn) {
    return (
      <Link href={joinHref(here)} prefetch={false} className="my-filter-cta">
        ★ Sign in to see your players
      </Link>
    );
  }
  if (mine.teams.length === 0) {
    return (
      <Link href="/my-team" prefetch={false} className="my-filter-cta">
        ★ Add your team to see your players
      </Link>
    );
  }
  const { on, setOn, league, setLeague, matched, total } = view;
  if (compact) {
    return (
      <>
        <div className="tier-toggle my-filter-toggle" role="group" aria-label="Player view">
          <button type="button" className={on ? "" : "active"} aria-pressed={!on} onClick={() => setOn(false)}>
            All players
          </button>
          <button type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => setOn(true)}>
            ★ My players
          </button>
        </div>
        {on && mine.teams.length > 1 && (
          <select className="my-filter-select" value={league} onChange={(e) => setLeague(e.target.value)} aria-label="Which of your teams">
            <option value="all">All Teams</option>
            {mine.teams.map((t, i) => (
              <option key={i} value={String(i)}>
                {t}
              </option>
            ))}
          </select>
        )}
      </>
    );
  }
  return (
    <div className="my-filter">
      <div className="tier-toggle my-filter-toggle" role="group" aria-label="Player view">
        <button type="button" className={on ? "" : "active"} aria-pressed={!on} onClick={() => setOn(false)}>
          All players
        </button>
        <button type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => setOn(true)}>
          ★ My players
        </button>
      </div>
      {mine.teams.length > 1 && (
        <select
          className="my-filter-select"
          value={league}
          onChange={(e) => setLeague(e.target.value)}
          aria-label="Which of your teams"
        >
          <option value="all">All Teams</option>
          {mine.teams.map((t, i) => (
            <option key={i} value={String(i)}>
              {t}
            </option>
          ))}
        </select>
      )}
      <span className="my-filter-note">
        {matched} of your {total} {total === 1 ? "player is" : "players are"} here
        {gated && matched < total && (
          <>
            {" · "}
            <Link href="/#pricing" prefetch={false}>
              see all
            </Link>
          </>
        )}
      </span>
    </div>
  );
}

// How a player of yours is marked in the tables: his name is set in the brand colour (`mineClass`, on the name cell) -- nothing else, no count of teams.
export const mineClass = (owned) => (owned ? " is-mine" : "");

// The opened player's "Your player" panel can hide the viewer's teams (founder, Nov 30 2026: a toggle at its top right, so a screenshot or a
// share picture doesn't show which leagues he is in). Hidden = the panel acts as if no teams were entered. One choice for every opened
// player, remembered in this browser.
const HIDE_KEY = "sd-hide-my-teams";
const HIDE_EVENT = "sd-hide-my-teams";
const readHide = () => { try { return localStorage.getItem(HIDE_KEY) === "1"; } catch { return false; } };
const onHide = (cb) => {
  window.addEventListener(HIDE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(HIDE_EVENT, cb); window.removeEventListener("storage", cb); };
};
export function useHideTeams() {
  const hidden = useSyncExternalStore(onHide, readHide, () => false);
  const setHidden = (v) => {
    try { localStorage.setItem(HIDE_KEY, v ? "1" : "0"); } catch {}
    window.dispatchEvent(new Event(HIDE_EVENT));
  };
  return [hidden, setHidden];
}

// The switch itself; left out of share pictures (data-noshot).
export function TeamsToggle({ hidden, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={!hidden} aria-label="Show my teams" className={`mine-teams-toggle${hidden ? "" : " is-on"}`}
      onClick={() => onChange(!hidden)} data-noshot>
      <span className="mine-teams-toggle-label">Teams</span>
      <span className="mine-teams-toggle-track"><span className="mine-teams-toggle-knob" /></span>
    </button>
  );
}

// The far-right panel's empty state, for a player who is on none of the viewer's saved teams (or a viewer with no
// saved teams / not signed in). `status`: "signedOut" | "noTeams" | "ready".
export function MyEmpty({ status, toggle = null }) {
  const here = usePathname();
  return (
    <div className="mine-strip mine-strip-vertical">
      <div className="mine-panel-head"><span className="weekly-panel-title">Your player</span>{toggle}</div>
      {status === "signedOut" ? (
        <Link href={joinHref(here)} prefetch={false} className="mine-empty-note">Sign in for your team&rsquo;s status</Link>
      ) : status === "noTeams" ? (
        <Link href="/my-team" prefetch={false} className="mine-empty-note">Add your team to check on this player&rsquo;s status</Link>
      ) : (
        <span className="mine-empty-note">Not on any of your teams</span>
      )}
    </div>
  );
}

export function MyStrip({ owned, vertical = false, toggle = null }) {
  if (!owned) return null;
  return (
    <div className={`mine-strip${vertical ? " mine-strip-vertical" : ""}`}>
      {/* Vertical (the opened-player panel, a fixed size) heads itself like every other panel there (dash + dim title); the leagues scroll under it. */}
      {vertical
        ? <div className="mine-panel-head"><span className="weekly-panel-title">Your player</span>{toggle}</div>
        : <span className="mine-strip-star">★ Your player</span>}
      <div className={vertical ? "mine-strip-list" : "mine-strip-leagues"}>
        {owned.leagues.map((l, i) => (
          <div key={i} className="mine-strip-row">
            <span className="mine-strip-chip">
              <span className="mine-strip-league">{l.label}</span>
            </span>
            {/* How he got onto this team, to the right of the league box (shown once a refresh has looked it up). */}
            {l.how && <span className="mine-strip-how">{ACQUIRED_LABEL[l.how]}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
