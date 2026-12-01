"use client";

import { useState } from "react";

// Segment colors by bucket key -- theme tokens, so they flip in light mode. Board tabs: good = blue, bad = red, middle = steel, stepped
// down from the best bucket; a badge uses its own badge colour; LOCKED is a grey hatch.
const up = (n) => `color-mix(in srgb, var(--up) ${n}%, var(--void-panel-2))`;
const down = (n) => `color-mix(in srgb, var(--down) ${n}%, var(--void-panel-2))`;
const COLOR = {
  rising: "var(--neon-blue)", prime: "var(--up)", veteran: "var(--horizon-gold)", aging: "var(--down)",
  qb: "var(--pos-qb)", rb: "var(--pos-rb)", wr: "var(--pos-wr)", te: "var(--pos-te)",
  "dyn:Future Legend": up(100), "dyn:Generational": up(88), "dyn:Hall of Famer": up(76), "dyn:The Franchise": up(64),
  "dyn:Cornerstone": up(52), "dyn:Core": up(40), "dyn:Replacement": "var(--star-dim)",
  "dyn:Depth": down(45), "dyn:Fringe": down(62), "dyn:Taxi Squad": down(80), "dyn:Waiver Wire": down(100),
  "season:leagueWinners": up(100), "season:breakout": up(60), "season:neutral": "var(--star-dim)", "season:collapse": down(60), "season:tankCommander": down(100),
  "badge:rookie": "var(--rookie)", "badge:onFire": "var(--fire)", "badge:onIce": "var(--frost)", "badge:volatile": "var(--icarus)",
  "badge:locked": "var(--eddy)", "badge:solidFloor": "var(--boulder)", "badge:highCeiling": "var(--cloud)", "badge:buyLow": "var(--sprout)",
  "badge:sellHigh": "var(--peak)", "badge:smash": "var(--smash)", "badge:tough": "var(--tough)", "badge:hero": "var(--horizon)",
  "badge:eliteRole": "var(--elite-role)", "badge:elitePlayer": "var(--elite-player)", "badge:plusValue": "var(--plus-value)",
  "badge:minusValue": "var(--minus-value)", "badge:honorable": "var(--scholar)", "badge:conArtist": "var(--menace)",
  locked: "repeating-linear-gradient(45deg, rgba(var(--star-dot-rgb), .45) 0 2px, transparent 2px 5px)",
};

// Tabbed Portfolio Pulse: one stacked bar per lens, each distinct player counted once. Tabs come
// from the portfolio_summary insight (lib/insights/portfolioSummary.js).
export default function PortfolioPulse({ summary }) {
  const tabs = (summary.tabs || []).filter((t) => t.buckets); // a board none of your players are on is left out
  const [active, setActive] = useState(tabs[0]?.key);
  const tab = tabs.find((t) => t.key === active) || tabs[0];
  if (!tab) return null;

  return (
    <div className="po-pulse">
      <div className="po-pulse-head">
        <div className="portfolio-pulse-label">Portfolio Pulse</div>
        <span className="portfolio-pulse-sub">
          {tab.title}
          {tab.unit === "badges"
            ? ` · ${tab.rated} ${tab.rated === 1 ? "badge" : "badges"} across ${tab.players} players`
            : ` · ${tab.rated} of ${tab.total} players`}
          {tab.locked > 0 && ` · ${tab.locked} locked`}
        </span>
        <div className="board-toggle po-pulse-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={t.key === tab.key}
              className={t.key === tab.key ? "active" : ""}
              onClick={() => setActive(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="portfolio-pulse-bar">
        {tab.buckets.map((b) => (
          <div
            key={b.key}
            className="portfolio-pulse-seg"
            // hover shows the real count (founder, Dec 1 2026); app/Tooltip.js draws it in the site style
            title={`${b.label}: ${b.slots} ${b.slots === 1 ? "player" : "players"}`}
            style={{ width: `${b.pct}%`, background: COLOR[b.key] }}
          />
        ))}
      </div>
      <div className="portfolio-pulse-legend">
        {tab.buckets.map((b) => (
          <span key={b.key} className="portfolio-pulse-legend-item">
            <span className="portfolio-pulse-swatch" style={{ background: COLOR[b.key] }} />
            {b.label} <strong>{tab.unit === "badges" || b.key === "locked" ? b.slots : `${b.pct}%`}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}
