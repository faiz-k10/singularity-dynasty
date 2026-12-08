"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { joinHref } from "@/lib/joinLink";
import ToolLink from "./ToolLink";
import ToolsMenuRows from "./ToolsMenu";
import ThemeToggle from "./ThemeToggle";
import SkyTasks from "./SkyTasks";
import ArcGauge from "./ArcGauge";
import ManagerQuiz from "./ManagerQuiz";
import { SUMMARY, WHY, WEEK } from "@/lib/landingCopy";
import { HeaderPlans, HeaderLetter, PLANS } from "./HeaderMenus";
import { lookupSleeperTeams } from "./my-team/actions";
import { summarizeLeagues } from "@/lib/heroLookup";
import { startCheckout } from "@/lib/startCheckout";
import { formatWin } from "@/lib/standing";
import { leadState } from "@/lib/leadState";
import { fmt1, fmt2 } from "@/lib/format";
import BrandMark from "@/app/BrandMark";

// EVENT HORIZON -- the landing page for visitors (founder's pick, Nov 9 2026; the design before it is the git tag
// design-classic-2026-11-09). Calm by default; the memorable parts happen as you move:
//   arrive   an empty sky, then the horizon opens from a point, the ring fades in, the orbits draw themselves in
//   rest     the hole, the ring (the name + the live countdown to the next kickoff), four orbiting tools, a quiet starfield;
//            every nine seconds or so one ember speck spirals in and is gone; the stars drift a little with the pointer
//   hover    an orbiting tool shows one line about itself, nothing is printed until you ask
//   scroll   you fall in: the hole grows to fill the screen and the next section begins inside it; after that the hole
//            waits in the header as the logo
// The Sleeper lookup lives inside the hole and answers there. Styles: the "EVENT HORIZON LANDING" block in globals.css
// (every class starts with ehp-). Everything honours prefers-reduced-motion.

// horizon radius, px: 150 on a desktop, smaller on a phone so the ring (R + 30) fits the screen
const radiusFor = (w) => (w < 560 ? Math.max(104, Math.round((w - 120) / 2)) : 150);
// a planet is a FOOTBALL (founder, Nov 10 2026): a full-bodied oval, 2.6 radii long and 1.6 tall, with gently pointed ends -- not a lemon -- tilted a little
const ball = (r, grow = 0) => { const L = 1.3 * r + grow, H = 0.8 * r + grow; return `M${-L} 0 C${-0.82 * L} ${-0.4 * H} ${-0.45 * L} ${-H} 0 ${-H} C${0.45 * L} ${-H} ${0.82 * L} ${-0.4 * H} ${L} 0 C${0.82 * L} ${0.4 * H} ${0.45 * L} ${H} 0 ${H} C${-0.45 * L} ${H} ${-0.82 * L} ${0.4 * H} ${-L} 0 Z`; };
const BALL_TILT = -12;
const PLAN_BALL = 10; // the plan footballs in the Plans section: 26 x 16 units in a 560-unit drawing, so about 24 x 15 px (a league football on the hero is about 23 x 14)
const PLAN_BALLS = [3, 2, 1]; // footballs per plan orbit, closest first (founder, Nov 22 2026: Singularity 3, Explorer 2, Stargazer 1), spaced evenly round each ring
// the name's path (founder, Nov 10 2026): the top edge of the football, a little above it, stretched wider when the name is longer than the ball
const NAME_FS = 15, NAME_LS = 3.3;
const namePath = (r, n) => { const g = 12, L = 1.3 * r + g, H = 0.8 * r + g, f = Math.max(1, (n * (NAME_FS * 0.62 + NAME_LS) + 16) / (2.3 * L)), l = L * f, h = H * f; return `M${-l} 0 C${-0.82 * l} ${-0.4 * h} ${-0.45 * l} ${-h} 0 ${-h} C${0.45 * l} ${-h} ${0.82 * l} ${-0.4 * h} ${l} 0`; };
// the two white stripes near the ends of the ball, cut out of the planet as curved bands across it, bowing toward the nearer tip. They are clipped to a
// slightly smaller ball (see Bodies), so a rim of the planet's colour always runs round the outside and the silhouette stays one whole football.
const stripes = (r) => { const L = 1.3 * r, H = 0.9 * r, c = 0.07 * L; return [-1, 1].map((sg) => { const a = sg * 0.63 * L, b = sg * 0.77 * L; return `M${a} ${-H} Q${a + sg * c} 0 ${a} ${H} L${b} ${H} Q${b + sg * c} 0 ${b} ${-H} Z`; }).join(" "); };
// a plan's orbit reaches across the screen (founder, Nov 10 2026): `fx` is its half-width as a share of the screen's, never inside the ring
const orbitX = (b, w, R, k) => (b.fx ? Math.max(b.fx * (w / 2), R + 70) : b.rx * k);
const TILT = (-7 * Math.PI) / 180;
// A visitor's sky (founder, Nov 10 2026: "much bigger planets with the 3 plan names"): the three plans, closer to the hole = more (as in the Plans
// section), each a big planet (`pr` = its radius) that opens the Plans section on click and says its price on hover.
const TOOL_BODIES = [
  // speeds (`s` = seconds a lap): the smaller the planet the faster it goes -- Stargazer 55s, Explorer 105s, Singularity 160s (founder, Nov 10 2026)
  // each planet is its own: Singularity the largest, ringed; Explorer big with the one glow (and pulse) on hover; Stargazer a small, plain speck of a planet
  { id: "singularity", n: "SINGULARITY", say: "everything, from $20 a month", href: "#pricing", pr: 92, price: "$20", fx: 0.5, rx: 330, ry: 116, a: -0.7, s: 160 },
  { id: "explorer", n: "EXPLORER", say: "every player, from $7 a month", href: "#pricing", pr: 68, price: "$7", fx: 0.68, rx: 420, ry: 148, a: 2.1, s: 105 },
  { id: "stargazer", n: "STARGAZER", say: "free, no card", href: "#pricing", pr: 17, price: "Free", fx: 0.84, rx: 510, ry: 180, a: 4.2, s: 55 },
];

// What orbits the hole. A visitor sees the three plans. A member with saved leagues sees THIS WEEK'S MATCHUPS instead (as on the
// classic landing page): one planet per league, its orbit set by the win chance -- a favoured matchup rides close to the hole,
// a long shot far out -- labelled with the league and the one-word reading; each opens the Game Board.
function bodiesFor(member) {
  const m = member?.matchups;
  if (!m?.length) return TOOL_BODIES;
  return [...m]
    .sort((a, b) => b.p - a.p)
    .map((x, i, all) => {
      const rx = 250 + (1 - x.p) * 420; // p = 1 at 250, p = 0 at 670
      return { n: x.name.toUpperCase(), say: x.say, href: "/my-team", rx, ry: rx * 0.36, a: (i / all.length) * Math.PI * 2 - 0.6, s: 70 + i * 22 };
    });
}

// a seeded random, so the sky is the same on every visit
function seeded(s) {
  let x = s;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}

function countdown(iso) {
  if (!iso) return null;
  let s = Math.floor((Date.parse(iso) - Date.now()) / 1000);
  if (!(s > 0)) return null;
  const p = (v) => String(v).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`; // hours is the largest unit, however far off (e.g. 61:09:28)
}

// The sky, split into layers that each only MOVE (Nov 10 2026, founder: "make it as smooth as possible"): the stars, the orbits and the spinning
// ring are separate elements the browser can move or rotate without repainting them; nothing inside an svg changes from frame to frame.
function Sky({ size, nextKickoff, bodies }) {
  const { w, h } = size;
  const R = radiusFor(w);
  const k = Math.max(0.45, Math.min(1, w / 1300)); // orbits shrink on small screens
  const isMember = bodies.length > 0 && !bodies[0].id;
  const belts = useMemo(() => {
    if (!isMember) return null;
    const rnd = seeded(23);
    // p = 1 (won) at radius 250, p = 0 (lost) at 670, the same scale the planets use (see bodiesFor); a belt is a ring of rocks, squashed to the orbit's shape by its group
    return [
      { rad: 250, n: 150, s: 150 },
      { rad: 670, n: 240, s: -230 },
    ].map(({ rad, n, s }) => ({
      s: Math.abs(s),
      rev: s < 0,
      rocks: Array.from({ length: n }, () => {
        const a = rnd() * Math.PI * 2, d = (rnd() + rnd() - 1) * 16 * k, rr = rad * k + d;
        return { x: rr * Math.cos(a), y: rr * Math.sin(a), r: (0.7 + rnd() * rnd() * 2.2) * Math.max(0.7, k), o: 0.3 + rnd() * 0.5 };
      }),
    }));
  }, [isMember, k]);
  const stars = useMemo(() => {
    const rnd = seeded(5);
    const out = [];
    for (let i = 0; i < 150; i++) {
      let x = (rnd() - 0.5) * w * 1.1;
      let y = (rnd() - 0.5) * h * 1.1;
      // gentle lensing: light from behind the hole is pushed out toward the Einstein ring, so the sky thins around it
      const d = Math.hypot(x, y), E = 170, d2 = (d + Math.sqrt(d * d + 4 * E * E)) / 2, t = Math.atan2(y, x);
      x = d2 * Math.cos(t);
      y = d2 * Math.sin(t);
      out.push({ x, y, r: Math.pow(rnd(), 3) * 1.5 + 0.35, o: 0.15 + rnd() * 0.45 });
    }
    return out;
  }, [w, h]);
  const vb = `${-w / 2} ${-h / 2} ${w} ${h}`;
  // the meteor shower (founder, Nov 10 2026): five streaks cross the WHOLE screen from the top left to the bottom right, a burst every
  // 26 seconds; each starts off screen above / left and ends off screen below / right. Run with the Web Animations API on CONCRETE
  // transform / opacity values (no CSS variables inside the keyframes), which every browser can hand to its compositor, so the streaks
  // stay smooth even while the page's own code is busy.
  const fxRef = useRef(null);
  useEffect(() => {
    const root = fxRef.current;
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const rnd = seeded(23);
    const diag = Math.atan2(h, w);
    const anims = [...root.querySelectorAll(".ehp-meteor")].map((el, j) => {
      const a = diag + ((rnd() - 0.5) * 8 * Math.PI) / 180, d = Math.hypot(w, h) * 1.15;
      const x0 = -0.5 * w - 160 + rnd() * 0.45 * w, y0 = -0.5 * h - 60 - rnd() * 0.12 * h;
      const x1 = x0 + Math.cos(a) * d, y1 = y0 + Math.sin(a) * d, deg = ((a * 180) / Math.PI).toFixed(2);
      const at = (x, y) => `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${deg}deg)`;
      return el.animate(
        [
          { offset: 0, transform: at(x0, y0), opacity: 0 },
          { offset: 0.01, transform: at(x0 + (x1 - x0) / 9, y0 + (y1 - y0) / 9), opacity: 0.85 },
          { offset: 0.075, transform: at(x0 + ((x1 - x0) * 7.5) / 9, y0 + ((y1 - y0) * 7.5) / 9), opacity: 0.85 },
          { offset: 0.09, transform: at(x1, y1), opacity: 0 },
          { offset: 1, transform: at(x1, y1), opacity: 0 },
        ],
        { duration: 26000, delay: (4 + j * 0.35 + rnd() * 0.3) * 1000, iterations: Infinity, easing: "linear" }
      );
    });
    return () => anims.forEach((an) => an.cancel());
  }, [w, h]);
  return (
    <>
      <svg className="ehp-sky ehp-starfield" viewBox={vb} aria-hidden="true">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x.toFixed(1)} cy={s.y.toFixed(1)} r={s.r.toFixed(2)} fill="currentColor" fillOpacity={s.o.toFixed(2)} />
        ))}
      </svg>
      <svg className="ehp-sky ehp-orbitsky" viewBox={vb} aria-hidden="true">
        {bodies.map((b, i) => {
          const rx = +orbitX(b, w, R, k).toFixed(1), ry = +(b.ry * k).toFixed(1);
          const c = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
          return <ellipse key={b.n} className="ehp-orbit" style={{ "--c": c.toFixed(0), transitionDelay: `${1.4 + i * 0.25}s` }} rx={rx} ry={ry} transform="rotate(-7)" />;
        })}
      </svg>
      {/* a member's sky: asteroid belts on the two edges of the win-chance scale -- the inner one where a matchup is 100% won, the outer where it is 0% (lost) */}
      {belts && (
        <svg className="ehp-sky ehp-beltsky" viewBox={vb} aria-hidden="true">
          {belts.map((bt, i) => (
            <g key={i} className={i === 0 ? "ehp-belt-won" : "ehp-belt-lost"} transform="rotate(-7) scale(1 0.36)">
              <g className={`ehp-belt${bt.rev ? " is-rev" : ""}`} style={{ animationDuration: `${bt.s}s` }}>
                {bt.rocks.map((r, j) => (
                  <ellipse key={j} cx={r.x.toFixed(1)} cy={r.y.toFixed(1)} rx={r.r.toFixed(2)} ry={(r.r / 0.36).toFixed(2)} fillOpacity={r.o.toFixed(2)} />
                ))}
              </g>
            </g>
          ))}
        </svg>
      )}
      <div className="ehp-sky ehp-ringlayer" aria-hidden="true">
        <Ring R={R} nextKickoff={nextKickoff} />
      </div>
      <i className="ehp-speck" aria-hidden="true" />
      {/* three more things in the sky (founder, Nov 10 2026): a meteor shower, a lensing ripple off the hole and a pulsar sweeping its beam.
          They are CSS animations (transform / opacity only), so the compositor runs them and they stay smooth whatever the page's main
          thread is doing; this layer is one of the skies, so the fall scales and fades it with the rest. */}
      <div className="ehp-sky ehp-fx" aria-hidden="true" ref={fxRef}>
        {[0, 1, 2, 3, 4].map((j) => <i key={j} className="ehp-meteor" />)}
        <i className="ehp-ripple" />
        <i className="ehp-ripple" style={{ animationDelay: "0.8s" }} />
        <div className="ehp-pulsar"><i className="ehp-pulsar-beam" /><i className="ehp-pulsar-star" /></div>
      </div>
    </>
  );
}

// The ring round the hole: the name and the live countdown. Its own component (the clock ticks every second without touching the rest of the
// sky) and its own svg, rotated as a whole by CSS so the spin never repaints.
function Ring({ R, nextKickoff }) {
  const RR = R + 30, C = 2 * Math.PI * RR, S = RR + 20;
  const [clock, setClock] = useState(null);
  useEffect(() => {
    const tick = () => setClock(countdown(nextKickoff));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextKickoff]);
  const piece = clock ? ["Dynasty Singularity · kickoff in ", clock, " · "] : ["Dynasty Singularity · where data reaches its endpoint · ", "", ""];
  return (
    <svg className="ehp-reveal ehp-spin" viewBox={`${-S} ${-S} ${2 * S} ${2 * S}`} style={{ width: 2 * S, height: 2 * S, marginLeft: -S, marginTop: -S, transitionDelay: "1.6s" }}>
      <circle r={R + 12} fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth=".6" />
      <defs>
        <path id="ehp-ring" d={`M0,${-RR} a${RR},${RR} 0 1,1 -0.01,0`} />
      </defs>
      <text className="ehp-ringtext">
        <textPath href="#ehp-ring" textLength={(C - 10).toFixed(0)} lengthAdjust="spacing">
          {piece[0]}<tspan className="t">{piece[1]}</tspan>{piece[2]}
          {piece[0]}<tspan className="t">{piece[1]}</tspan>{piece[2]}
        </textPath>
      </text>
    </svg>
  );
}

// What orbits the hole, ABOVE it. Every planet is its own element, centred on the stage and moved by a transform each frame (no repaint), drawn
// white with mix-blend-mode: difference: one passing in front of the disc turns negative and stays clickable, and where two overlap the overlap
// goes dark. They sit straight in the stage (no wrapper) so they blend with the hole, the sky and each other.
function Bodies({ size, bodies }) {
  const { w } = size;
  const kk = Math.max(0.5, Math.min(1, w / 1300));
  return (
    <>
      {/* Explorer's (ember) and Singularity's (cobalt) hover glows: coloured, so they can't sit in the difference-blended planets (they'd invert) -- their own elements, moved with their planets */}
      {/* a member's league footballs sit IN FRONT of their orbit lines: a ball of the page's own colour under each (difference-blended) planet hides the
          line where it passes behind; it is an .ehp-eglow so the frame loop moves it with its planet */}
      {bodies.map((b, i) => {
        if (b.id) return null;
        const S = 16;
        return (
          <div key={`shade-${b.n}`} className="ehp-eglow ehp-shade" data-i={i} aria-hidden="true">
            <svg viewBox={`${-S} ${-S} ${2 * S} ${2 * S}`} style={{ width: 2 * S, height: 2 * S, left: -S, top: -S }}>
              <path d={ball(9, 0.6)} transform={`rotate(${BALL_TILT})`} fill="var(--ehp-bg)" />
            </svg>
          </div>
        );
      })}
      {bodies.map((b, i) => {
        if (b.id !== "explorer" && b.id !== "singularity") return null;
        const pr = b.pr * kk, S = Math.ceil(pr * 3.4);
        const col = b.id === "singularity" ? "var(--cobalt)" : "var(--ehp-mark)";
        return (
          <div key={b.n} className={`ehp-eglow g-${b.id}`} data-i={i} aria-hidden="true">
            <svg viewBox={`${-S} ${-S} ${2 * S} ${2 * S}`} style={{ width: 2 * S, height: 2 * S, left: -S, top: -S }}>
              <defs>
                <filter id={`ehp-gb-${b.id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={+(pr * 0.22).toFixed(1)} /></filter>
                {/* the glow stays OUTSIDE the football: the planet is difference-blended, so ember behind it would tint it blue */}
                <mask id={`ehp-gm-${b.id}`} maskUnits="userSpaceOnUse" x={-S} y={-S} width={2 * S} height={2 * S}>
                  <rect x={-S} y={-S} width={2 * S} height={2 * S} fill="#fff" />
                  <path d={ball(pr)} fill="#000" transform={`rotate(${BALL_TILT})`} />
                </mask>
              </defs>
              {/* the glow and the pulse follow the football's outline (founder, Nov 10 2026), tilted like the planet */}
              <g mask={`url(#ehp-gm-${b.id})`}>
                <path className="eg" d={ball(pr, pr * 0.28)} fill={col} fillOpacity=".6" filter={`url(#ehp-gb-${b.id})`} transform={`rotate(${BALL_TILT})`} />
              </g>
              <g transform={`rotate(${BALL_TILT})`}><path className="ep" d={ball(pr, 6)} /></g>
            </svg>
          </div>
        );
      })}
      {bodies.map((b, i) => {
        const pr = b.pr ? +(b.pr * kk).toFixed(1) : 9; // a plan planet is big, and shrinks with the sky on a phone; a league planet is 9 (about 23 x 14px), big enough to read as a football at arm's length (founder, Nov 10 2026; was 5.5)
        const A = Math.ceil(pr * 1.8 + 320), B = Math.ceil(pr * 1.8 + 30); // room for the ring (Singularity) and the label to the right
        return (
          <ToolLink key={b.n + i} href={b.href} className={`ehp-body${b.id ? ` plan-${b.id}` : ""}`} data-i={i} style={{ transitionDelay: `${2 + i * 0.25}s` }} aria-label={`${b.n.toLowerCase()}: ${b.say}`}>
            <svg viewBox={`${-A} ${-B} ${2 * A} ${2 * B}`} style={{ width: 2 * A, height: 2 * B, left: -A, top: -B }}>
              <circle className="hit" r={pr + 14} fill="transparent" />
              {b.id === "singularity" && <ellipse className="saturn" rx={pr * 0.38} ry={pr * 1.7} transform="rotate(14)" />}
              <path className="halo" d={ball(pr, 9)} transform={`rotate(${BALL_TILT})`} />
              <clipPath id={`ehp-sc-${i}`}><path d={ball(pr * 0.88)} transform={`rotate(${BALL_TILT})`} /></clipPath>
              <mask id={`ehp-pm-${i}`}>
                <path d={ball(pr)} fill="#fff" transform={`rotate(${BALL_TILT})`} />
                <g clipPath={`url(#ehp-sc-${i})`}><path d={stripes(pr)} fill="#000" transform={`rotate(${BALL_TILT})`} /></g>
                {b.price && (
                  // the price is CUT OUT of the planet (a mask), so it reads as the sky showing through; centred on the ball and set along its axis
                  (() => { const fs = b.price === "Free" ? Math.max(8, pr * 0.62) : pr * 0.78; return <text className="pm-n" textAnchor="middle" y={+(fs * 0.36).toFixed(2)} transform={`rotate(${BALL_TILT})`} style={{ fontSize: fs }} fill="#000">{b.price}</text>; })()
                )}
              </mask>
              {/* the mask sits on an unrotated group: a mask lives in the coordinate system of the element that uses it, so on a rotated path it would be tilted twice and cut the football's tips */}
              <g mask={`url(#ehp-pm-${i})`}><path className="dot" d={ball(pr)} transform={`rotate(${BALL_TILT})`} /></g>
              {b.id ? (
                <>
                  <path id={`ehp-np-${i}`} d={namePath(pr, b.n.length)} transform={`rotate(${BALL_TILT})`} fill="none" stroke="none" />
                  <text className="nm" textAnchor="middle"><textPath href={`#ehp-np-${i}`} startOffset="50%">{b.n}</textPath></text>
                </>
              ) : (
                // a member's league: its name in a straight line right above the planet
                <text className="nm" textAnchor="middle" x="0" y={-(pr + 14)}>{b.n}</text>
              )}
              {!b.id && <text className="say" textAnchor="middle" x="0" y={pr * 0.8 + 24}>{b.say}</text>}{/* the plan planets carry their price inside; no caption under the name */}
            </svg>
          </ToolLink>
        );
      })}
    </>
  );
}

// The member's name, as large as the hole's width allows and never on a second line: measure the real text and scale it to fit
// (re-fit on resize and when the font finishes loading).
function FitName({ name }) {
  const box = useRef(null);
  const txt = useRef(null);
  useEffect(() => {
    const fit = () => {
      const b = box.current, t = txt.current;
      if (!b || !t) return;
      t.style.fontSize = "100px";
      const w = t.scrollWidth, avail = b.clientWidth;
      if (w > 0 && avail > 0) t.style.fontSize = `${Math.max(14, Math.min(64, (avail / w) * 100 * 0.94)).toFixed(1)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [name]);
  return (
    <div className="ehp-who" ref={box}>
      <span ref={txt}>{name}</span>
    </div>
  );
}

// The Sleeper box inside the hole; the answer replaces the question in the same place. A member with saved leagues sees their
// week there instead (expected wins across their leagues, from the home page's loadYourWeek).
function HoleLookup({ signedIn, member }) {
  const [name, setName] = useState("");
  const [answer, setAnswer] = useState(null);
  const [error, setError] = useState(null);
  const [pending, start] = useTransition();
  function submit(e) {
    e.preventDefault();
    const u = name.trim();
    if (!u || pending) return;
    setError(null);
    start(async () => {
      try {
        const res = await lookupSleeperTeams(u);
        if (res.error) return setError(res.error);
        const summary = summarizeLeagues(res.teams);
        if (!summary.leagues) return setError("No leagues found for that name this season.");
        setAnswer({ who: res.sleeperUsername || u, summary });
        try {
          localStorage.setItem("sd-sleeper-user", res.sleeperUsername || u);
          localStorage.setItem("sd-league-count", String(summary.leagues));
        } catch {}
      } catch {
        setError("Couldn't reach Sleeper just now. Try again in a moment.");
      }
    });
  }
  // a member with saved leagues: their week, in the same place a visitor's answer appears
  if (member && !answer) {
    return (
      <div className="ehp-answer">
        <div className="ehp-k">Welcome back</div>
        <FitName name={member.name} />
        <p className="ehp-big">
          {member.wins.toFixed(1)} <span className="ehp-of">of {member.of}</span>
        </p>
        <p className="ehp-line ehp-line-mono">wins on deck this week</p>
      </div>
    );
  }
  if (answer) {
    const s = answer.summary, m = s.matchups, top = s.exposure[0];
    return (
      <div className="ehp-answer" aria-live="polite">
        <div className="ehp-k">{answer.who}</div>
        <p className="ehp-big">
          {s.leagues} {s.leagues === 1 ? "league" : "leagues"}
        </p>
        {m && m.projected > 0 && (
          <p className="ehp-line">
            Projected to win <b>{m.wins}</b> of {m.projected} this week
          </p>
        )}
        {top && (
          <p className="ehp-line">
            Most exposed to <b>{top.name}</b>, in {top.leagues} of {s.leagues}
          </p>
        )}
        <ToolLink className="ehp-holebtn" href={signedIn ? "/my-team" : joinHref("/my-team")}>
          {signedIn ? "Open my leagues →" : "Save them, free →"}
        </ToolLink>
        <button type="button" className="ehp-again" onClick={() => setAnswer(null)}>
          another name
        </button>
      </div>
    );
  }
  return (
    <>
      <h1 className="ehp-title">
        Mission control for your fantasy empire
      </h1>
      <form className="ehp-form" onSubmit={submit}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={pending ? "reading leagues…" : "Enter Your Sleeper User"} aria-label="Your Sleeper username" autoComplete="off" autoCapitalize="none" spellCheck={false} disabled={pending} />
        <button aria-label="Read my leagues" disabled={pending || !name.trim()}>→</button>
      </form>
      {error && <p className="ehp-err">{error}</p>}
    </>
  );
}

// A small planet with one more orbit ring per tool (1 for the first, 5 for the last), the planet drawn on the outermost ring.
// what a tool adds, in two lines (lib/landingCopy.js WHY)
function Why({ k }) {
  const [, edge] = WHY[k];
  return (
    <dl className="ehp-why">
      <dt>The edge</dt>
      <dd>{edge}</dd>
    </dl>
  );
}

// A row of smaller tool chapters (Season Sims; The Observatory + The Night Sky), numbered in the overview's order.
function ToolRow({ items }) {
  return (
    <ol style={{ "--n": items.length }}>
      {items.map(([no, name, h, k, href, rings]) => (
        <li key={k}>
          <OrbitIcon rings={rings} />
          <div className="ehp-k">{no} · {name}</div>
          <h3>{h}</h3>
          <Why k={k} />
          <ToolLink className="ehp-link" href={href}>Dive into {name} →</ToolLink>
        </li>
      ))}
    </ol>
  );
}

function OrbitIcon({ rings }) {
  const rx = (k) => +(8 + k * 4.4).toFixed(1);
  const out = rx(rings - 1);
  return (
    <svg className="ehp-ico" viewBox="-28 -28 56 56" aria-hidden="true">
      <circle r="3.6" fill="currentColor" />
      {Array.from({ length: rings }, (_, k) => (
        <ellipse key={k} rx={rx(k)} ry={+(rx(k) * 0.42).toFixed(1)} fill="none" stroke="currentColor" strokeOpacity=".45" strokeWidth=".7" transform="rotate(-12)" />
      ))}
      <circle className="planet" cx={+(out * Math.cos(0.8)).toFixed(1)} cy={+(out * 0.42 * Math.sin(0.8)).toFixed(1)} r="2.6" fill="currentColor" transform="rotate(-12)" />
    </svg>
  );
}

// What a visitor sees in the Game Board section: a made-up week in the same structure as a member's (the leagues are invented and
// labelled as a sample), plus the lineup alerts the Game Board raises -- shown here only as an example of what it does.
const SAMPLE_ROWS = [
  { id: "s1", name: "Sunday Scaries", record: "5-3", opponent: "Gridiron Ghosts", live: true, mine: 74.62, opp: 51.38, p: 0.78, label: "Favored", tone: "mint" },
  { id: "s2", name: "The Long Snappers", record: "7-1", opponent: "Fourth & Goal", live: true, mine: 63.1, opp: 66.44, p: 0.46, label: "Toss-up", tone: "grey" },
  { id: "s3", name: "Dynasty Drifters", record: "3-5", opponent: "Waiver Wire Warriors", live: true, mine: 48.9, opp: 71.26, p: 0.17, label: "Underdog", tone: "grey" },
  { id: "s4", name: "Mile High Club", record: "2-6", opponent: "Bye Week Heroes", live: true, mine: 32.15, opp: 88.7, p: 0.01, label: "Long shot", tone: "red" },
];
const SAMPLE_ALERTS = [
  { league: "Sunday Scaries", text: "WR2 questionable", fix: "Swap in your best bench WR" },
  { league: "Dynasty Drifters", text: "Empty slot at RB2", fix: "Fill it before kickoff" },
  { league: "The Long Snappers", text: "TE on a bye week", fix: "Start your next TE" },
];

function Alerts({ items, sample }) {
  return (
    <div className="ehp-al">
      <div className="ehp-k">Lineup alerts{sample ? " · the Game Board flags problems like these before kickoff" : ""}</div>
      <ul>
        {items.map((a) => (
          <li key={a.league + a.text}>
            <span className="lg">{a.league}</span>
            <span className="tx">{a.text}</span>
            <span className="fx">{a.fix} →</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// A tiny outcome curve for the weekly table: the hump, a red tick at the floor, an ink line at the median, a blue tick at the ceiling (blue = good).
function MiniCurve({ floor: fl, median: m, ceiling: c }) {
  const w = 120, h = 28, x = (v) => +(2 + (v / 45) * (w - 4)).toFixed(1);
  let d = "";
  for (let i = 0; i <= 44; i++) {
    const v = fl - 6 + (i * (c - fl + 12)) / 44;
    const sd = v < m ? (m - fl) / 1.28 : (c - m) / 1.28;
    d += `${i ? " L" : "M"}${x(v)} ${(h - 2 - (h - 6) * Math.exp(-((v - m) ** 2) / (2 * sd * sd))).toFixed(1)}`;
  }
  return (
    <svg className="ehp-mini" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={`${d} L${x(c + 6)} ${h - 2} L${x(fl - 6)} ${h - 2}Z`} fill="currentColor" fillOpacity=".09" />
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1" />
      <line x1={x(fl)} x2={x(fl)} y1={h - 9} y2={h - 1} stroke="var(--down)" strokeWidth="1.2" />
      <line x1={x(m)} x2={x(m)} y1="3" y2={h - 1} stroke="currentColor" strokeWidth="1" />
      <line x1={x(c)} x2={x(c)} y1={h - 9} y2={h - 1} stroke="var(--up)" strokeWidth="1.2" />
    </svg>
  );
}

// A member's week inside the horizon: every league with the score (live) or the projection, the opponent and the chance to win
// -- the classic landing page's "Your matchups" table in this page's material.
function Matchups({ rows }) {
  return (
    <table className="ehp-mt">
      <thead>
        <tr>
          <th className="l">League</th>
          <th>You</th>
          <th>Them</th>
          <th className="l">Chance</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          if (r.bye) {
            return (
              <tr key={r.id}>
                <td className="l"><span className="lg">{r.name}</span><span className="sub">{r.record ? `${r.record} · ` : ""}bye week</span></td>
                <td colSpan={3} />
              </tr>
            );
          }
          const [me, them] = r.live ? leadState(r.mine, r.opp) : [null, null];
          const n = (v) => (v == null ? "—" : r.live ? fmt2(v) : fmt1(v));
          return (
            <tr key={r.id}>
              <td className="l">
                <span className="lg">{r.name}</span>
                <span className="sub">{r.record && <i>{r.record}</i>}vs {r.opponent || "—"}</span>
              </td>
              <td className={`num${me ? ` is-${me}` : ""}${r.live ? "" : " proj"}`}>{n(r.mine)}</td>
              <td className={`num${them ? ` is-${them}` : ""}${r.live ? "" : " proj"}`}>{n(r.opp)}</td>
              <td className={`l ch is-${r.tone || "grey"}`}>
                {r.p != null ? (
                  <span className="chrow">
                    <ArcGauge value={r.p} size={46} label={`${formatWin(r.p)} chance to win`} />
                    <span className="chtx">
                      <b>{r.label}</b>
                      <span>{formatWin(r.p)}</span>
                    </span>
                  </span>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// The header's Plans link opens a small panel with the three plans and a checkout button each (founder, Nov 10 2026): CSS hover / keyboard focus,
// the same startCheckout() as the Plans section, Yearly by default.
// The header's Tools link: the four tools in a hairline panel (name, one line on what it does, what is free), each opening its page. CSS hover / focus.
function HeaderTools({ tier }) {
  return (
    <div className="ehp-pm ehp-tm">
      <a href="#tools" aria-haspopup="true">Tools</a>
      <div className="ehp-pm-panel tmenu-panel" role="group" aria-label="Tools">
        <ToolsMenuRows tier={tier} />
      </div>
    </div>
  );
}

// "How many leagues do you play?" under the plans (founder, Dec 7 2026): the plan that fits that many leagues and what it costs per league
// a month, at the billing the toggle shows. Stargazer saves 1 league, Explorer up to 10, Singularity any number (savedTeamLimit).
const TEAMS_MAX = 30;
function fitFor(n) { return n <= 1 ? "stargazer" : n <= 10 ? "explorer" : "singularity"; }
function TeamCounter({ yearly, busy, choose, onPick }) {
  const [n, setN] = useState(3);
  const i = PLANS.findIndex((p) => p.id === fitFor(n));
  const p = PLANS[i];
  const price = yearly ? p.year : p.month;
  const set = (v) => { const k = Math.max(1, Math.min(TEAMS_MAX, v)); setN(k); onPick(PLANS.findIndex((q) => q.id === fitFor(k))); };
  return (
    <div className="ehp-teams">
      <div className="ehp-teams-q">
        <span>How many leagues do you play in?</span>
        <div className="ehp-teams-step" role="group" aria-label="Number of leagues">
          <button type="button" onClick={() => set(n - 1)} disabled={n <= 1} aria-label="One fewer league">−</button>
          <output aria-live="polite">{n}</output>
          <button type="button" onClick={() => set(n + 1)} disabled={n >= TEAMS_MAX} aria-label="One more league">+</button>
        </div>
      </div>
      <div className="ehp-teams-fit">
        <button type="button" className="ehp-teams-go" onClick={() => choose(p.id)} disabled={busy === p.id}>
          <span className="ehp-teams-k">Best fit</span>
          <b>{p.name}</b>
          <span className="ehp-teams-arrow">{busy === p.id ? "…" : "→"}</span>
        </button>
        {price > 0 && <span className="ehp-teams-math"><strong>${(price / n).toFixed(2)}</strong> per league a month</span>}
      </div>
    </div>
  );
}

function Plans() {
  const [on, setOn] = useState(1);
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
    <div className="ehp-wrap ehp-plans">
      <div>
        <div className="ehp-k">Plans</div>
        <h2 className="ehp-h">
          Choose Your Launch
        </h2>
        <div className="ehp-bill" role="group" aria-label="Billing">
          <button type="button" className={yearly ? "" : "on"} onClick={() => setYearly(false)} aria-pressed={!yearly}>Monthly</button>
          <button type="button" className={yearly ? "on" : ""} onClick={() => setYearly(true)} aria-pressed={yearly}>Yearly · save up to 40+%</button>
        </div>
        <div className="ehp-pd">
          {PLANS.map((p, i) => (
            <div key={p.id} className={i === on ? "on" : ""} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)}>
              <b>{p.name}{p.tag && <i className="ehp-pd-tag">{[].concat(p.tag).map((t) => <span key={t}>{t}</span>)}</i>}</b>
              <span>{p.say}</span>
              <em>
                {p.month ? <>{yearly && <s>${p.month}</s>}${yearly ? p.year : p.month} / mo</> : "Free"}
              </em>
              <button type="button" onClick={() => choose(p.id)} disabled={busy === p.id}>
                {busy === p.id ? "…" : p.month ? "Choose →" : "Start →"}
              </button>
            </div>
          ))}
        </div>
        <p className="ehp-fine">14-day refund, cancel any time.</p>
        <TeamCounter yearly={yearly} busy={busy} choose={choose} onPick={setOn} />
      </div>
      {/* the orbits and, under them, everything the hovered (or focused) plan includes (founder, Nov 22 2026: the rows stay short, the
          full feature set lives here) */}
      <div className="ehp-plan-side">
      <svg className="ehp-planorbits" viewBox="-280 -280 560 560" aria-hidden="true">
        {/* the DS-initials logo in the middle (founder, Nov 11 2026: the alternate logo, just the letters DS in the disc): scaled so its disc is exactly the old centre circle (radius 34), its line and football around it */}
        <g transform="translate(-54.4 -54.4) scale(2.72)"><BrandMark className="ehp-planmark" initials width="40" height="40" /></g>
        {PLANS.map((p, i) => {
          const hot = i === on, a = -2.5 + i * 0.36, x = +(p.r * Math.cos(a)).toFixed(1), y = +(p.r * Math.sin(a)).toFixed(1);
          return (
            <g key={p.id} className="tier" onMouseEnter={() => setOn(i)}>
              <circle className="ring" r={p.r} fill="none" stroke={hot ? "var(--ehp-mark)" : "currentColor"} strokeWidth={hot ? 1.6 : 0.7} strokeOpacity={hot ? 1 : 0.45} />
              <circle r={p.r} fill="none" stroke="transparent" strokeWidth="26" />
              {/* each plan's planet is a football, like the hero's (founder, Nov 11 2026): the same ball() / stripes() shape, its two white stripes cut out
                  by a mask, turned to point along its orbit */}
              {Array.from({ length: PLAN_BALLS[i] }, (_, k) => {
                const b = a + (k * 2 * Math.PI) / PLAN_BALLS[i], bx = +(p.r * Math.cos(b)).toFixed(1), by = +(p.r * Math.sin(b)).toFixed(1), id = `${i}-${k}`;
                return (
                  <g key={k} transform={`translate(${bx} ${by}) rotate(${+((b * 180) / Math.PI + 90).toFixed(1)})`}>
                    <defs>
                      <clipPath id={`ehp-plc-${id}`}><path d={ball(PLAN_BALL * 0.88)} /></clipPath>
                      <mask id={`ehp-plm-${id}`}>
                        <path d={ball(PLAN_BALL)} fill="#fff" />
                        <g clipPath={`url(#ehp-plc-${id})`}><path d={stripes(PLAN_BALL)} fill="#000" /></g>
                      </mask>
                    </defs>
                    <g mask={`url(#ehp-plm-${id})`}><path d={ball(PLAN_BALL)} fill={hot ? "var(--plan-ball)" : "currentColor"} /></g>
                  </g>
                );
              })}
              
            </g>
          );
        })}
        {/* the highlighted plan's name sits at the bottom of the graphic, as wide as the rings themselves (460 units: textLength spreads the letters to fit, so every name spans the visual; founder, Nov 11 2026) */}
        <text className="ehp-planname" x="-230" y="330" textAnchor="start" textLength="460" lengthAdjust="spacing" fill="var(--ehp-mark)">{PLANS[on].name.toUpperCase()}</text>
      </svg>
      {/* all three lists sit in the same cell, so the box is always as tall as the longest and nothing around it moves (founder,
          Nov 22 2026); only the hovered plan's list is shown */}
      <div className="ehp-plan-feats">
        {PLANS.map((p, i) => (
          <div key={p.id} className={i === on ? "on" : ""} aria-hidden={i !== on}>
            {p.plus && <p className="ehp-feats-plus">{p.plus}</p>}
            <ul className="ehp-feats">
              {p.feats.map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}

export default function EventHorizon({ signedIn, tier, member, invited, discountPct, weekly, dynasty, nextKickoff, posts }) {
  const stageRef = useRef(null);
  // arriving from another page always starts at the very top, ticker included (founder, Nov 10 2026: coming back from a scrolled tool page
  // used to land part-way down); a link to a section (#pricing, #feed ...) still goes to that section
  useEffect(() => {
    if (!location.hash) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);
  const bodies = useMemo(() => bodiesFor(member), [member]);
  const [size, setSize] = useState({ w: 1440, h: 900 });
  const [arrived, setArrived] = useState(false);

  // the stage's size (the sky is drawn in its pixels, so the hole and the ring always share one centre)
  useEffect(() => {
    const measure = () => {
      const el = stageRef.current;
      if (el) setSize({ w: el.clientWidth, h: el.clientHeight });
    };
    measure();
    addEventListener("resize", measure);
    return () => removeEventListener("resize", measure);
  }, []);

  // arrive, then hand the disc's size to the scroll
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const a = setTimeout(() => setArrived(true), reduce ? 0 : 500);
    // a link to /#pricing (or any section) lands on it: the page is tall and its first screen is the fall
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(() => el.scrollIntoView({ behavior: "instant" }), 60);
    }
    return () => clearTimeout(a);
  }, []);

  // motion: orbits, the occasional speck, starlight drifting with the pointer, and the fall on scroll. Written straight to the
  // SVG / styles each frame (no React state per frame).
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = stageRef.current;
    if (!root) return undefined;
    const k = Math.max(0.45, Math.min(1, size.w / 1300));
    const R = radiusFor(size.w);
    // Everything that moves is its own layer and only gets a transform / opacity here, ONCE per frame: no repaint, no layout. The scroll
    // handler only records the position; the frame applies it.
    const els = [...root.querySelectorAll(".ehp-body, .ehp-eglow")];
    const planets = els.filter((o) => o.classList.contains("ehp-body"));
    const stars = root.querySelector(".ehp-starfield");
    const speckEl = root.querySelector(".ehp-speck");
    const hz = root.querySelector(".ehp-hz"), hole = root.querySelector(".ehp-hole"), cue = root.querySelector(".ehp-cue");
    const skies = [...root.querySelectorAll(".ehp-sky")];
    const rnd = seeded(11);
    let tx = 0, ty = 0, px = 0, py = 0, speck = null, raf = 0, ready = false, settled = false;
    // time for the orbits: it slows to a stop while a planet is hovered or focused, so it can be clicked without chasing it
    let T = 0, last = performance.now(), speed = 1, hovering = false;
    const hold = (v) => () => { hovering = v; };
    const holdOn = hold(true), holdOff = hold(false);
    planets.forEach((o) => {
      o.addEventListener("pointerenter", holdOn);
      o.addEventListener("pointerleave", holdOff);
      o.addEventListener("focus", holdOn);
      o.addEventListener("blur", holdOff);
    });
    const onMove = (e) => {
      tx = e.clientX / innerWidth - 0.5;
      ty = e.clientY / innerHeight - 0.5;
    };
    // the fall's geometry, read once (and on resize) instead of on every scroll
    const fall = root.parentElement;
    let fallTop = 0, span = 1;
    const geom = () => {
      fallTop = fall.getBoundingClientRect().top + scrollY;
      span = Math.max(1, fall.offsetHeight - innerHeight);
    };
    geom();
    let sy = scrollY, lastSy = -1, sc = 1, skyOp = 1;
    const need = (Math.hypot(size.w, size.h) / 2 / R) * 1.04;
    function applyScroll() {
      const p = Math.min(1, Math.max(0, (sy - fallTop) / span));
      const e = p * p * (3 - 2 * p);
      sc = 1 + e * 0.35;
      skyOp = 1 - Math.min(1, p * 1.6);
      if (ready) {
        hz.style.transform = `scale(${(1 + (need - 1) * e).toFixed(4)})`;
        hz.style.opacity = String(Math.max(0, Math.min(1, 1 - (p - 0.35) / 0.5))); // the grown hole gives way to the page's own colour, so every section after it is plain page (no alternating light / dark bands)
        hole.style.opacity = String(Math.max(0, 1 - p * 3.2));
        hole.style.pointerEvents = p > 0.2 ? "none" : "";
        cue.style.opacity = String(Math.max(0, 1 - p * 6));
      }
      skies.forEach((sk) => {
        sk.style.opacity = String(skyOp);
        if (sk !== stars) sk.style.transform = `scale(${sc.toFixed(4)})`;
      });
      if (settled) planets.forEach((o) => { o.style.opacity = String(skyOp); });
    }
    const c = Math.cos(TILT), s = Math.sin(TILT);
    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (sy !== lastSy) {
        lastSy = sy;
        applyScroll();
      }
      // nothing to draw once the sky has faded out (the visitor is reading further down): skip the work until it comes back
      if (skyOp > 0) {
        speed += ((hovering ? 0 : 1) - speed) * Math.min(1, dt * 9); // ease to a stop and back
        T += dt * speed;
        els.forEach((o) => {
          const b = bodies[+o.dataset.i];
          const a = b.a + (reduce ? 0 : (T * 2 * Math.PI) / b.s);
          const x = orbitX(b, size.w, radiusFor(size.w), k) * Math.cos(a), y = b.ry * k * Math.sin(a);
          o.style.transform = `translate3d(${((x * c - y * s) * sc).toFixed(1)}px,${((x * s + y * c) * sc).toFixed(1)}px,0) scale(${sc.toFixed(4)})`;
          // a league football's backing: solid on the NEAR half of its orbit (it passes in front of the hole as a plain football), gone on the far
          // half (behind it, the planet's difference blend shows it in negative); eased across the turn so it doesn't blink
          if (o.classList.contains("ehp-shade")) o.style.opacity = (Math.max(0, Math.min(1, 0.5 + Math.sin(a) * 3)) * skyOp).toFixed(2);
        });
        if (!reduce) {
          px += (tx - px) * 0.04;
          py += (ty - py) * 0.04;
          if (stars) stars.style.transform = `translate3d(${(-px * 18).toFixed(2)}px,${(-py * 12).toFixed(2)}px,0) scale(${sc.toFixed(4)})`;
          if (!speck || T - speck.t0 > 9) speck = { t0: T + 1, a0: rnd() * Math.PI * 2 };
          const p = (T - speck.t0) / 6.5;
          if (speckEl) {
            if (p >= 0 && p <= 1) {
              const r = Math.max(size.w, size.h) * 0.6 * (1 - p) + R * p, a = speck.a0 + p * 5;
              const op = Math.min(1, p * 6) * (1 - Math.pow(p, 6));
              speckEl.style.transform = `translate3d(${(r * Math.cos(a) * sc).toFixed(1)}px,${(r * 0.55 * Math.sin(a) * sc).toFixed(1)}px,0) scale(${(1.9 - p * 0.9).toFixed(2)})`;
              speckEl.style.opacity = (op * skyOp).toFixed(2);
            } else speckEl.style.opacity = "0";
          }
        }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    const onScroll = () => { sy = scrollY; };
    const onResize = () => { geom(); lastSy = -1; };
    const ready_t = setTimeout(() => {
      ready = true;
      hz.style.transition = "none";
      lastSy = -1;
    }, reduce ? 0 : 2000);
    // once the planets have faded in, the scroll owns their opacity (their own fade-in transition would make it lag)
    const settle_t = setTimeout(() => {
      settled = true;
      planets.forEach((o) => { o.style.transition = "none"; });
      lastSy = -1;
    }, reduce ? 0 : 3400);
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(ready_t);
      clearTimeout(settle_t);
      removeEventListener("pointermove", onMove);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onResize);
      planets.forEach((o) => {
        o.removeEventListener("pointerenter", holdOn);
        o.removeEventListener("pointerleave", holdOff);
        o.removeEventListener("focus", holdOn);
        o.removeEventListener("blur", holdOff);
      });
    };
  }, [size, bodies]);

  return (
    <div className={`ehp${arrived ? " arrived" : ""}`} style={{ "--ehp-r": `${radiusFor(size.w)}px` }}>
      <header className="ehp-header">
        <div className="ehp-wrap ehp-bar">
          <nav>
            <HeaderTools tier={tier} />
            <HeaderPlans />
            <HeaderLetter />
          </nav>
          <Link className="ehp-brand" href="/">
            <BrandMark className="ehp-dock" />
            The Dynasty Singularity
          </Link>
          <div className="ehp-r">
            {signedIn ? (
              <>
                {/* Night Sky (the game) replaced My Team in the bar (founder, Nov 11 2026); My Team stays in the Tools menu */}
                <SkyTasks />
                <ToolLink href="/account">Account</ToolLink>
              </>
            ) : (
              <>
                <ToolLink className="ehp-in" href="/login">Sign in</ToolLink>
              </>
            )}
            <ThemeToggle inline />
          </div>
        </div>
      </header>

      <section className="ehp-fall" id="hero">
        <div className="ehp-stage" ref={stageRef}>
          <Sky size={size} nextKickoff={nextKickoff} bodies={bodies} />
          <div className="ehp-hz" aria-hidden="true" />
          <div className="ehp-hole" id="main-content">
            <HoleLookup signedIn={signedIn} member={member} />
          </div>
          <Bodies size={size} bodies={bodies} />
          {invited && (
            <p className="ehp-invite" role="status">
              A friend invited you · {discountPct}% off your first payment is saved for you
            </p>
          )}
          <div className="ehp-cue" aria-hidden="true">
            <i />
            DIVE IN
          </div>
        </div>
      </section>

      {/* 2 · the whole site on one page, and a way in (founder, Nov 16 2026) */}
      <section className="ehp-inside ehp-sum" id="ehp-inside">
        <div className="ehp-wrap">
          <div className="ehp-sumhead">
            <div>
              <div className="ehp-k">Overview</div>
              <h2 className="ehp-h">
                Navigate Every League.<br />Your Personal Control Room.
              </h2>
            </div>
          </div>
          <ol className="ehp-sumgrid">
            {SUMMARY.map(([name, say, when, href], i) => (
              <li key={name}>
                <ToolLink href={href}>
                  <span className="no">{String(i + 1).padStart(2, "0")}</span>
                  <span className="when">{when}</span>
                  <span className="name">{name}</span>
                  <span className="say">{say}</span>
                </ToolLink>
              </li>
            ))}
          </ol>
          <div className="ehp-cta">
            {member?.rows?.length ? (
              <>
                <ToolLink className="ehp-go" href="/tools/redraft-rankings">Dive into the Weekly Projections →</ToolLink>
                <a className="ehp-link" href="#pricing">See the plans</a>
              </>
            ) : (
              <>
                <a className="ehp-go" href="#pricing">Get started →</a>
                <span className="ehp-ctanote">Free to start. No card.</span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 3 · the plans */}
      <section className="ehp-orbits" id="pricing">
        <Plans />
      </section>

      {/* 4 · each tool in turn (anchor kept for /#tools links) */}
      <div id="tools" />

      <section className="ehp-dark ehp-chap" id="weekly">
        <div className="ehp-wrap ehp-two">
          <div>
            <div className="ehp-k">01 · Weekly Projection Rankings</div>
            <h2 className="ehp-h">
              Will Your Superstar Fly High or Crash Land?
            </h2>
            <Why k="weekly" />
            <ToolLink className="ehp-link" href="/tools/redraft-rankings">See every player →</ToolLink>
          </div>
          <table className="ehp-wk">
            <thead>
              <tr>
                <th className="l">Player</th>
                <th>Floor</th>
                <th>Median</th>
                <th>Ceiling</th>
                <th className="l">Range</th>
              </tr>
            </thead>
            <tbody>
              {(weekly || []).map((r) => (
                <tr key={r.name}>
                  <td className="l">
                    <span className="nm">{r.name}</span>
                    <span className="sub">{r.pos} · {r.team}{r.opp ? ` · ${r.opp}` : ""}</span>
                  </td>
                  <td className="fl">{fmt1(r.floor)}</td>
                  <td className="md">{fmt1(r.median)}</td>
                  <td className="ce">{fmt1(r.ceiling)}</td>
                  <td className="l"><MiniCurve floor={r.floor} median={r.median} ceiling={r.ceiling} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="ehp-dark ehp-chap" id="dynasty">
        <div className="ehp-wrap ehp-two">
          <div>
            <div className="ehp-k">02 · Dynasty Board</div>
            <h2 className="ehp-h">
              Chart Your Dynasty&apos;s Destination
            </h2>
            <Why k="dynasty" />
            <ToolLink className="ehp-link" href="/tools/draft-board">Dive into the board →</ToolLink>
          </div>
          <ol className="ehp-dy">
            {(dynasty || []).map((r, i, all) => (
              <li key={r.name} className={all[i - 1] && all[i - 1].tier !== r.tier ? "new-tier" : ""}>
                <span className="no">{String(r.rank).padStart(2, "0")}</span>
                <span className="nm">
                  {r.name}
                  <span className="sub">{r.pos} · {r.team} · {r.age.toFixed(1)} yrs</span>
                </span>
                <span className="sc">{r.score.toFixed(1)}</span>
                <span className="tr">Tier {r.tier}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ehp-dark ehp-chap ehp-trio">
        <div className="ehp-wrap">
          <ToolRow items={[["03", "Player Season Simulations", "Map the season. Spot the breakout.", "sims", "/tools/player-simulations", 3]]} />
        </div>
      </section>

      <section className="ehp-dark ehp-chap" id="game-board">
        <div className="ehp-wrap ehp-two">
          <div>
            <div className="ehp-k">04 · {member?.rows?.length ? "The Game Board" : "The Game Board · a sample week"}</div>
            <h2 className="ehp-h">
              Every League on Radar
            </h2>
            <Why k="board" />
            <ToolLink className="ehp-link" href="/my-team">Dive into the Game Board →</ToolLink>
          </div>
          <div>
            <Matchups rows={member?.rows?.length ? member.rows : SAMPLE_ROWS} />
            {!member?.rows?.length && <Alerts items={SAMPLE_ALERTS} sample />}
          </div>
        </div>
      </section>

      <section className="ehp-dark ehp-chap ehp-trio">
        <div className="ehp-wrap">
          <h2 className="ehp-h">More Leagues? <em>More Power!</em></h2>
          <ToolRow
            items={[
              ["05", "The Observatory", "All the numbers. All the charts.", "lab", "/tools/lab", 4],
              ["06", "The Night Sky", "Chase the stars. Build your sky.", "sky", signedIn ? "/account/sky" : joinHref("/account/sky"), 5],
            ]}
          />
        </div>
      </section>

      {/* 5 · a week with the site, as a timeline */}
      <section className="ehp-dark ehp-week" id="week">
        <div className="ehp-wrap">
          <div className="ehp-k">From the Launchpad</div>
          <h2 className="ehp-h">
            Your journey to Dynasty Singularity
          </h2>
          <ol className="ehp-tl">
            {WEEK.map(([day, time, say, tool, href]) => (
              <li key={day}>
                <div className="when">
                  <b>{day}</b>
                  <span>{time}</span>
                </div>
                <i className="tl-dot" aria-hidden="true" />
                <div className="what">
                  <p>{say}</p>
                  <ToolLink className="ehp-link" href={href}>{tool} →</ToolLink>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 6 · the newsletter (the quiz). The FAQ and Member Voices sections were taken out Nov 16 2026 (founder: add later);
          their copy is still in app/faqItems.js and lib/landingCopy.js (TESTIMONIALS) and their CSS (.ehp-faq*, .ehp-quotes*) is kept. */}
      <section className="ehp-dark ehp-letter" id="feed">
        <div className="ehp-wrap ehp-two">
          <div>
            <div className="ehp-k">The Singularity Drive</div>
            <h2 className="ehp-h">
              Find Your <em>Manager Type</em>
            </h2>
            <p className="ehp-lede">Ten questions. Your type, plus the Singularity Drive Newsletter to go beyond the data!</p>
            {posts?.length > 0 && (
              <ul className="ehp-posts">
                {posts.map((p) => (
                  <li key={p.id}>
                    <a href={p.url}>
                      <span>
                        {p.title}
                        {p.subtitle && <small>{p.subtitle}</small>}
                      </span>
                      <em>{new Date(p.published_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" })}</em>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {/* every issue lives on beehiiv's web pages (the newsletter's own address); link to its front page */}
            {posts?.[0]?.from === "beehiiv" && (
              <a className="ehp-nl-go ehp-posts-all" href={new URL(posts[0].url).origin}>Read every issue →</a>
            )}
          </div>
          <ManagerQuiz source="home" />
        </div>
      </section>
    </div>
  );
}
