// The Singularity Drive's link-preview picture (beehiiv's "Default thumbnail preview", 1200 x 630; also saved at 2x).
// Dark site palette, the DS mark, the newsletter's name. Run from web/: node scripts/make-newsletter-card.mjs -> brand/
import { ImageResponse } from "next/og.js";
import { createElement as h } from "react";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { MARK_DISC, MARK_SPIRAL, MARK_BALL, MARK_DS, MARK_DISC_DS, MARK_STROKE } from "../lib/brandMark.js";

const W = 2400, H = 1260; // drawn at 2x, then scaled down for the 1200 x 630 file
const C = { void: "#0B0B0B", bone: "#ECE7DC", dim: "#A39E92", ember: "#E8643F", cobalt: "#4C7DF0", rule: "#27251F" };
const font = (f) => readFile(`assets/og-fonts/${f}`);
const fonts = [
  { name: "BS", data: await font("BigShoulders-800.ttf"), weight: 800 },
  { name: "BS", data: await font("BigShoulders-600.ttf"), weight: 600 },
  { name: "MM", data: await font("MartianMono-400.ttf"), weight: 400 },
];

const M = 760; // the mark's box
const markSvg = (M, weight = 0.6) => h("svg", { width: M, height: M, viewBox: "0 0 40 40" },
  h("path", { d: MARK_SPIRAL, fill: "none", stroke: C.cobalt, strokeWidth: MARK_STROKE * weight, strokeLinecap: "round" }),
  h("circle", { cx: MARK_DISC.cx, cy: MARK_DISC.cy, r: MARK_DISC.r, fill: C.bone }),
  h("path", { d: MARK_DS, transform: MARK_DISC_DS.transform, fill: C.void }),
  h("g", { transform: MARK_BALL.transform },
    h("path", { d: MARK_BALL.d, fill: C.cobalt }),
    h("path", { d: MARK_BALL.laces, stroke: C.void, strokeWidth: 0.16, strokeLinecap: "round", fill: "none" })));
const mark = markSvg(M);

const text = (s, style) => h("div", { style: { display: "flex", ...style } }, s);
const card = h("div", { style: { width: W, height: H, display: "flex", alignItems: "center", background: C.void, padding: "0 150px", gap: 110, borderTop: `12px solid ${C.ember}` } },
  mark,
  h("div", { style: { display: "flex", flexDirection: "column", flex: 1 } },
    text("DYNASTY SINGULARITY · EVERY TUESDAY", { fontFamily: "MM", fontSize: 34, letterSpacing: 4, color: C.ember, marginBottom: 40 }),
    text("THE", { fontFamily: "BS", fontWeight: 800, fontSize: 150, lineHeight: 0.9, color: C.bone, letterSpacing: 6 }),
    text("SINGULARITY", { fontFamily: "BS", fontWeight: 800, fontSize: 210, lineHeight: 0.9, color: C.bone, letterSpacing: 4 }),
    text("DRIVE", { fontFamily: "BS", fontWeight: 800, fontSize: 210, lineHeight: 0.9, color: C.bone, letterSpacing: 4 }),
    h("div", { style: { display: "flex", width: 260, height: 4, background: C.rule, margin: "52px 0 40px" } }),
    text("Journey into your Dynasty Singularity!", { fontFamily: "MM", fontSize: 38, lineHeight: 1.5, color: C.dim, maxWidth: 1300 })));

const buf = Buffer.from(await new ImageResponse(card, { width: W, height: H, fonts }).arrayBuffer());
await writeFile("../brand/singularity-drive-2400x1260.png", buf);
await sharp(buf).resize(1200, 630, { kernel: "lanczos3" }).png().toFile("../brand/singularity-drive-1200x630.png");
console.log("brand/singularity-drive-1200x630.png and -2400x1260.png");

// The square version (founder, Dec 6 2026): the words stacked, the logo smaller beside DRIVE. 2048 x 2048, plus 1080.
const S = 2048, BIG = 300;
const square = h("div", { style: { width: S, height: S, display: "flex", flexDirection: "column", justifyContent: "center", background: C.void, padding: "0 170px", borderTop: `20px solid ${C.ember}` } },
  text("DYNASTY SINGULARITY · EVERY TUESDAY", { fontFamily: "MM", fontSize: 50, letterSpacing: 6, color: C.ember, marginBottom: 60 }),
  text("THE", { fontFamily: "BS", fontWeight: 800, fontSize: 210, lineHeight: 0.9, color: C.bone, letterSpacing: 8 }),
  text("SINGULARITY", { fontFamily: "BS", fontWeight: 800, fontSize: BIG, lineHeight: 0.9, color: C.bone, letterSpacing: 6 }),
  h("div", { style: { display: "flex", alignItems: "center", gap: 56 } },
    text("DRIVE", { fontFamily: "BS", fontWeight: 800, fontSize: BIG, lineHeight: 0.9, color: C.bone, letterSpacing: 6 }),
    markSvg(330, 1)),
  h("div", { style: { display: "flex", width: 380, height: 6, background: C.rule, margin: "80px 0 60px" } }),
  text("Journey into your Dynasty Singularity!", { fontFamily: "MM", fontSize: 56, lineHeight: 1.5, color: C.dim }));
const sq = Buffer.from(await new ImageResponse(square, { width: S, height: S, fonts }).arrayBuffer());
await writeFile("../brand/singularity-drive-square-2048.png", sq);
await sharp(sq).resize(1080, 1080, { kernel: "lanczos3" }).png().toFile("../brand/singularity-drive-square-1080.png");
console.log("brand/singularity-drive-square-2048.png and -1080.png");

// The email header (founder, Dec 6 2026): a wide, short strip for the top of every Singularity Drive email. Emails show it ~600px wide, so it is drawn at 2400 x 720 and saved at
// 1200 x 360 (2x for sharp phone screens). The name on one line, the mark at the left.
const EW = 2400, EH = 720;
const header = h("div", { style: { width: EW, height: EH, display: "flex", alignItems: "center", background: C.void, padding: "0 130px", gap: 90, borderTop: `14px solid ${C.ember}` } },
  markSvg(480),
  h("div", { style: { display: "flex", flexDirection: "column", flex: 1 } },
    text("DYNASTY SINGULARITY · EVERY TUESDAY", { fontFamily: "MM", fontSize: 34, letterSpacing: 4, color: C.ember, marginBottom: 34 }),
    text("THE SINGULARITY DRIVE", { fontFamily: "BS", fontWeight: 800, fontSize: 168, lineHeight: 0.9, color: C.bone, letterSpacing: 4 }),
    h("div", { style: { display: "flex", width: 220, height: 4, background: C.rule, margin: "40px 0 30px" } }),
    text("Journey into your Dynasty Singularity!", { fontFamily: "MM", fontSize: 36, color: C.dim })));
const hb = Buffer.from(await new ImageResponse(header, { width: EW, height: EH, fonts }).arrayBuffer());
await writeFile("../brand/singularity-drive-email-header-2400x720.png", hb);
await sharp(hb).resize(1200, 360, { kernel: "lanczos3" }).png().toFile("../brand/singularity-drive-email-header-1200x360.png");
console.log("brand/singularity-drive-email-header-1200x360.png and -2400x720.png");
