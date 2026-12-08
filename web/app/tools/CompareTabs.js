"use client";

import { useState } from "react";
import PanelTabs from "../PanelTabs";

// Two (or more) views of one comparison behind a tab switch: tabs = [{ key, label, node }]. Only the open tab is mounted. One toolbar row:
// the view switch on the left, `extra` (the Share buttons) grouped at the right end (founder, Dec 8 2026).
export default function CompareTabs({ tabs, extra = null }) {
  const [key, setKey] = useState(tabs[0].key);
  const open = tabs.find((t) => t.key === key) || tabs[0];
  return (
    <div className="compare-tabbed">
      <div className="compare-tabs" data-noshot>
        <PanelTabs tabs={tabs.map((t) => [t.key, t.label])} value={open.key} onChange={setKey} label="Comparison view" />
        {extra && <div className="compare-actions">{extra}</div>}
      </div>
      {open.node}
    </div>
  );
}
