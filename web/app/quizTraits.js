// The result's three traits as labelled scales (the newsletter quiz and the My Team quiz). Each trait is -1..1 from
// lib/insights/gmArchetype.js; the marker sits on a line between its two ends.
const SCALES = [
  ["timeline", "Build for later", "Win now"],
  ["risk", "Protect the floor", "Chase the ceiling"],
  ["activity", "Hold", "Make moves"],
];

export default function QuizTraits({ traits }) {
  if (!traits) return null;
  return (
    <div className="qt" aria-label="Your manager traits">
      {SCALES.map(([key, lo, hi]) => {
        const v = Math.max(-1, Math.min(1, Number(traits[key]) || 0));
        return (
          <div key={key} className="qt-row">
            <span className="qt-end">{lo}</span>
            <span className="qt-line" role="img" aria-label={`${lo} to ${hi}: ${Math.round(((v + 1) / 2) * 100)} of 100`}>
              <i style={{ left: `${((v + 1) / 2) * 100}%` }} />
            </span>
            <span className="qt-end qt-hi">{hi}</span>
          </div>
        );
      })}
    </div>
  );
}
