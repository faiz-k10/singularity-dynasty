"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The Night Sky's first-visit tour (founder, Dec 6 2026: "its purpose isn't clear ... give it a 30-second first-visit tour"). Five steps,
// six seconds each, that walk the page in plain words: what the stars are for and where they lead. Each step scrolls its part of the page
// into view and lights it. Plays once per browser (Skip ends it), and "Take the tour" plays it again.
const STEPS = [
  { at: "sky-earn", h: "Use the tools, earn stars", p: "Every day, each thing you do on the site (open the Game Board, the rankings, a comparison, a share) is worth a star. The list here and in the header shows what's left today." },
  { at: ".sky-panel-fill", h: "Stars fill your sky", p: "Each star lands in one of four constellations. Finish them this season to unlock skins, including one that's only ever available this season." },
  { at: ".sky-panel-fill", h: "The core collapses into finds", p: "Every few stars, the black hole in the middle collapses and leaves something behind: an asteroid, a planet, a nebula. Point the telescope to see what it is." },
  { at: "sky-cat", h: "Fill your catalog", p: "Finds go into your catalog. Complete a set and you get a power-up, like double stars for a day." },
  { at: "sky-season", h: "Climb the season ladder", p: "Points add up over the NFL season: skins, card frames, free picks, and at the top a free month of your plan. Nothing is for sale; it's all earned." },
];
const STEP_MS = 6000;
const KEY = "sky.tour.v1";

const find = (at) => (at.startsWith(".") ? document.querySelector(at) : document.getElementById(at)?.closest("section") || document.getElementById(at));

export default function SkyTour() {
  const [step, setStep] = useState(-1); // -1 = not showing
  const [paused, setPaused] = useState(false);
  const lit = useRef(null);

  const end = useCallback(() => {
    setStep(-1);
    try { localStorage.setItem(KEY, "1"); } catch {}
  }, []);

  // first visit: start once the page has painted
  useEffect(() => {
    let seen = true;
    try { seen = localStorage.getItem(KEY) === "1"; } catch {}
    if (seen) return undefined;
    const t = setTimeout(() => setStep(0), 700);
    return () => clearTimeout(t);
  }, []);

  // light the step's part of the page and bring it into view
  useEffect(() => {
    lit.current?.classList.remove("sky-tour-lit");
    if (step < 0) return;
    const el = find(STEPS[step].at);
    if (el) {
      el.classList.add("sky-tour-lit");
      lit.current = el;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }, [step]);
  useEffect(() => () => lit.current?.classList.remove("sky-tour-lit"), []);

  // auto-advance (paused while the pointer or focus is on the card)
  useEffect(() => {
    if (step < 0 || paused) return undefined;
    const t = setTimeout(() => (step + 1 < STEPS.length ? setStep(step + 1) : end()), STEP_MS);
    return () => clearTimeout(t);
  }, [step, paused, end]);

  useEffect(() => {
    if (step < 0) return undefined;
    const onKey = (e) => e.key === "Escape" && end();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, end]);

  if (step < 0) {
    return (
      <button type="button" className="btn-ghost sky-tour-replay" onClick={() => { setPaused(false); setStep(0); }}>
        Take the tour
      </button>
    );
  }
  const s = STEPS[step];
  return (
    <div className="sky-tour" role="dialog" aria-live="polite" aria-label="Night Sky tour"
      onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="sky-tour-bars" aria-hidden="true">
        {STEPS.map((_, i) => (
          <i key={i} className={i < step ? "is-done" : i === step ? `is-now${paused ? " is-paused" : ""}` : ""} style={i === step ? { "--ms": `${STEP_MS}ms` } : undefined} />
        ))}
      </div>
      <p className="sky-tour-n mono">{step + 1} / {STEPS.length}</p>
      <h2 className="sky-tour-h">{s.h}</h2>
      <p className="sky-tour-p">{s.p}</p>
      <div className="sky-tour-btns">
        <button type="button" className="lab-copy" onClick={end}>Skip</button>
        {step > 0 && <button type="button" className="lab-copy" onClick={() => setStep(step - 1)}>Back</button>}
        <button type="button" className="btn-primary" onClick={() => (step + 1 < STEPS.length ? setStep(step + 1) : end())}>
          {step + 1 < STEPS.length ? "Next" : "Got it"}
        </button>
      </div>
    </div>
  );
}
