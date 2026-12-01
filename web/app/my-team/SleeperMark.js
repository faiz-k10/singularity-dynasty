// "Open in Sleeper": our own mark, a box with SL inside and an arrow leaving its top-right corner (founder, Dec 1 2026).
// Replaces Sleeper's mascot logo (their trademark) and the generic open-in-new-window icon. Drawn in currentColor, sized by `size`.
export default function SleeperMark({ size = 18, className = "" }) {
  return (
    <svg className={`sleeper-mark ${className}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {/* the box, open at its top-right corner where the arrow leaves */}
      <path d="M12 3H4.5A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5V12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.5 3H21v5.5M21 3l-6.5 6.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <text x="10.5" y="17.2" textAnchor="middle" className="sleeper-mark-text">SL</text>
    </svg>
  );
}
