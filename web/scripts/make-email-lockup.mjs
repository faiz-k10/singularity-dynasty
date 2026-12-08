// The brand lockup for the top of the site's account emails (Supabase confirm / reset, Dec 7 2026): email apps don't load web fonts, so the
// logo + DYNASTY SINGULARITY in Big Shoulders 600 (the landing bar's .ehp-brand) is a picture. Dark card colour of the email template
// (#131210), drawn at 4x and trimmed to its ink. Run from web/: node scripts/make-email-lockup.mjs -> public/brand/email-lockup.png
import { ImageResponse } from "next/og.js";
import { createElement as h } from "react";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { MARK_DISC, MARK_SPIRAL, MARK_BALL, MARK_DS, MARK_DISC_DS, MARK_STROKE } from "../lib/brandMark.js";

const C = { bg: "#131210", bone: "#ECE7DC", void: "#0B0B0B", cobalt: "#4C7DF0" };
const fonts = [{ name: "BS", data: await readFile("assets/og-fonts/BigShoulders-600.ttf"), weight: 600 }];
const S = 4; // drawn at 4x
const M = 64 * S;
const mark = h("svg", { width: M, height: M, viewBox: "0 0 40 40" },
  h("path", { d: MARK_SPIRAL, fill: "none", stroke: C.cobalt, strokeWidth: MARK_STROKE * 0.8, strokeLinecap: "round" }),
  h("circle", { cx: MARK_DISC.cx, cy: MARK_DISC.cy, r: MARK_DISC.r, fill: C.bone }),
  h("path", { d: MARK_DS, transform: MARK_DISC_DS.transform, fill: C.void }),
  h("g", { transform: MARK_BALL.transform },
    h("path", { d: MARK_BALL.d, fill: C.cobalt }),
    h("path", { d: MARK_BALL.laces, stroke: C.void, strokeWidth: 0.16, strokeLinecap: "round", fill: "none" })));
const FS = 30 * S;
const W = 640 * S, H = 100 * S;
const art = h("div", { style: { width: W, height: H, display: "flex", alignItems: "center", background: C.bg, padding: `0 ${20 * S}px`, gap: 18 * S } },
  mark,
  h("div", { style: { display: "flex", fontFamily: "BS", fontWeight: 600, fontSize: FS, letterSpacing: FS * 0.34, color: C.bone } }, "DYNASTY SINGULARITY"));
const buf = Buffer.from(await new ImageResponse(art, { width: W, height: H, fonts }).arrayBuffer());
const pad = 8 * S; // a little air so the football at the end of the ring isn't flush with the edge
const trimmed = await sharp(await sharp(buf).trim({ background: C.bg, threshold: 4 }).toBuffer())
  .extend({ top: pad, bottom: pad, left: pad, right: pad, background: C.bg }).toBuffer();
const meta = await sharp(trimmed).metadata();
// 2x of the size the email shows it at (width 300), so it is sharp on phones
const out = await sharp(trimmed).resize(600, null, { kernel: "lanczos3" }).png().toFile("public/brand/email-lockup.png");
console.log("public/brand/email-lockup.png", out.width, "x", out.height, "(trimmed from", meta.width, "x", meta.height + ")");
