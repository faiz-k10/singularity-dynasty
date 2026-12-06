import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { curveGeometry, hump, MARGIN, BASE_Y, X_FLOOR, fmt } from "@/lib/scoreCurve";
import { logoFile } from "@/app/tools/TeamBadge";
import { BYE_LABEL } from "@/lib/bye";
import { fmt1, signed1 } from "@/lib/format";

// Server-only: the share-card PICTURES (next/og -> Satori: flexbox and a subset of CSS, every multi-child box needs display:flex).
// Two sizes from one layout: "wide" 1200 x 630 is what X, Reddit, Discord, Facebook, LinkedIn and Bluesky show for a link; "tall"
// 1080 x 1350 is the Instagram feed shape, for downloading. Colours are the Europa dark theme's tokens (app/globals.css), fonts are the
// site's display and mono faces (TTF copies in assets/og-fonts, OFL), so a card reads as the site.

export const CARD_SCALE = 2;
export const SIZES = { wide: { width: 1200, height: 630 }, tall: { width: 1080, height: 1350 } };
export const sizeOf = (f) => (f === "tall" ? "tall" : "wide");

import { MarkSvg } from "./markSvg";
const C = { void: "#0B0B0B", panel: "#131210", panel2: "#1A1915", rule: "#27251F", star: "#ECE7DC", steel: "#A39E92", mint: "#4C7DF0", red: "#E8643F", ember: "#E8643F", onBrand: "#120804" }; // Event Horizon dark set; since Nov 10 2026 "mint" = GOOD / ceiling (blue -- a blue star is the hot one) and "red" = BAD / floor (ember red); "ember" = the brand accent (the top rule, the eyebrow plate)
// Badge medallion colours, dark theme (globals.css --cape, --fire, ...); Established keeps the old gold.
const BADGE = {
  gold: "#FFC773", silver: "#A0AAB9", rookie: "#BF8A5C", boulder: "#869550", cloud: "#EBADB7", heat: "#FF2400", ice: "#4F8EF7", icarus: "#A78BFA", eddy: "#4ADE80", sprout: "#A3E635",
  peak: "#FACC15", smash: "#FF7A45", tough: "#3DDCFF", honorable: "#2DD4BF", menace: "#E879F9", eliteRole: "#D9648C", elitePlayer: "#7283EE", plusValue: "#DEF994", minusValue: "#8D47F5", ball: "#E6F4F1",
};
export const SPOT = { SMASH: BADGE.smash, AVOID: BADGE.tough };
const DISPLAY = "Big Shoulders";
const MONO = "Martian Mono";

let fontsP = null;
function fonts() {
  const dir = join(process.cwd(), "assets/og-fonts");
  fontsP ??= Promise.all([readFile(join(dir, "BigShoulders-800.ttf")), readFile(join(dir, "MartianMono-400.ttf")), readFile(join(dir, "MartianMono-700.ttf")), readFile(join(dir, "BigShoulders-600.ttf"))])
    .then(([d, m4, m7, d6]) => [
      { name: DISPLAY, data: d, weight: 800, style: "normal" },
      { name: DISPLAY, data: d6, weight: 600, style: "normal" }, // the brand wordmark, as in the landing page's hero bar
      { name: MONO, data: m4, weight: 400, style: "normal" },
      { name: MONO, data: m7, weight: 700, style: "normal" },
    ])
    .catch((e) => {
      fontsP = null;
      throw e;
    });
  return fontsP;
}

const logos = new Map();
export async function teamLogo(team) {
  const file = logoFile(team);
  if (!file) return null;
  if (!logos.has(file)) logos.set(file, readFile(join(process.cwd(), "public/team-logos", `${file}-dark.png`)).then((b) => `data:image/png;base64,${b.toString("base64")}`).catch(() => null));
  return logos.get(file);
}

// A player photo as a data URI (2.5s at most; a card without a photo is fine, a card that never answers is not). The type is read from the
// file itself: Sleeper's thumbnails are PNGs served as image/jpeg, and Satori draws only PNG and JPEG.
export async function photo(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500), next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const type = buf[0] === 0x89 && buf[1] === 0x50 ? "image/png" : buf[0] === 0xff && buf[1] === 0xd8 ? "image/jpeg" : null;
    return type ? `data:${type};base64,${buf.toString("base64")}` : null;
  } catch {
    return null;
  }
}

// What an image request asks for: the size (?f=tall), a download name (?dl=name -> saved as name-tall.png) and the host to print on the card.
export function cardRequest(request) {
  const u = new URL(request.url);
  const dl = (u.searchParams.get("dl") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 60);
  return { f: sizeOf(u.searchParams.get("f")), dl: dl || null, host: request.headers.get("x-forwarded-host") || u.host };
}

// Answers the picture. `cache`: how long the CDN may keep it (a past week never changes; the current one can be republished).
export async function cardImage(node, { f, dl }, { cache = 3600 } = {}) {
  const size = SIZES[sizeOf(f)];
  const headers = { "Cache-Control": `public, max-age=600, s-maxage=${cache}, stale-while-revalidate=86400` };
  if (dl) headers["Content-Disposition"] = `attachment; filename="${dl}-${sizeOf(f)}.png"`;
  // Laid out at the card's own size and drawn at CARD_SCALE x it (2400 x 1260 / 2160 x 2700 pixels), so a shared card is sharp well past
  // 720p (founder, Nov 30 2026: "make sure all export and share images are at the very least 720p").
  const k = CARD_SCALE;
  const scaled = (
    <div style={{ display: "flex", width: size.width * k, height: size.height * k }}>
      <div style={{ display: "flex", width: size.width, height: size.height, transform: `scale(${k})`, transformOrigin: "top left" }}>{node}</div>
    </div>
  );
  return new ImageResponse(scaled, { width: size.width * k, height: size.height * k, fonts: await fonts(), headers });
}


// ---- building blocks -------------------------------------------------------------------------------------------------------------------------

export function Frame({ f, eyebrow, host, tool, children, tight }) {
  const tall = sizeOf(f) === "tall";
  const pad = tall ? 64 : 52;
  // tight: less air above the brand bar and under it (the league card, founder Dec 6 2026: "way too much margin up here")
  const top = tight ? (tall ? 22 : 18) : pad - 14, gap = tight ? (tall ? 20 : 14) : tall ? 40 : 26;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: C.void, color: C.star, fontFamily: MONO, borderTop: `8px solid ${C.ember}`, padding: `${top}px ${pad}px ${pad - 18}px` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {/* the brand lockup (Nov 17 2026): the initials logo + DYNASTY SINGULARITY in the hero bar's style (600, .34em tracking) */}
          <MarkSvg size={tall ? 56 : 50} ink={C.star} ember="#4C7DF0" bg={C.void} bold={1.1} initials />
          <div style={{ display: "flex", marginLeft: 16, fontFamily: DISPLAY, fontWeight: 600, fontSize: tall ? 32 : 28, letterSpacing: (tall ? 32 : 28) * 0.34, textTransform: "uppercase" }}>Dynasty Singularity</div>
        </div>
        {eyebrow && <div style={{ display: "flex", flexShrink: 0, whiteSpace: "nowrap", background: C.ember, color: C.onBrand, fontWeight: 700, fontSize: tall ? (eyebrow.length > 20 ? 15 : 20) : 18, letterSpacing: tall && eyebrow.length > 20 ? 1.5 : 2, padding: "7px 14px", textTransform: "uppercase", marginLeft: 16 }}>{eyebrow}</div>}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, marginTop: gap }}>{children}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${C.rule}`, paddingTop: 14, fontSize: tall ? 19 : 17, color: C.steel, letterSpacing: 1 }}>
        <div style={{ display: "flex" }}>{host}</div>
        <div style={{ display: "flex", textTransform: "uppercase" }}>{tool}</div>
      </div>
    </div>
  );
}

const Label = ({ children, color = C.steel, size = 17, style }) => (
  <div style={{ display: "flex", fontSize: size, letterSpacing: 2, textTransform: "uppercase", color, ...style }}>{children}</div>
);
const Plate = ({ children, color = C.mint, ink = C.onBrand, size = 18 }) => (
  <div style={{ display: "flex", flexShrink: 0, whiteSpace: "nowrap", background: color, color: ink, fontWeight: 700, fontSize: size, padding: "5px 11px", marginRight: 10, letterSpacing: 1 }}>{children}</div>
);
const Hair = ({ children, size = 18, color = C.star }) => (
  <div style={{ display: "flex", border: `2px solid ${C.rule}`, color, fontSize: size, padding: "4px 11px", marginRight: 10, letterSpacing: 1 }}>{children}</div>
);

export function Badges({ badges, max = 4, size = 17 }) {
  const list = (badges || []).slice(0, max);
  if (!list.length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap" }}>
      {list.map((b) => (
        <div key={b.label} style={{ display: "flex", alignItems: "center", border: `2px solid ${C.rule}`, padding: "5px 12px", marginRight: 10, marginBottom: 10, fontSize: size }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, background: BADGE[b.variant] || C.steel, marginRight: 9, display: "flex" }} />
          {b.label}
        </div>
      ))}
    </div>
  );
}

// The outcome curve, as on Weekly Projection Rankings: mint wedge under the floor, the steel hump peaking at the median, red wedge over the
// ceiling (lib/scoreCurve.js geometry), stretched to the card, with floor / median / ceiling written under it in their zone's colour.
const CW = 300;
export function Curve({ floor, median, ceiling, width, height, labels = true, size = 22 }) {
  if (![floor, median, ceiling].every((v) => typeof v === "number" && Number.isFinite(v)) || !(ceiling > floor)) return null;
  const { xPeak, tailY, xCeil } = curveGeometry(floor, median, ceiling, CW);
  const mid = [...hump(xPeak, X_FLOOR).reverse(), ...hump(xPeak, xCeil).slice(1)];
  const middle = `M${fmt(mid[0][0], BASE_Y)} L${mid.map(([x, y]) => fmt(x, y)).join(" L")} L${fmt(mid.at(-1)[0], BASE_Y)} Z`;
  const lo = `M${fmt(X_FLOOR, BASE_Y)} L${fmt(X_FLOOR, tailY)} L${fmt(MARGIN, BASE_Y)} Z`;
  const hi = `M${fmt(xCeil, BASE_Y)} L${fmt(xCeil, tailY)} L${fmt(CW - MARGIN, BASE_Y)} Z`;
  const top = 5;
  const sx = width / CW;
  const at = (x) => Math.round(x * sx);
  // Each number hangs under its point: the floor's left edge, the median's centre, the ceiling's right edge. (No undefined style values:
  // Satori can't read them.)
  const place = (x, align) =>
    align === "start" ? { left: Math.max(0, at(x) - 6) } : align === "end" ? { right: Math.max(0, width - at(x) - 6) } : { left: at(x) - 90, width: 180 };
  const tag = (x, value, word, color, align) => (
    <div style={{ position: "absolute", ...place(x, align), display: "flex", flexDirection: "column", alignItems: align === "start" ? "flex-start" : align === "end" ? "flex-end" : "center" }}>
      <div style={{ display: "flex", fontWeight: 700, fontSize: size + 8, color }}>{fmt1(value)}</div>
      <div style={{ display: "flex", fontSize: size - 6, letterSpacing: 2, color: C.steel }}>{word}</div>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <svg width={width} height={height} viewBox={`0 ${top} ${CW} ${BASE_Y - top + 1}`} preserveAspectRatio="none">
        <path d={lo} fill={C.red} fillOpacity="0.85" />
        <path d={hi} fill={C.mint} fillOpacity="0.85" />
        <path d={middle} fill={C.steel} fillOpacity="0.32" stroke={C.steel} strokeWidth="0.8" />
        <line x1={xPeak} x2={xPeak} y1={7} y2={BASE_Y} stroke={C.star} strokeOpacity="0.5" strokeWidth="0.6" />
        <line x1={MARGIN} x2={CW - MARGIN} y1={BASE_Y} y2={BASE_Y} stroke={C.rule} strokeWidth="1" />
      </svg>
      {labels && (
        <div style={{ display: "flex", position: "relative", height: size * 2 + 22, marginTop: 10 }}>
          {tag(X_FLOOR, floor, "FLOOR", C.red, "start")}
          {tag(xPeak, median, "MEDIAN", C.star, "middle")}
          {tag(xCeil, ceiling, "CEILING", C.mint, "end")}
        </div>
      )}
    </div>
  );
}

function Photo({ src, size }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> from a data URI
  return <img src={src} width={size} height={size} style={{ width: size, height: size, objectFit: "cover", borderRadius: 2, border: `2px solid ${C.rule}`, background: C.panel2 }} alt="" />;
}
function Logo({ src, size }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> from a data URI
  return <img src={src} width={size} height={size} style={{ width: size, height: size }} alt="" />;
}

// A name's font size so it fits `room` px on one line (Big Shoulders 800 capitals run about 0.5em a character), never above `max`.
const nameSize = (name, room, max) => Math.min(max, Math.floor(room / (Math.max(name.length, 4) * 0.5)));

const matchupText = (p) => (p.bye ? BYE_LABEL : p.opponent ? `${p.isHome ? "vs" : "@"} ${p.opponent}` : "");
const spotText = (lean) => (lean ? `${lean.call === "SMASH" ? "SMASH SPOT" : "TOUGH SPOT"} ${signed1(lean.effect)}` : null);
const spotLabel = (lean) => (lean ? (lean.call === "SMASH" ? "SMASH SPOT" : "TOUGH SPOT") : null); // the start / sit card: the badge only, no points (they don't move the pick)

// ---- the cards ---------------------------------------------------------------------------------------------------------------------------------

// One player's week (Weekly Projection Rankings).
export function PlayerCard({ f, host, data, img }) {
  const { player: p, week, season } = data;
  const tall = sizeOf(f) === "tall";
  const name = (
    <div style={{ display: "flex", alignItems: "center" }}>
      <Photo src={img.photo} size={tall ? 150 : 118} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: img.photo ? 24 : 0, maxWidth: tall ? 760 : 470 }}>
        <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: nameSize(p.name, (tall ? 760 : 470) - (img.photo ? (tall ? 174 : 142) : 0), tall ? 92 : 68), lineHeight: 0.95, textTransform: "uppercase", letterSpacing: 1 }}>{p.name}</div>
        <div style={{ display: "flex", alignItems: "center", marginTop: 12, fontSize: tall ? 24 : 20, color: C.steel }}>
          <Logo src={img.logo} size={tall ? 40 : 34} />
          <div style={{ display: "flex", marginLeft: img.logo ? 10 : 0 }}>{`${p.pos} · ${p.team || "FA"} · ${matchupText(p)}`}</div>
        </div>
      </div>
    </div>
  );
  const chips = (
    <div style={{ display: "flex", marginTop: tall ? 30 : 22 }}>
      {p.posLabel && !p.bye && <Plate size={tall ? 22 : 19}>{p.posLabel}</Plate>}
      {p.rank != null && !p.bye && <Hair size={tall ? 22 : 19}>{`#${p.rank} OVERALL`}</Hair>}
      {spotText(p.lean) && <Plate color={SPOT[p.lean.call]} ink={C.void} size={tall ? 22 : 19}>{spotText(p.lean)}</Plate>}
    </div>
  );
  const noRange = p.bye ? "His team is on its bye this week." : p.out ? "Listed out this week." : null;
  const number = (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Label size={tall ? 20 : 17}>{p.played != null ? `Projected · scored ${fmt1(p.played)} so far` : "Projected points"}</Label>
      <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 210 : 150, lineHeight: 0.95, color: noRange ? C.steel : C.mint }}>{noRange ? (p.bye ? "BYE" : "OUT") : fmt1(p.projection)}</div>
    </div>
  );
  const curve = noRange ? (
    <div style={{ display: "flex", fontSize: tall ? 26 : 22, color: C.steel, marginTop: 20 }}>{noRange}</div>
  ) : (
    <Curve floor={p.floor} median={p.projection} ceiling={p.ceiling} width={tall ? 952 : 510} height={tall ? 230 : 150} size={tall ? 26 : 21} />
  );
  return (
    <Frame f={f} host={host} tool="Weekly Projection Rankings" eyebrow={`Week ${week} · ${season}`}>
      {tall ? (
        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
          {name}
          {chips}
          <div style={{ display: "flex", marginTop: 34 }}>
            <Badges badges={p.badges} max={6} size={21} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", marginBottom: 30 }}>
            {number}
            <div style={{ display: "flex", marginTop: 24 }}>{curve}</div>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexGrow: 1 }}>
          <div style={{ display: "flex", flexDirection: "column", width: 500 }}>
            {name}
            {chips}
            <div style={{ display: "flex", marginTop: "auto", marginBottom: 14 }}>
              <Badges badges={p.badges} max={4} />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, marginLeft: 40, borderLeft: `2px solid ${C.rule}`, paddingLeft: 36 }}>
            {number}
            <div style={{ display: "flex", marginTop: 14 }}>{curve}</div>
          </div>
        </div>
      )}
    </Frame>
  );
}

// One player's dynasty value (the Dynasty Board's Rankings tab).
export function DynastyCard({ f, host, data, img }) {
  const { player: p } = data;
  const tall = sizeOf(f) === "tall";
  const big = tall ? 220 : 160;
  const prodPart = Math.max(0, data.weights.prod * p.prod);
  const agePart = Math.max(0, data.weights.age * p.ageValue);
  const tot = prodPart + agePart || 1;
  const barW = tall ? 952 : 510;
  return (
    <Frame f={f} host={host} tool="Dynasty Board" eyebrow={`Dynasty · ${data.format === "Superflex" ? "SF" : data.format} · ${data.mode}`}>
      <div style={{ display: "flex", flexDirection: tall ? "column" : "row", flexGrow: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", width: tall ? "100%" : 500 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <Photo src={img.photo} size={tall ? 150 : 118} />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: img.photo ? 24 : 0, maxWidth: tall ? 760 : 470 }}>
              <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: nameSize(p.name, (tall ? 760 : 470) - (img.photo ? (tall ? 174 : 142) : 0), tall ? 92 : 68), lineHeight: 0.95, textTransform: "uppercase", letterSpacing: 1 }}>{p.name}</div>
              <div style={{ display: "flex", alignItems: "center", marginTop: 12, fontSize: tall ? 24 : 20, color: C.steel }}>
                <Logo src={img.logo} size={tall ? 40 : 34} />
                <div style={{ display: "flex", marginLeft: img.logo ? 10 : 0 }}>{`${p.pos} · ${p.team || "FA"} · ${p.age.toFixed(1)} yrs`}</div>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", marginTop: tall ? 30 : 22 }}>
            <Plate size={tall ? 22 : 19}>{`${p.pos}${p.posRank}`}</Plate>
            <Hair size={tall ? 22 : 19}>{`#${p.rank} OVERALL`}</Hair>
            {p.tier && <Hair size={tall ? 22 : 19} color={C.mint}>{`TIER ${p.tier.n} OF ${p.tier.of}`}</Hair>}
          </div>
          {p.tier?.group && <Label size={tall ? 22 : 18} color={C.mint} style={{ marginTop: 18 }}>{p.tier.group}</Label>}
          <div style={{ display: "flex", marginTop: tall ? 22 : "auto", marginBottom: 14, fontSize: tall ? 22 : 18, color: C.steel }}>{`${fmt1(p.ppg)} PPR points a game, recency-weighted over his last ${Math.min(p.games, 34)} games`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", ...(tall ? { marginTop: "auto", marginBottom: 40 } : { flexGrow: 1, marginLeft: 40, borderLeft: `2px solid ${C.rule}`, paddingLeft: 36 }) }}>
          <Label size={tall ? 20 : 17}>Dynasty score · best on the board = 10</Label>
          <div style={{ display: "flex", alignItems: "flex-end" }}>
            <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: big, lineHeight: 0.95, color: C.mint }}>{p.score.toFixed(1)}</div>
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 22, marginBottom: 22, fontSize: tall ? 22 : 18, color: C.steel }}>
              <div style={{ display: "flex" }}>80% range</div>
              <div style={{ display: "flex", color: C.star, fontWeight: 700 }}>{`${p.lo.toFixed(1)} – ${p.hi.toFixed(1)}`}</div>
            </div>
          </div>
          <Label size={tall ? 20 : 16} style={{ marginTop: tall ? 40 : 24 }}>The recipe</Label>
          <div style={{ display: "flex", width: barW, height: tall ? 30 : 22, marginTop: 10, background: C.panel2 }}>
            <div style={{ display: "flex", width: Math.round((prodPart / tot) * barW), background: C.mint }} />
            <div style={{ display: "flex", flexGrow: 1, background: C.steel }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", width: barW, marginTop: 10, fontSize: tall ? 22 : 17 }}>
            <div style={{ display: "flex", color: C.mint }}>{`Production ${fmt1(p.prod)} × ${data.weights.prod}`}</div>
            <div style={{ display: "flex", color: C.steel }}>{`Age ${fmt1(p.ageValue)} × ${data.weights.age}`}</div>
          </div>
        </div>
      </div>
    </Frame>
  );
}

// Start / sit between two players (Compare Players).
export function StartSitCard({ f, host, data, img }) {
  const { a, b, pick, gain, week, season, neither } = data;
  const tall = sizeOf(f) === "tall";
  const side = (p, im, chosen) => (
    <div style={{ display: "flex", flexDirection: "column", width: tall ? 952 : 500, padding: tall ? 24 : 20, border: `2px solid ${chosen ? C.mint : C.rule}`, background: chosen ? "rgba(45,212,191,0.07)" : C.panel }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <Photo src={im.photo} size={tall ? 92 : 74} />
        <div style={{ display: "flex", flexDirection: "column", marginLeft: im.photo ? 16 : 0, maxWidth: tall ? 760 : 370 }}>
          <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: nameSize(p.name, tall ? 700 : 360, tall ? 54 : 46), lineHeight: 0.95, textTransform: "uppercase" }}>{p.name}</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 8, fontSize: tall ? 19 : 16, color: C.steel }}>
            <Logo src={im.logo} size={tall ? 30 : 26} />
            <div style={{ display: "flex", marginLeft: im.logo ? 8 : 0 }}>{`${p.posLabel || p.pos} · ${matchupText(p)}`}</div>
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", marginTop: tall ? 14 : 16 }}>
        <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 100 : 84, lineHeight: 0.95, color: p.bye || p.out ? C.steel : chosen ? C.mint : C.star }}>{p.bye ? "BYE" : p.out ? "OUT" : fmt1(p.projection)}</div>
        <div style={{ display: "flex", flexDirection: "column", marginLeft: 14, marginBottom: 10 }}>
          {!(p.bye || p.out) && <Label size={tall ? 16 : 13}>Median</Label>}
          {spotLabel(p.lean) && <div style={{ display: "flex", marginTop: 6, fontSize: tall ? 17 : 14, fontWeight: 700, color: SPOT[p.lean.call] }}>{spotLabel(p.lean)}</div>}
        </div>
      </div>
      <div style={{ display: "flex", marginTop: tall ? 22 : 12 }}>
        <Curve floor={p.floor} median={p.projection} ceiling={p.ceiling} width={tall ? 900 : 456} height={tall ? 110 : 70} size={tall ? 20 : 15} />
      </div>
    </div>
  );
  const pA = pick === "a", pB = pick === "b";
  const winner = pA ? a : pB ? b : null;
  return (
    <Frame f={f} host={host} tool="Compare Players" eyebrow={`Start / sit · Week ${week} · ${season}`}>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
        <div style={{ display: "flex", flexDirection: tall ? "column" : "row", justifyContent: "space-between", alignItems: tall ? "center" : "stretch" }}>
          {side(a, img.a, pA)}
          <div style={{ display: "flex", alignItems: "center", fontFamily: DISPLAY, fontSize: tall ? 40 : 36, color: C.steel, margin: tall ? "8px 0" : 0 }}>VS</div>
          {side(b, img.b, pB)}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: "auto", marginBottom: tall ? 26 : 12, background: winner ? C.mint : C.panel2, color: winner ? C.onBrand : C.star, padding: tall ? "20px 26px" : "13px 22px" }}>
          <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 50 : 40, textTransform: "uppercase", letterSpacing: 1 }}>{winner ? `Start ${winner.name}` : neither ? "Neither plays" : "Coin flip"}</div>
          <div style={{ display: "flex", fontSize: tall ? 20 : 16, fontWeight: 700 }}>{winner ? (a.bye || a.out || b.bye || b.out ? "the other isn't playing" : `+${gain.toFixed(1)} projected`) : neither ? "both off this week" : "within 0.1 points"}</div>
        </div>
        <div style={{ display: "flex", fontSize: tall ? 17 : 13, color: C.steel, marginBottom: 6 }}>By median projection, the same number as the weekly rankings. A Smash / Tough Spot is shown, not added.</div>
      </div>
    </Frame>
  );
}

// Last week's track record (/receipts).
export function ReceiptsCard({ f, host, data, verdict }) {
  const tall = sizeOf(f) === "tall";
  const stat = (pct, target, word, color) => (
    <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, borderTop: `4px solid ${color}`, paddingTop: 12, marginRight: 22 }}>
      <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 150 : 92, lineHeight: 0.95, color }}>{`${pct == null ? "—" : pct.toFixed(0)}%`}</div>
      <div style={{ display: "flex", fontSize: tall ? 21 : 17, marginTop: 6 }}>{word}</div>
      <div style={{ display: "flex", fontSize: tall ? 18 : 15, color: C.steel, marginTop: 4 }}>{`aim: ${target}%`}</div>
    </div>
  );
  const spot = (s, call) => {
    if (!s.n) return null;
    const smash = call === "SMASH";
    return (
      <div style={{ display: "flex", alignItems: "center", marginTop: tall ? 18 : 10, fontSize: tall ? 23 : 18 }}>
        <Plate color={SPOT[call]} ink={C.void} size={tall ? 19 : 15}>{smash ? "SMASH SPOTS" : "TOUGH SPOTS"}</Plate>
        <div style={{ display: "flex" }}>{`${s.hits} of ${s.n} ${smash ? "beat" : "fell short of"} their median · ${signed1(s.vsMedian)} pts on average`}</div>
      </div>
    );
  };
  const games = data.ceilingGames.slice(0, tall ? 3 : 2);
  return (
    <Frame f={f} host={host} tool="Track record" eyebrow={`Receipts · Week ${data.week} · ${data.season}`}>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
        <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 66 : 50, lineHeight: 1, textTransform: "uppercase" }}>How our ranges held up</div>
        <div style={{ display: "flex", fontSize: tall ? 21 : 17, color: C.steel, marginTop: 10 }}>{`${data.n} players projected for 5+ points who played · ${verdict}`}</div>
        <div style={{ display: "flex", marginTop: tall ? 44 : 26 }}>
          {stat(data.inside.pct, 80, "landed inside the range", C.steel)}
          {stat(data.over.pct, 10, "beat their ceiling", C.mint)}
          {stat(data.under.pct, 10, "fell under their floor", C.red)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: tall ? 40 : 20 }}>
          {spot(data.smash, "SMASH")}
          {spot(data.tough, "AVOID")}
        </div>
        {!tall && games[0] && (
          <div style={{ display: "flex", marginTop: "auto", marginBottom: 10, fontSize: 17, color: C.steel }}>
            {`Biggest ceiling game: ${games[0].name} · ceiling ${fmt1(games[0].ceiling)} → `}
            <span style={{ color: C.mint, fontWeight: 700, marginLeft: 8 }}>{fmt1(games[0].pts)}</span>
          </div>
        )}
        {tall && games.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", marginBottom: 30 }}>
            <Label size={19}>Biggest ceiling games</Label>
            {games.map((g) => (
              <div key={g.name} style={{ display: "flex", justifyContent: "space-between", fontSize: 23, borderBottom: `2px solid ${C.rule}`, padding: "12px 0" }}>
                <div style={{ display: "flex" }}>{`${g.name} · ${g.pos}`}</div>
                <div style={{ display: "flex", color: C.steel }}>
                  {`ceiling ${fmt1(g.ceiling)} → `}
                  <span style={{ color: C.red, fontWeight: 700, marginLeft: 8 }}>{fmt1(g.pts)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Frame>
  );
}

// This week's Smash Spots and Tough Spots (/smash).
export function SmashCard({ f, host, data }) {
  const tall = sizeOf(f) === "tall";
  const n = tall ? 5 : 4;
  const col = (list, call) => (
    <div style={{ display: "flex", flexDirection: "column", ...(tall ? { flexShrink: 0, marginBottom: 40 } : { flexGrow: 1, flexBasis: 0, marginRight: 30 }) }}>
      <div style={{ display: "flex", alignItems: "center", borderBottom: `4px solid ${SPOT[call]}`, paddingBottom: 8 }}>
        <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 50 : 40, color: SPOT[call], textTransform: "uppercase" }}>{call === "SMASH" ? "Smash Spots" : "Tough Spots"}</div>
      </div>
      {list.length === 0 && <div style={{ display: "flex", fontSize: 18, color: C.steel, marginTop: 14 }}>None this week</div>}
      {list.slice(0, n).map((s) => (
        <div key={`${s.defense}${s.position}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `2px solid ${C.rule}`, padding: tall ? "14px 0" : "9px 0" }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: tall ? 25 : 20, fontWeight: 700 }}>{`${s.offense} ${s.position}s vs ${s.defense}`}</div>
            {s.players.length > 0 && <div style={{ display: "flex", fontSize: tall ? 18 : 14, color: C.steel, marginTop: 3 }}>{s.players.map((p) => p.name).join(" · ")}</div>}
          </div>
          <div style={{ display: "flex", fontFamily: DISPLAY, fontSize: tall ? 44 : 34, color: SPOT[call] }}>{signed1(s.effect)}</div>
        </div>
      ))}
    </div>
  );
  return (
    <Frame f={f} host={host} tool="Weekly Projection Rankings" eyebrow={`Matchups · Week ${data.week} · ${data.season}`}>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
        <div style={{ display: "flex", flexDirection: tall ? "column" : "row", flexGrow: 1 }}>
          {col(data.smash, "SMASH")}
          {col(data.tough, "AVOID")}
        </div>
        <div style={{ display: "flex", fontSize: tall ? 18 : 13, color: C.steel, marginBottom: 6 }}>Defense-vs-position trends, opponent-adjusted, in fantasy points a game vs an average defense. A trend to weigh, not part of the projection.</div>
      </div>
    </Frame>
  );
}

// ---- the league card: the Event Horizon -------------------------------------------------------------------------------------------------------
// Every team in one league on a map: across = NOW (the season simulations' best lineup), up = FUTURE (the Dynasty Board's Rebuilder best lineup),
// the black hole in the corner where both run out. Then the league ranked, and the titles. Data: lib/cardData.js leagueCardData.
const QUAD = { dynasty: ["THE DYNASTY", C.mint], lastRide: ["LAST RIDE", C.star], rising: ["ON THE RISE", C.steel], void: ["THE VOID", C.red] };
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function HorizonMap({ w, h, teams, font }) {
  // One plot box with equal margins; the hole sits on its low-low corner. Every team is a numbered dot (its rank in the table beside the map),
  // so no name label can collide, flip sides or be cut (founder, Dec 6 2026: "spacing and layout consistent and professional").
  const m = Math.round(font * 2.4); // plot margin, every side
  const x0 = m, y0 = h - m, pw = w - 2 * m, ph = h - 2 * m;
  const hole = Math.min(pw, ph) * 0.11;
  const dot = Math.round(font * 1.75);
  const inset = 0.2, room = 1 - inset - 0.13; // keep dots clear of the hole and of the corner labels
  // every team's name sits to the RIGHT of its dot, always, as long as the room to the frame's edge allows (cut with … only past that) (Dec 6 2026, founder: names back "in an elegant and intuitive manner"); the dots
  // use the plot minus a strip on the right, so the longest name still ends inside the frame. Teams have distinct heights (rank-based), so
  // two names can never sit on the same line.
  const nameFont = Math.round(font * 0.8), nameChars = font >= 17 ? 22 : 15, gutter = Math.round(nameChars * nameFont * 0.62 + dot * 0.6);
  const px = (t) => x0 + (inset + room * t.x) * (pw - gutter);
  const py = (t) => y0 - (inset + room * t.y) * ph;
  const midX = px({ x: 0.5 }), midY = py({ y: 0.5 }); // the quadrant lines cross where the league's middle team would sit
  const arc = (r) => `M ${x0 + r} ${y0} A ${r} ${r} 0 0 0 ${x0} ${y0 - r}`;
  const last = teams[teams.length - 1];
  // corner labels: smaller than the team names, tucked into the plot's four outer corners (founder, Dec 6 2026); the backing keeps the dashed
  // lines from striking through. THE VOID sits on the black hole itself, in white with a black halo so the letters that cross the red ring still read.
  const cornerFont = Math.round(font * 0.62), pad = 4;
  const corner = { position: "absolute", display: "flex", fontSize: cornerFont, letterSpacing: 1.5, lineHeight: 1, background: C.panel, padding: "2px 3px" };
  const axisFont = font - 3, axisLabel = { position: "absolute", display: "flex", fontSize: axisFont, letterSpacing: 2, lineHeight: 1, color: C.star }; // white (founder, Dec 6 2026)
  // FUTURE runs up the y axis, a quarter turn counter-clockwise from NOW; its arrow is drawn (a rotated arrow glyph lands in the wrong place)
  const futureW = Math.round("FUTURE".length * (axisFont * 0.62 + 2)) + 2, ax = Math.round(m / 2), arrowTop = y0 - ph + 1, arrowLen = Math.round(axisFont * 1.1);
  return (
    <div style={{ display: "flex", position: "relative", width: w, height: h, background: C.panel, border: `2px solid ${C.rule}` }}>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", left: 0, top: 0 }}>
        <defs><clipPath id="hz-frame"><rect x="0" y="0" width={w - 4} height={h - 4} /></clipPath></defs>
        <g clipPath="url(#hz-frame)">
        {[1.0, 0.75, 0.5, 0.28].map((k, i) => <path key={k} d={arc(Math.min(pw, ph) * k)} fill="none" stroke={C.red} strokeOpacity={0.12 + i * 0.07} strokeWidth={1 + i * 0.5} />)}
        <line x1={midX} y1={y0} x2={midX} y2={y0 - ph} stroke={C.steel} strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="7 5" />
        <line x1={x0} y1={midY} x2={x0 + pw} y2={midY} stroke={C.steel} strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="7 5" />
        <line x1={x0} y1={y0} x2={x0 + pw} y2={y0} stroke={C.star} strokeOpacity="0.9" strokeWidth="2" />
        <line x1={x0} y1={y0} x2={x0} y2={y0 - ph} stroke={C.star} strokeOpacity="0.9" strokeWidth="2" />
        <circle cx={x0} cy={y0} r={hole * 1.9} fill={C.red} fillOpacity="0.12" />
        <circle cx={x0} cy={y0} r={hole * 1.25} fill="none" stroke={C.red} strokeWidth="3" />
        <circle cx={x0} cy={y0} r={hole} fill="#000" />
        </g>
        <path d={`M ${ax} ${arrowTop + arrowLen} L ${ax} ${arrowTop} M ${ax - 4} ${arrowTop + 5} L ${ax} ${arrowTop} L ${ax + 4} ${arrowTop + 5}`} fill="none" stroke={C.star} strokeWidth="1.5" />
      </svg>
      <div style={{ ...corner, left: x0 + pad, top: y0 - ph + pad, color: C.steel }}>ON THE RISE</div>
      <div style={{ ...corner, right: w - x0 - pw + pad, top: y0 - ph + pad, color: C.mint }}>THE DYNASTY</div>
      <div style={{ ...corner, left: x0 + pad, bottom: h - y0 + pad + 2, background: "transparent", color: C.star, fontWeight: 700, textShadow: "0 0 2px #000, 0 0 3px #000, 0 0 5px #000, 1px 1px 0 #000, -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000" }}>THE VOID</div>
      <div style={{ ...corner, right: w - x0 - pw + pad, bottom: h - y0 + pad + 2, color: C.star }}>LAST RIDE</div>
      <div style={{ ...axisLabel, right: w - x0 - pw, bottom: Math.round((m - axisFont) / 2) }}>NOW →</div>
      <div style={{ ...axisLabel, justifyContent: "center", width: futureW, height: axisFont, left: Math.round(ax - futureW / 2), top: Math.round(arrowTop + arrowLen + 6 + futureW / 2 - axisFont / 2), transform: "rotate(-90deg)" }}>FUTURE</div>
      {/* names first, so a dot always sits on top of a neighbour's name backing */}
      {teams.map((t) => (
        <div key={`n${t.id}`} style={{ position: "absolute", display: "flex", left: px(t) + dot / 2 + Math.round(dot * 0.35) - 4, top: py(t) - nameFont * 0.62 - 2, fontSize: nameFont, lineHeight: 1, whiteSpace: "nowrap", background: C.panel, padding: "2px 4px", color: t === last ? C.red : C.star, fontWeight: t === last ? 700 : 400 }}>
          {cut(t.name, Math.max(nameChars, Math.floor((w - 10 - (px(t) + dot / 2 + Math.round(dot * 0.35))) / (nameFont * 0.64))))}
        </div>
      ))}
      {teams.map((t) => {
        const [, color] = QUAD[t.quadrant];
        const me = t === last;
        return (
          <div key={t.id} style={{ position: "absolute", display: "flex", alignItems: "center", justifyContent: "center", left: px(t) - dot / 2, top: py(t) - dot / 2, width: dot, height: dot, borderRadius: dot, background: color, border: `2px solid ${me ? C.star : C.void}`, color: color === C.star || color === C.steel ? C.void : C.onBrand, fontSize: Math.round(dot * 0.5), fontWeight: 700 }}>
            {t.rank}
          </div>
        );
      })}
    </div>
  );
}

// The verdicts: one call-out per team, in the map's numbering, with the receipt (lib/leagueCard.js assignVerdicts).
const TONE = { good: C.mint, bad: C.red, plain: C.star };
function VerdictTable({ teams, width, height, tall }) {
  const n = teams.length;
  const head = tall ? 30 : 24;
  const rowH = Math.max(22, Math.min(tall ? 64 : 36, Math.floor((height - head) / n)));
  const font = Math.min(tall ? 22 : 16, Math.floor(rowH * (tall ? 0.36 : 0.55)));
  const rankW = tall ? 46 : 32, teamW = tall ? 330 : 200, labelW = tall ? 250 : 168;
  const col = (w, extra) => ({ display: "flex", width: w, flexShrink: 0, ...extra });
  const two = tall; // the tall card has room for the whole receipt under the verdict
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      <div style={{ display: "flex", alignItems: "center", height: head, fontSize: tall ? 15 : 13, letterSpacing: 2, color: C.steel, borderBottom: `2px solid ${C.rule}` }}>
        <div style={col(rankW)}>#</div>
        <div style={col(teamW)}>TEAM</div>
        <div style={{ display: "flex" }}>THE VERDICT</div>
      </div>
      {teams.map((t, i) => {
        const v = t.verdict, color = TONE[v.tone];
        const isLast = i === n - 1;
        return (
          <div key={t.id} style={{ display: "flex", alignItems: "center", height: rowH, borderBottom: `1px solid ${C.rule}`, background: isLast ? "rgba(232,100,63,0.12)" : "transparent" }}>
            <div style={col(rankW, { fontSize: font, color: QUAD[t.quadrant][1], fontWeight: 700 })}>{t.rank}</div>
            <div style={col(teamW, { fontFamily: DISPLAY, fontWeight: 800, fontSize: font + (tall ? 5 : 2), lineHeight: 1, whiteSpace: "nowrap", overflow: "hidden", textTransform: "uppercase", letterSpacing: 1, color: isLast ? C.red : C.star })}>{cut(t.name, Math.floor((teamW - 12) / ((font + (tall ? 5 : 2)) * 0.5)))}</div>
            {two ? (
              <div style={{ display: "flex", flexDirection: "column", flexGrow: 1 }}>
                <div style={{ display: "flex", fontWeight: 700, fontSize: font, letterSpacing: 2, textTransform: "uppercase", color }}>{v.label}</div>
                <div style={{ display: "flex", fontSize: font - 5, color: C.steel, marginTop: 4 }}>{v.text}</div>
              </div>
            ) : (
              <>
                <div style={col(labelW, { fontWeight: 700, fontSize: font - 2, letterSpacing: 1.5, textTransform: "uppercase", color, whiteSpace: "nowrap" })}>{v.label}</div>
                <div style={col(width - rankW - teamW - labelW, { fontSize: font - 5, lineHeight: 1.15, color: C.steel, paddingLeft: 6 })}>{v.short}</div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function LeagueCard({ f, host, data }) {
  const tall = sizeOf(f) === "tall";
  const { league: L, teams } = data;
  const last = teams[teams.length - 1];
  const titleSize = nameSize(L.name, tall ? 950 : 640, tall ? 76 : 48);
  const sub = `${L.format} · ${L.teams} teams${data.simWeek ? ` · through week ${data.simWeek.week - 1}` : ""}`;
  const headline = (
    <div style={{ display: "flex", flexWrap: "wrap", fontSize: tall ? 26 : 19, marginTop: tall ? 14 : 8 }}>
      <div style={{ display: "flex", color: C.red, fontWeight: 700 }}>{last.name}</div>
      <div style={{ display: "flex", color: C.steel, marginLeft: 10 }}>is closest to the void.</div>
    </div>
  );
  // the footer speaks to each manager in the chat who isn't a member about HIS OWN team, beside the site address (founder, Dec 6 2026: "cater to
  // individual players ... make their teams better through our product"). A free account gets its team's lineup alerts, rankings and map.
  const callout = (
    <div style={{ display: "flex", alignItems: "center", fontWeight: 700, letterSpacing: 1.5, marginLeft: 24, whiteSpace: "nowrap" }}>
      <div style={{ display: "flex", color: C.star }}>{tall ? "Hate your spot?" : "Hate where you landed?"}</div>
      <div style={{ display: "flex", color: C.ember, marginLeft: 14 }}>{tall ? "Fix it free →" : "Fix your team free →"}</div>
    </div>
  );
  const title = (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <Label size={tall ? 20 : 15} color={C.steel}>{sub}</Label>
      <div style={{ display: "flex", fontFamily: DISPLAY, fontWeight: 800, fontSize: titleSize, lineHeight: 0.95, textTransform: "uppercase", letterSpacing: 1, marginTop: 6 }}>{L.name}</div>
      {headline}
    </div>
  );
  if (!tall) {
    return (
      <Frame f={f} host={host} tool={callout} eyebrow="The Event Horizon of Truth" tight>
        <div style={{ display: "flex", flexGrow: 1 }}>
          <HorizonMap w={420} h={462} teams={teams} font={14} />
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 30, flexGrow: 1 }}>
            {title}
            <div style={{ display: "flex", marginTop: 12 }}>
              <VerdictTable teams={teams} width={646} height={462 - 12 - (titleSize + 60)} tall={false} />
            </div>
          </div>
        </div>
      </Frame>
    );
  }
  return (
    <Frame f={f} host={host} tool={callout} eyebrow="The Event Horizon of Truth" tight>
      {title}
      <div style={{ display: "flex", marginTop: 22 }}>
        <HorizonMap w={952} h={430} teams={teams} font={17} />
      </div>
      <div style={{ display: "flex", marginTop: 22 }}>
        <VerdictTable teams={teams} width={952} height={1350 - 8 - 22 - 56 - 20 - 64 - (titleSize + 90) - 452 - 22 - 10} tall />
      </div>
    </Frame>
  );
}
