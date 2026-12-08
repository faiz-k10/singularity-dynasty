// The player's season so far (lib/seasonLine.js) across the top of the Season Simulations Percentile panel, over a
// hairline: Games, then the SAME stats as the bars under it, in their order (`stats` = [key, label] from the panel).
// Follows the week bar (the line is through the week shown). Nothing when he has no games by then.
export default function SeasonLineStrip({ line, stats, week }) {
  if (!line || !stats?.length) return null;
  const cells = [["games", "Games"], ...stats];
  const fmt = (k, v) => (v == null ? "—" : k === "target_share" ? `${v.toFixed(1)}%` : Math.round(v).toLocaleString("en-US"));
  return (
    <div className="pctile-line">
      <span className="pctile-line-title">Season so far · through W{week}</span>
      <div className="pctile-line-cells" style={{ "--n": cells.length }}>
        {cells.map(([k, label]) => (
          <div key={k} className="pctile-line-cell">
            <span className="pctile-line-val">{fmt(k, line[k])}</span>
            <span className="pctile-line-lbl">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
