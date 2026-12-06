"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { skyTasksToday } from "./skyCreditAction";

// The Night Sky in the header of every page (founder, Dec 6 2026: "show a short today's tasks checklist and your progress in the header on
// every page, not only on its own page"): the link reads "Night Sky 3/8" and opens today's checklist (each task links to where it is done)
// with the way to the next rung of the season ladder. Signed-in members only; it re-reads after a task is credited ("sky-credit", sent by
// DailyLogin / SkyCredit) and when the tab comes back into view.
export const SKY_EVENT = "sky-credit";

// `inline`: the phone menu's version (no hover there): the same checklist laid out open under the link.
export default function SkyTasks({ linkClass, inline = false }) {
  const [t, setT] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => skyTasksToday().then((r) => alive && r && setT(r)).catch(() => {});
    load();
    const onVis = () => document.visibilityState === "visible" && load();
    window.addEventListener(SKY_EVENT, load);
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; window.removeEventListener(SKY_EVENT, load); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  const total = t?.tasks.length || 0;
  if (inline && !t) return <Link href="/account/sky" className={linkClass}>Night Sky</Link>;
  return (
    <div className={inline ? "sky-tasks sky-tasks-inline" : "ehp-pm sky-tasks"}>
      <Link href="/account/sky" className={linkClass} aria-haspopup="true">
        Night Sky
        {t && (
          <span className="sky-tasks-count mono" aria-label={`${t.doneCount} of ${total} tasks done today`}>
            <i style={{ "--p": t.doneCount / (total || 1) }} aria-hidden="true" />
            {t.doneCount}/{total}
          </span>
        )}
      </Link>
      {t && (
        <div className={inline ? "sky-tasks-panel" : "ehp-pm-panel sky-tasks-panel"} role="group" aria-label="Today's Night Sky tasks">
          <p className="sky-tasks-h">Today&rsquo;s stars <span className="mono">{t.doneCount} of {total}</span></p>
          <ul className="sky-tasks-list">
            {t.tasks.map((x) => (
              <li key={x.key} className={x.done ? "is-done" : ""}>
                <span className="sky-tasks-box" aria-hidden="true">{x.done ? "✓" : ""}</span>
                {x.done ? <span>{x.label}</span> : <Link href={x.href}>{x.label}</Link>}
                <span className="sr-only">{x.done ? " (done)" : ""}</span>
              </li>
            ))}
          </ul>
          <div className="sky-tasks-prog">
            <div className="sky-tasks-prog-line mono">
              <span>{t.title} · {t.points.toLocaleString()} pts</span>
              {t.next && <span>next at {t.next.at.toLocaleString()}</span>}
            </div>
            <div className="sky-tasks-bar" aria-hidden="true"><i style={{ width: `${Math.round(t.toNext * 100)}%` }} /></div>
            {t.next && <p className="sky-tasks-next">{t.next.reward}</p>}
          </div>
          <Link className="ehp-nl-go" href="/account/sky">
            {t.waiting > 0 ? `${t.waiting} find${t.waiting === 1 ? "" : "s"} waiting in your telescope →` : "Open your Night Sky →"}
          </Link>
        </div>
      )}
    </div>
  );
}
