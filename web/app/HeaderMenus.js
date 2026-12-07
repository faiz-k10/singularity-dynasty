"use client";

import Link from "next/link";
import { useState } from "react";
import { startCheckout } from "@/lib/startCheckout";

// The Plans and Newsletter dropdowns, shared by the landing page's bar (EventHorizon.js) and the site header on every other page
// (SiteHeader.js), so both bars behave the same (founder, Nov 10 2026). Styled by the `.ehp-pm*` rules in globals.css.
// What each plan includes (founder, Nov 22 2026; the reasoning is in CLAUDE.md "Tier packaging"). Listed dearest first so $84 reads as the
// sensible middle beside $240; Explorer is marked Most popular. `feats` lists only features that are live, each plan "plus" the one below.
export const PLANS = [
  {
    id: "singularity", name: "Singularity", r: 76, say: "Step into the void with the best cutting-edge tools on the market.", month: 30, year: 20, tag: ["Founding price", "First 15 only"], // one line each, so the box hugs the text (a wrapped line kept the box full width)
    plus: "Everything in Explorer, plus",
    feats: [
      "Unlimited leagues, all live on the Game Board",
      "Season Simulations for every player, with pace, shapes and comparisons",
      "The full Observatory, simulation numbers included",
      "Compare 4 players at once",
      "Your founding price, locked while you stay",
      "Bonus prospect data",
      "Priority Discord",
    ],
  },
  {
    id: "explorer", name: "Explorer", r: 150, say: "Immerse yourself with all the tools you need to dominate your leagues.", month: 12, year: 7, tag: "Most popular",
    plus: "Everything in Stargazer, plus",
    feats: [
      "Up to 10 leagues, all live on the Game Board",
      "Every player in the Weekly Projection Rankings and the full Dynasty Board",
      "Start / sit swaps and playoff odds in every league",
      "Your exposure across leagues, plus desktop alerts",
      "Compare 3 players at once",
      "Prospect deep dives",
    ],
  },
  {
    id: "stargazer", name: "Stargazer", r: 230, say: "A peek at what the Singularity universe has to offer.", month: 0, year: 0,
    feats: [
      "1 league, live on the Game Board with lineup alerts",
      "Top 50 weekly rankings, top 20 Dynasty Board, top 10 Season Simulations",
      "Top 5 prospects at each position",
      "The Night Sky and share cards",
      "14 days of Explorer free when you join, no card needed",
    ],
  },
];

// The header's Newsletter link (founder, Nov 16 2026: the sign-up is now the Dynasty Manager quiz): the dropdown says what it is and
// leads to /newsletter, where the quiz is (four questions are too much for a hover menu that closes when the pointer leaves).
export function HeaderLetter() {
  return (
    <div className="ehp-pm ehp-nl">
      <Link href="/newsletter" aria-haspopup="true">Newsletter</Link>
      <div className="ehp-pm-panel" role="group" aria-label="Newsletter">
        <p className="ehp-nl-h">What kind of dynasty manager are you?</p>
        <p>Four questions, one minute. Get your answer and the Singularity Drive Newsletter to go beyond the data!</p>
        <Link className="ehp-nl-go" href="/newsletter">Take the quiz →</Link>
      </div>
    </div>
  );
}

export function HeaderPlans() {
  const [yearly, setYearly] = useState(true);
  const [busy, setBusy] = useState(null);
  async function choose(id) {
    setBusy(id);
    try {
      await startCheckout(id, yearly ? "annual" : "monthly");
    } catch (err) {
      alert(err?.message && err.message !== "Checkout failed" ? err.message : "Something went wrong starting checkout. Please try again.");
      setBusy(null);
    }
  }
  return (
    <div className="ehp-pm">
      <Link href="/#pricing" aria-haspopup="true">Plans</Link>
      <div className="ehp-pm-panel" role="group" aria-label="Plans">
        <div className="ehp-pm-bill" role="group" aria-label="Billing">
          <button type="button" className={yearly ? "" : "on"} onClick={() => setYearly(false)} aria-pressed={!yearly}>Monthly</button>
          <button type="button" className={yearly ? "on" : ""} onClick={() => setYearly(true)} aria-pressed={yearly}>Yearly</button>
        </div>
        {PLANS.map((p) => (
          <div key={p.id} className={`ehp-pm-row${p.id === "explorer" ? " is-pick" : ""}`}>
            <b>{p.name}</b>
            <em>{p.month ? `$${yearly ? p.year : p.month} / mo` : "Free"}</em>
            <button type="button" onClick={() => choose(p.id)} disabled={busy === p.id}>{busy === p.id ? "…" : p.month ? "Choose →" : "Start →"}</button>
          </div>
        ))}
        <p>{yearly ? "Billed yearly · " : ""}14-day refund, cancel any time.</p>
      </div>
    </div>
  );
}

