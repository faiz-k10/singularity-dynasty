import { useId } from "react";
import { MARK_DISC, MARK_SPIRAL, MARK_BALL, MARK_CENTER_BALL, MARK_DS, MARK_DISC_DS, MARK_STROKE } from "@/lib/brandMark";

// The logo as INLINE svg (Nov 10 2026: drawn as CSS mask images it was rasterised at a low resolution and looked blurry; inline svg stays sharp
// at any size and screen density). Geometry from lib/brandMark.js. Colours come from CSS: the disc is `--mark-disc` (the page's text colour by
// default), the line and its football `--mark-accent` (ember on the light theme, cobalt on the dark). The football in the disc (its laces are the
// letters DS) and the small ball's laces are CUT OUT with masks, so they show whatever is behind the logo. Each copy has its OWN mask ids
// (useId): with shared ids every copy used the first one in the document, and when that first copy was hidden the mask was ignored -- The
// Observatory's exported picture showed the logo as a solid square with a ring (founder, Nov 29 2026).
// `initials`: the alternate logo (the "-ds" brand files) with just the letters DS, upright and large, cut out of the disc instead of the football.
// `plain`: the unmarked logo -- a solid disc, nothing cut out of it (the spiral and its small football stay).
export default function BrandMark({ className = "ring", initials = false, plain = false, ...svgProps }) { // svgProps: e.g. width / height when the mark is nested inside another svg (CSS sizing does not apply to a nested svg)
  const { cx, cy, r } = MARK_DISC;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const discId = `sd-mark-disc-${uid}`, lineId = `sd-mark-line-${uid}`;
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden="true" focusable="false" {...svgProps}>
      <defs>
        <mask id={discId} maskUnits="userSpaceOnUse" x="0" y="0" width="40" height="40">
          <circle cx={cx} cy={cy} r={r} fill="#fff" />
          {plain ? null : initials ? (
            <path d={MARK_DS} transform={MARK_DISC_DS.transform} fill="#000" />
          ) : (
            <g transform={MARK_CENTER_BALL.transform}>
              <path d={MARK_CENTER_BALL.d} fill="#000" />
              {/* its laces are the letters DS with the seam laid over them, left in the disc's colour */}
              <path d={MARK_DS} transform={MARK_CENTER_BALL.dsTransform} fill="#fff" />
              <path d={MARK_CENTER_BALL.seam} stroke="#fff" strokeWidth={MARK_CENTER_BALL.seamWidth} strokeLinecap="round" fill="none" />
            </g>
          )}
        </mask>
        <mask id={lineId} maskUnits="userSpaceOnUse" x="-2" y="-2" width="44" height="44">
          <rect x="-2" y="-2" width="44" height="44" fill="#fff" />
          <g transform={MARK_BALL.transform}>
            <path d={MARK_BALL.laces} stroke="#000" strokeWidth="0.3" strokeLinecap="round" fill="none" />
          </g>
        </mask>
      </defs>
      <rect width="40" height="40" fill="var(--mark-disc, var(--star))" mask={`url(#${discId})`} />
      <g mask={`url(#${lineId})`} fill="var(--mark-accent)">
        <path d={MARK_SPIRAL} fill="none" stroke="var(--mark-accent)" strokeWidth={MARK_STROKE} strokeLinecap="round" />
        <g transform={MARK_BALL.transform}>
          <path d={MARK_BALL.d} />
        </g>
      </g>
    </svg>
  );
}
