/* Phirasa charts: hand-built SVG, drawn at the element's real pixel width so every
   hairline and label stays crisp. All data here is illustrative and seeded, so the
   pictures are the same on every visit. */
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const E = (tag, a = {}, p) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const T = (p, x, y, s, cls = "", anchor = "start", extra = {}) => { const t = E("text", { x, y, class: cls, "text-anchor": anchor, ...extra }, p); t.textContent = s; return t; };
  const lin = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const gauss = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const V = n => `var(--${n})`;
  const mark = (e, delay = 0, o) => { e.classList.add("m"); e.style.transitionDelay = `${delay}ms`; if (o != null) e.style.setProperty("--o", o); return e; };
  const draw = (e, delay = 0) => { e.classList.add("d"); e.style.transitionDelay = `${delay}ms`; return e; };
  const pathOf = pts => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const stepOf = pts => pts.map((p, i) => i ? `H${p[0].toFixed(1)}V${p[1].toFixed(1)}` : `M${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const svgOf = (w, h) => E("svg", { width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

  const CHARTS = {
    /* Fig. 1: a unit chart, one mark per person */
    people(w) {
      const narrow = w < 600, cols = w > 900 ? 50 : w > 600 ? 36 : w > 380 ? 24 : 18, rows = 12, cell = w / cols, band = narrow ? 150 : 92;
      const h = band + rows * cell, s = svgOf(w, h), r = rng(7);
      const tints = ["teal", "lilac", "sage", "ochre"];
      const people = [
        [0.10, 1, "a nurse on nights"],
        [0.47, 0, "a first-time investor"],
        [0.88, 2, "a new manager, six weeks in"],
      ].map(([f, row, label]) => ({ idx: row * cols + Math.round(f * (cols - 1)), label }));
      const special = new Map(people.map(p => [p.idx, p.label]));
      for (let i = 0; i < rows * cols; i++) {
        const x = (i % cols + .5) * cell, y = band + (Math.floor(i / cols) + .5) * cell;
        const rad = cell * (.17 + r() * .2), tinted = r() < .11;
        const c = E("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: rad.toFixed(2), fill: tinted ? V(tints[Math.floor(r() * 4)]) : V("ink-2"), "data-tip": `No. ${i + 1}` }, s);
        if (special.has(i)) { c.setAttribute("fill", V("coral")); c.setAttribute("r", (cell * .34).toFixed(2)); c.dataset.tip = `No. ${i + 1}: ${special.get(i)}`; }
        mark(c, Math.min(i * 1.4, 900), special.has(i) ? 1 : tinted ? .95 : (.45 + r() * .45).toFixed(2));
      }
      people.forEach((p, k) => {
        const x = (p.idx % cols + .5) * cell, y = band + (Math.floor(p.idx / cols) + .5) * cell;
        mark(E("circle", { cx: x, cy: y, r: cell * .5, fill: "none", stroke: V("coral"), "stroke-width": 1 }, s), 1000 + k * 150);
        const ty = narrow ? band - [74, 18, 128][k] : band - 38;
        draw(E("path", { d: `M${x},${y - cell * .5}V${ty + 8}`, stroke: V("coral"), "stroke-width": 1, fill: "none" }, s), 1100 + k * 150);
        const anchor = k === 2 ? "end" : k === 1 && narrow ? "middle" : "start", dx = anchor === "end" ? 4 : anchor === "start" ? -4 : 0;
        mark(T(s, x + dx, ty - 18, `No. ${p.idx + 1}`, "", anchor), 1300 + k * 150);
        mark(T(s, x + dx, ty, p.label, "note", anchor), 1300 + k * 150);
      });
      return s;
    },

    /* Fig. 2: person + model beats either alone */
    loop(w) {
      const h = clamp(w * .6, 240, 340), m = { l: 38, r: w < 480 ? 96 : 128, t: 14, b: 32 }, s = svgOf(w, h);
      const x = lin(0, 24, m.l, w - m.r), y = lin(60, 100, h - m.b, m.t), r = rng(11);
      [60, 70, 80, 90, 100].forEach(v => { E("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: v === 60 ? "ax" : "grid" }, s); T(s, m.l - 8, y(v) + 4, `${v}%`, "", "end"); });
      [0, 6, 12, 18, 24].forEach(v => T(s, x(v), h - m.b + 18, v ? `wk ${v}` : "start", "", "middle"));
      const series = [
        ["Model alone", "lilac", t => 62 + 24 * (1 - Math.exp(-t / 3)), 1.4],
        ["Person alone", "teal", t => 74 + 6 * (1 - Math.exp(-t / 10)), 1.4],
        ["Person + model", "ochre", t => 70 + 24 * (1 - Math.exp(-t / 5)), 2.4],
      ];
      series.forEach(([name, col, f, sw], k) => {
        const vals = Array.from({ length: 25 }, (_, t) => clamp(f(t) + gauss(r) * .9, 60, 100)), pts = vals.map((v, t) => [x(t), y(v)]);
        draw(E("path", { d: pathOf(pts), fill: "none", stroke: V(col), "stroke-width": sw, "stroke-linejoin": "round" }, s), k * 250);
        pts.forEach((p, t) => { if (k === 2 || t === 24) mark(E("circle", { cx: p[0], cy: p[1], r: t === 24 ? 3.5 : 2, fill: V(col), "data-tip": `${name}, week ${t}: ${Math.round(vals[t])}%` }, s), 1300 + t * 20); });
        const end = pts[24];
        mark(T(s, end[0] + 10, end[1] + 4, name, "lab", "start", { fill: V(col) }), 1700);
      });
      return s;
    },

    /* Fig. 3: calibration before and after an audit */
    calibration(w) {
      const side = Math.min(w - 52, 360), m = { l: 42, t: 10, b: 36 }, h = side + m.t + m.b, s = svgOf(w, h), r = rng(5);
      const x = lin(0, 1, m.l, m.l + side), y = lin(0, 1, m.t + side, m.t);
      [0, .25, .5, .75, 1].forEach(v => {
        E("line", { x1: x(0), x2: x(1), y1: y(v), y2: y(v), class: v ? "grid" : "ax" }, s);
        E("line", { x1: x(v), x2: x(v), y1: y(0), y2: y(1), class: v ? "grid" : "ax" }, s);
        if (v % .5 === 0) { T(s, m.l - 8, y(v) + 4, `${v * 100}%`, "", "end"); T(s, x(v), y(0) + 18, `${v * 100}%`, "", "middle"); }
      });
      T(s, x(1), y(0) + 32, "predicted →", "", "end");
      T(s, x(0) + 6, y(1) + 12, "observed ↑", "", "start");
      E("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), stroke: V("ink-3"), "stroke-dasharray": "4 4" }, s);
      for (let i = 0; i < 10; i++) {
        const p = .05 + i * .1, before = clamp(.5 + (p - .5) * .5 + gauss(r) * .03, .02, .98), after = clamp(p + gauss(r) * .015, .02, .98);
        draw(E("line", { x1: x(p), y1: y(before), x2: x(p), y2: y(after), stroke: V("rule"), "stroke-width": 1 }, s), 400 + i * 60);
        E("line", { x1: x(p), x2: x(p), y1: y(after - .035), y2: y(after + .035), stroke: V("teal"), "stroke-width": 1 }, s);
        mark(E("circle", { cx: x(p), cy: y(before), r: 3.6, fill: V("paper"), stroke: V("coral"), "stroke-width": 1.4, "data-tip": `Before: said ${Math.round(p * 100)}%, happened ${Math.round(before * 100)}%` }, s), i * 60);
        mark(E("circle", { cx: x(p), cy: y(after), r: 3.6, fill: V("teal"), "data-tip": `After: said ${Math.round(p * 100)}%, happened ${Math.round(after * 100)}%` }, s), 900 + i * 60);
      }
      const lx = x(1) + 28;
      if (w - lx > 150) {
        const g = E("g", {}, s);
        E("circle", { cx: lx + 4, cy: m.t + 18, r: 3.6, fill: V("paper"), stroke: V("coral"), "stroke-width": 1.4 }, g); T(g, lx + 16, m.t + 22, "before the audit", "lab");
        E("circle", { cx: lx + 4, cy: m.t + 40, r: 3.6, fill: V("teal") }, g); T(g, lx + 16, m.t + 44, "after", "lab");
        ["Overconfident at both ends:", "it said 95% when the truth", "was nearer 75%."].forEach((t, i) => T(g, lx, m.t + 92 + i * 20, t, "note"));
        mark(g, 1300);
      }
      return s;
    },

    /* Fig. 4: an annotated scatter */
    thick(w) {
      const h = clamp(w * .62, 260, 380), m = { l: 26, r: 10, t: 22, b: 30 }, s = svgOf(w, h), r = rng(21);
      const x = lin(0, 10, m.l, w - m.r), y = lin(0, 10, h - m.b, m.t);
      E("line", { x1: m.l, x2: w - m.r, y1: y(0), y2: y(0), class: "ax" }, s);
      E("line", { x1: m.l, x2: m.l, y1: y(0), y2: y(10), class: "ax" }, s);
      T(s, w - m.r, h - 8, "how often they use it →", "", "end");
      T(s, m.l + 8, m.t - 8, "how much they trust it ↑", "");
      const pts = [];
      for (let i = 0; i < 170; i++) { const a = r() * 10; pts.push([a, clamp(2.2 + .62 * a + gauss(r) * 1.05, .3, 9.8)]); }
      const odd = Array.from({ length: 9 }, () => [clamp(8.4 + gauss(r) * .45, 7, 9.8), clamp(1.7 + gauss(r) * .45, .4, 3)]);
      const n = pts.length, mx = pts.reduce((a, p) => a + p[0], 0) / n, my = pts.reduce((a, p) => a + p[1], 0) / n;
      let sxy = 0, sxx = 0, syy = 0; pts.forEach(([a, b]) => { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; });
      const slope = sxy / sxx, icpt = my - slope * mx, corr = sxy / Math.sqrt(sxx * syy);
      draw(E("path", { d: `M${x(0)},${y(icpt)}L${x(10)},${y(icpt + slope * 10)}`, stroke: V("ink-3"), "stroke-dasharray": "5 4", fill: "none" }, s), 300);
      pts.forEach((p, i) => mark(E("circle", { cx: x(p[0]), cy: y(p[1]), r: 2.6, fill: V("ink-2"), "data-tip": `Use ${p[0].toFixed(1)}, trust ${p[1].toFixed(1)}` }, s), i * 4, .7));
      odd.forEach((p, i) => mark(E("circle", { cx: x(p[0]), cy: y(p[1]), r: 3.6, fill: V("coral"), "data-tip": "Heavy use, low trust" }, s), 900 + i * 40));
      const cx = x(8.4), cy = y(1.7), rx = Math.max(28, (x(1.2) - x(0))), ry = Math.max(20, y(0) - y(1.05));
      draw(E("ellipse", { cx, cy, rx, ry, fill: "none", stroke: V("coral"), "stroke-dasharray": "3 3" }, s), 1200);
      const lines = w < 520 ? ["Use it daily, trust it least.", "The data finds them;", "interviews explain them."] : ["Use it daily, trust it least.", "The data finds them; interviews explain them."];
      if (w < 520) {
        const nx = m.l + 10, ny = m.t + 44;
        lines.forEach((t, i) => mark(T(s, nx, ny + i * 19, t, "note", "start"), 1500));
        draw(E("path", { d: `M${nx + 150},${ny + 42}L${cx},${cy - ry}`, stroke: V("coral"), "stroke-dasharray": "3 3", fill: "none" }, s), 1500);
      } else {
        const nx = cx - rx - 14, ny = cy - (lines.length - 1) * 9;
        lines.forEach((t, i) => mark(T(s, nx, ny + i * 19, t, "note", "end"), 1500));
      }
      mark(T(s, m.l + 8, m.t + 14, `r = ${corr.toFixed(2)} · n = ${n + odd.length}`, ""), 1600);
      return s;
    },

    /* small multiples, one per field */
    nudge(w) {
      const h = 130, m = { l: 4, r: 4, t: 12, b: 20 }, s = svgOf(w, h);
      const x = lin(0, 1, m.l, w - m.r), y = lin(0, 1, h - m.b, m.t);
      E("line", { x1: m.l, x2: w - m.r, y1: y(0), y2: y(0), class: "ax" }, s);
      [.5, 1].forEach(v => E("line", { x1: m.l, x2: w - m.r, y1: y(v), y2: y(v), class: "grid" }, s));
      const curve = c => Array.from({ length: 41 }, (_, i) => { const t = i / 40; return [x(t), y(1 / (1 + Math.exp(-(t - c) * 11)))]; });
      draw(E("path", { d: pathOf(curve(.66)), fill: "none", stroke: V("ink-3"), "stroke-dasharray": "3 3" }, s));
      draw(E("path", { d: pathOf(curve(.36)), fill: "none", stroke: V("ochre"), "stroke-width": 2 }, s), 300);
      const a = x(.62), b = x(.4), yy = y(.5);
      draw(E("path", { d: `M${a},${yy}L${b + 6},${yy}M${b + 12},${yy - 4}L${b + 5},${yy}L${b + 12},${yy + 4}`, fill: "none", stroke: V("ink"), "stroke-width": 1 }, s), 900);
      mark(T(s, a + 6, yy + 4, "nudge", "lab", "start"), 1100);
      T(s, m.l, h - 4, "effort");
      T(s, w - m.r, h - 4, "chose it", "", "end");
      return s;
    },
    retention(w) {
      const h = 130, m = { l: 4, r: 4, t: 12, b: 20 }, s = svgOf(w, h);
      const x = lin(0, 12, m.l, w - m.r), y = lin(0, 1, h - m.b, m.t);
      E("line", { x1: m.l, x2: w - m.r, y1: y(0), y2: y(0), class: "ax" }, s);
      E("line", { x1: m.l, x2: w - m.r, y1: y(.5), y2: y(.5), class: "grid" }, s);
      const steps = tau => Array.from({ length: 13 }, (_, t) => [x(t), y(Math.exp(-t / tau))]);
      draw(E("path", { d: stepOf(steps(30)), fill: "none", stroke: V("teal"), "stroke-width": 2 }, s));
      draw(E("path", { d: stepOf(steps(9)), fill: "none", stroke: V("ink-3"), "stroke-dasharray": "3 3" }, s), 300);
      mark(T(s, w - m.r, y(Math.exp(-12 / 30)) + 15, "with support", "lab", "end", { fill: V("teal") }), 900);
      mark(T(s, w - m.r, y(Math.exp(-12 / 9)) + 15, "without", "", "end"), 900);
      T(s, m.l, h - 4, "month 0");
      T(s, w - m.r, h - 4, "12", "", "end");
      return s;
    },
    workflow(w) {
      const h = 130, m = { l: 74, r: 8, t: 10, b: 20 }, s = svgOf(w, h);
      const x = lin(0, 20, m.l, w - m.r);
      const rows = [["design A", 6, 11, 19, "ink-3"], ["design B", 4, 7, 12, "lilac"], ["co-designed", 3, 5, 8, "ochre"]];
      [0, 10, 20].forEach(v => { E("line", { x1: x(v), x2: x(v), y1: m.t, y2: h - m.b, class: v ? "grid" : "ax" }, s); T(s, x(v), h - 4, v ? `${v}m` : "0", "", "middle"); });
      rows.forEach(([name, lo, med, hi, col], i) => {
        const yy = m.t + 16 + i * 32;
        T(s, m.l - 8, yy + 4, name, i === 2 ? "lab" : "", "end");
        draw(E("line", { x1: x(lo), x2: x(hi), y1: yy, y2: yy, stroke: V(col), "stroke-width": 2 }, s), i * 200);
        [lo, hi].forEach(v => E("line", { x1: x(v), x2: x(v), y1: yy - 4, y2: yy + 4, stroke: V(col) }, s));
        mark(E("circle", { cx: x(med), cy: yy, r: 4, fill: V(col), stroke: V("paper"), "stroke-width": 1.5, "data-tip": `${name}: ${med} min typical, ${lo}-${hi} range` }, s), 600 + i * 200);
      });
      return s;
    },
    audit(w) {
      const h = 130, m = { l: 26, t: 18 }, s = svgOf(w, h), r = rng(3);
      const cols = ["err", "fp", "fn", "cal"], cw = (w - m.l) / 4, ch = (h - m.t - 2) / 5;
      cols.forEach((c, j) => T(s, m.l + (j + .5) * cw, 11, c, "", "middle"));
      for (let i = 0; i < 5; i++) {
        T(s, m.l - 6, m.t + (i + .5) * ch + 4, `G${i + 1}`, "", "end");
        for (let j = 0; j < 4; j++) {
          const v = clamp((i === 3 ? .55 : .12) + r() * .32 + (i === 3 && j === 2 ? .3 : 0), 0, 1);
          mark(E("rect", { x: m.l + j * cw + 1, y: m.t + i * ch + 1, width: cw - 2, height: ch - 2, fill: V("coral"), "data-tip": `Group ${i + 1}, ${cols[j]}: gap ${(v * 10).toFixed(1)} pts` }, s), (i * 4 + j) * 40, (.1 + v * .85).toFixed(2));
        }
      }
      return s;
    },
    affect(w) {
      const h = 130, s = svgOf(w, h), r = rng(9), R = Math.min(w / 2 - 34, h / 2 - 12), cx = w / 2, cy = h / 2;
      E("circle", { cx, cy, r: R, fill: "none", stroke: V("rule") }, s);
      E("line", { x1: cx - R, x2: cx + R, y1: cy, y2: cy, class: "grid" }, s);
      E("line", { x1: cx, x2: cx, y1: cy - R, y2: cy + R, class: "grid" }, s);
      T(s, cx + R + 4, cy + 4, "good"); T(s, cx - R - 4, cy + 4, "bad", "", "end");
      T(s, cx, cy - R - 3, "energetic", "", "middle"); T(s, cx, cy + R + 10, "calm", "", "middle");
      const moods = [["excited", 1, -1, "ochre"], ["tense", -1, -1, "coral"], ["low", -1, 1, "lilac"], ["content", 1, 1, "teal"]];
      moods.forEach(([name, sx, sy, col], k) => {
        for (let i = 0; i < 10; i++) {
          const a = clamp(.5 + gauss(r) * .18, .12, .9), b = clamp(.5 + gauss(r) * .18, .12, .9);
          const px = cx + sx * a * R * .72, py = cy + sy * b * R * .72;
          mark(E("circle", { cx: px, cy: py, r: 2.6, fill: V(col), "data-tip": name }, s), k * 160 + i * 25, .9);
        }
      });
      return s;
    },

    /* Fig. 5: the loop */
    cycle(w) {
      const side = Math.min(w, 400), h = side, s = svgOf(w, h), cx = w / 2, cy = h / 2, R = side * (w < 420 ? .25 : .3), sw = Math.max(8, side * .03);
      const steps = [["01", "Listen", "teal"], ["02", "Measure", "ochre"], ["03", "Build together", "lilac"], ["04", "Audit", "coral"]];
      const gap = .07, start0 = -Math.PI / 2;
      E("circle", { cx, cy, r: R, fill: "none", stroke: V("rule-soft"), "stroke-width": 1 }, s);
      steps.forEach(([n, name, col], i) => {
        const a0 = start0 + i * Math.PI / 2 + gap, a1 = start0 + (i + 1) * Math.PI / 2 - gap;
        const [x0, y0] = polar(cx, cy, R, a0), [x1, y1] = polar(cx, cy, R, a1);
        draw(E("path", { d: `M${x0},${y0}A${R},${R} 0 0 1 ${x1},${y1}`, fill: "none", stroke: V(col), "stroke-width": sw }, s), i * 380);
        const [ax, ay] = polar(cx, cy, R, a1 + .045), t1 = polar(cx, cy, R + sw * .8, a1 - .01), t2 = polar(cx, cy, R - sw * .8, a1 - .01);
        mark(E("path", { d: `M${t1}L${ax},${ay}L${t2}Z`, fill: V(col) }, s), i * 380 + 380);
        const mid = (a0 + a1) / 2, [lx, ly] = polar(cx, cy, R + sw + 22, mid), anchor = Math.cos(mid) > .3 ? "start" : Math.cos(mid) < -.3 ? "end" : "middle";
        mark(T(s, lx, ly - 4, n, "", anchor), i * 380 + 200);
        mark(T(s, lx, ly + 13, name, "lab", anchor), i * 380 + 200);
      });
      mark(T(s, cx, cy - 2, "and again", "note", "middle"), 1600);
      mark(T(s, cx, cy + 16, "every project", "", "middle"), 1600);
      return s;
    },
  };

  /* the logo: the Arabic word firasa (Reem Kufi) sampled into thin vertical bars on a baseline,
     so it reads as a small bar chart; its letter dots become the chart's data points. The
     lowercase wordmark shares the baseline and the ink. */
  async function logo(host) {
    const sans = '700 100px "Schibsted Grotesk"';
    try { await Promise.all([document.fonts.load('700 200px "Reem Kufi"'), document.fonts.load(sans)]); } catch (_) { return; }
    if (!document.fonts.check('700 200px "Reem Kufi"')) return;
    const fs = 240, W = 960, H = 600, base = 380, step = 15, bw = 9;
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    ctx.font = `700 ${fs}px "Reem Kufi"`; ctx.textAlign = "center"; ctx.direction = "rtl";
    ctx.fillText("فراسة", W / 2, base);
    const a = ctx.getImageData(0, 0, W, H).data, ink = p => a[p * 4 + 3] >= 128, P = W * H;
    /* pixel components, to tell the letter dots from the letters */
    const lab = new Int32Array(P).fill(-1), comps = [];
    for (let p = 0; p < P; p++) {
      if (!ink(p) || lab[p] >= 0) continue;
      const id = comps.length, o = { n: 0, x0: 1e9, x1: -1, y0: 1e9, y1: -1, sx: 0, sy: 0 }, st = [p]; lab[p] = id;
      while (st.length) { const q = st.pop(), qx = q % W, qy = (q / W) | 0; o.n++; o.sx += qx; o.sy += qy;
        o.x0 = Math.min(o.x0, qx); o.x1 = Math.max(o.x1, qx); o.y0 = Math.min(o.y0, qy); o.y1 = Math.max(o.y1, qy);
        for (const nb of [q - 1, q + 1, q - W, q + W]) if (nb >= 0 && nb < P && Math.abs((nb % W) - qx) <= 1 && lab[nb] < 0 && ink(nb)) { lab[nb] = id; st.push(nb); } }
      comps.push(o);
    }
    const big = Math.max(...comps.map(o => o.n));
    comps.forEach(o => { const w = o.x1 - o.x0 + 1, h = o.y1 - o.y0 + 1; o.dot = o.n < big * .08 && Math.max(w, h) / Math.min(w, h) < 2.2; });
    const letters = comps.filter(o => !o.dot);
    const X0 = Math.min(...letters.map(o => o.x0)), X1 = Math.max(...letters.map(o => o.x1)), top = Math.min(...letters.map(o => o.y0)), bottom = Math.max(...comps.map(o => o.y1));
    /* bars: one per column, from the baseline up to the word's outline (and down for the tails),
       so the word survives only as the silhouette of a bar chart */
    const bars = [], letterInk = p => ink(p) && !comps[lab[p]].dot, jr = rng(12);
    for (let x = X0 + step / 2; x <= X1; x += step) {
      let hi = -1, lo = -1;
      for (let y = top; y <= bottom; y++) if ([-4, -2, 0, 2, 4].some(dx => letterInk(y * W + Math.round(x + dx)))) { if (hi < 0) hi = y; lo = y; }
      const j = (jr() - .5) * 10;
      if (hi < 0 || hi >= base - 2) bars.push([x, base - 8 - jr() * 14, base]);          /* a gap between letters: a low bar */
      else bars.push([x, Math.min(base - 8, hi + j), base]);
      if (lo > base + 6) bars.push([x, base, lo + j * .5]);
    }
    /* wordmark: its ascender height matches the alif */
    const alif = base - top, wf = alif / .74, gap = wf * .42;
    ctx.font = `700 ${wf}px "Schibsted Grotesk"`;
    const word = "phirasa", ls = -.035 * wf, ww = ctx.measureText(word).width + ls * (word.length - 1);
    const vx = X0 - 2, vy = top - 4, vw = (X1 - X0) + 4 + gap + ww, vh = Math.max(bottom, base + wf * .24) - vy + 6;
    const s = E("svg", { viewBox: `${vx} ${vy} ${vw} ${vh}`, role: "img", "aria-label": "Phirasa" });
    E("line", { x1: X0 - 2, x2: X1 + 2, y1: base + .5, y2: base + .5, stroke: V("ink-3"), "stroke-width": 1.6 }, s);
    const parts = [];
    bars.forEach(([x, y0, y1]) => parts.push(E("rect", { x: (x - bw / 2).toFixed(1), y: y0, width: bw, height: y1 - y0, fill: V("ink") }, s)));
    comps.filter(o => o.dot).forEach(o => parts.push(E("circle", { cx: (o.sx / o.n).toFixed(1), cy: (o.sy / o.n).toFixed(1), r: (Math.sqrt(o.n / Math.PI) * .62).toFixed(1), fill: V("ochre") }, s)));
    const t = E("text", { x: X1 + gap, y: base, "font-family": '"Schibsted Grotesk", sans-serif', "font-weight": 700, "font-size": wf.toFixed(1), "letter-spacing": ls.toFixed(2), fill: V("ink") }, s);
    t.textContent = word;
    if (!reduce) parts.forEach(p => { const px = +(p.getAttribute("x") || p.getAttribute("cx")); p.style.opacity = 0; p.style.transition = `opacity .35s ease ${Math.round((X1 - px) * .9)}ms`; });
    host.replaceChildren(s);
    if (!reduce) { void s.getBoundingClientRect(); setTimeout(() => parts.forEach(p => p.style.opacity = 1), 30); }
  }

  /* mount, redraw on width change, reveal once on screen */
  const seen = new WeakSet();
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { seen.add(e.target); e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .2 });
  function render(el) {
    const w = Math.floor(el.clientWidth); if (!w || el._w === w) return; el._w = w;
    const s = CHARTS[el.dataset.chart](w);
    el.classList.remove("in"); el.replaceChildren(s);
    s.querySelectorAll(".d").forEach(p => { const L = p.getTotalLength ? Math.ceil(p.getTotalLength()) + 1 : 2000; p.style.setProperty("--len", L); });
    if (reduce || seen.has(el)) { void el.offsetWidth; el.classList.add("in"); }
  }
  const ro = new ResizeObserver(es => es.forEach(e => render(e.target)));
  const all = () => document.querySelectorAll(".chart[data-chart]").forEach(el => { render(el); ro.observe(el); if (!reduce) io.observe(el); });
  document.fonts.ready.then(all);
  document.querySelectorAll("[data-logo]").forEach(logo);

  /* one tooltip for every mark */
  const tip = document.querySelector(".tip");
  document.addEventListener("pointermove", e => {
    const t = e.target.closest && e.target.closest("[data-tip]");
    if (!t) { tip.classList.remove("on"); return; }
    tip.textContent = t.dataset.tip; tip.style.left = `${e.clientX}px`; tip.style.top = `${e.clientY}px`; tip.classList.add("on");
  });
  document.getElementById("year").textContent = new Date().getFullYear();
})();
