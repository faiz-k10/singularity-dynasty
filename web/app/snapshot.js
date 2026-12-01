"use client";

import { SHARE_W, SHARE_H, SHARE_MAX_BYTES } from "@/lib/labShare";
import { joinHref } from "@/lib/joinLink";
import { drawBrand } from "./brandCanvas";

// Pictures of what is on screen, for sharing: The Observatory's charts (tools/lab/LabExport.js) and the player dashboards (DashboardShareButton.js).
// html-to-image is loaded on demand; the page's fonts are turned into embeddable CSS once per visit (the slow part of the first picture).
export const loadLib = () => import("html-to-image");
let fontCss = null;
export async function fontsFor(el) {
  if (!fontCss) {
    const { getFontEmbedCSS } = await loadLib();
    fontCss = await getFontEmbedCSS(el);
  }
  return fontCss;
}
export const bodyColor = () => getComputedStyle(document.body).backgroundColor;

// Which style properties to copy into the picture (founder, Nov 29 2026: "the speed for the image to render is still too slow, it took 7 seconds").
// html-to-image copies EVERY computed property of every element (~590 x ~400 elements on a player dashboard = a 6 MB picture description
// that then has to be parsed and drawn, 3-7 seconds). Most of those values are the browser's defaults, which the copy gets anyway, so only
// the properties that differ from the default on at least one element (or its ::before / ::after) are copied, plus the ones the browser
// styles differently per element type (a button's padding, a link's underline, a heading's margins) and every site colour variable an
// element refers to directly (a chart dot's fill="var(--pos-wr)": the picture has no stylesheet to resolve it, so it would draw black).
// The library (1.11.11) has no setting for this -- 1.11.12+ adds one but also stops copying the styles of everything inside a chart (svg),
// which drew the Dynasty profile's dial and charts black, so DON'T upgrade it -- so while a picture is drawn, getComputedStyle hands it
// the browser's real values but only lists these properties (withStyleList). Checked: a player dashboard's picture is pixel-for-pixel the
// same as with every property copied, and draws in ~0.7s instead of 3-4s.
const ALWAYS = ["display", "box-sizing", "margin-top", "margin-right", "margin-bottom", "margin-left", "padding-top", "padding-right",
  "padding-bottom", "padding-left", "border-top-width", "border-right-width", "border-bottom-width", "border-left-width", "border-top-style",
  "border-right-style", "border-bottom-style", "border-left-style", "border-top-color", "border-right-color", "border-bottom-color",
  "border-left-color", "color", "background-color", "font-family", "font-size", "font-weight", "font-style", "line-height", "text-align",
  "text-decoration-line", "text-decoration-color", "vertical-align", "white-space", "list-style-type", "appearance", "-webkit-appearance",
  "outline-style", "outline-width", "cursor", "width", "height", "fill", "stroke"];
let defaults = null;
function styleList(el) {
  if (!defaults) {
    const probe = document.createElement("div");
    probe.style.cssText = "all:initial";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    defaults = new Map(Array.from(cs, (name) => [name, cs.getPropertyValue(name)]));
    probe.remove();
  }
  const keep = new Set(ALWAYS);
  const check = (cs) => { for (const [name, value] of defaults) if (!keep.has(name) && cs.getPropertyValue(name) !== value) keep.add(name); };
  for (const node of [el, ...el.querySelectorAll("*")]) {
    check(getComputedStyle(node));
    for (const attr of node.attributes) for (const m of attr.value.matchAll(/var\((--[\w-]+)/g)) keep.add(m[1]);
    for (const pseudo of ["::before", "::after"]) { const ps = getComputedStyle(node, pseudo); if (ps.content && ps.content !== "none" && ps.content !== "normal") check(ps); }
  }
  return [...keep];
}
// A style that points into the page (the logo's mask: url("#sd-mark-disc-...")) is NOT copied: html-to-image takes any url() in a copied
// style for a file to download and embed, so it fetched the whole page and set the mask to that HTML -- an invalid mask, ignored, which
// drew The Observatory's exported logo as a solid square with a ring (founder, Nov 29 2026). Left out, the element's own mask="url(#...)"
// attribute applies and resolves inside the picture.
const pageRef = /url\(\s*["']?#/;
export async function withStyleList(el, draw) {
  const list = styleList(el);
  const real = window.getComputedStyle;
  window.getComputedStyle = function (node, pseudo) {
    const cs = real.call(window, node, pseudo);
    return new Proxy(cs, {
      get(t, k) {
        if (k === "length") return list.length;
        if (typeof k === "string" && /^\d+$/.test(k)) return list[+k];
        if (k === "cssText") return "";
        if (k === "getPropertyValue") return (name) => { const v = t.getPropertyValue(name); return pageRef.test(v) ? "" : v; };
        const v = Reflect.get(t, k, t);
        return typeof v === "function" ? v.bind(t) : v;
      },
    });
  };
  try {
    return await draw();
  } finally {
    window.getComputedStyle = real;
  }
}

// The element exactly as it is on screen (its real styles, at twice the screen's pixels, on the page's background), leaving out anything that
// matches `skip` (the Share button itself). Drawing blocks the page for a moment, so it first lets the page paint.
// Images from another site (player photos on Sleeper's server) can't be copied into a picture, so for the moment of the snapshot they are
// shown through our own relay (app/api/img) -- the same picture, so nothing visibly changes -- and put back afterwards.
// Each relayed picture is fetched once per visit and kept (warmShare fetches them ahead of time, so the snapshot itself waits on nothing).
const relayed = new Map(); // original address -> Promise<object URL | null>
function relay(src) {
  if (!relayed.has(src)) {
    relayed.set(src, fetch(`/api/img?u=${encodeURIComponent(src)}`)
      .then((res) => (res.ok ? res.blob() : null))
      .then((b) => (b ? URL.createObjectURL(b) : null))
      .catch(() => null)
      .then((u) => { if (!u) relayed.delete(src); return u; }));
  }
  return relayed.get(src);
}
const foreign = (img) => {
  const src = img.currentSrc || img.src;
  return src && !src.startsWith("data:") && !src.startsWith("blob:") && new URL(src, location.href).origin !== location.origin ? src : null;
};
// Our own images (team logos) are copied straight off the picture already on screen into a data: address the library uses as is. Left to
// the library they were downloaded again, and on the founder's machine every team logo came back empty and was missing from the picture
// (Nov 30 2026; the relayed photo was fine). A loaded same-site image can be drawn onto a canvas without tainting it.
const copied = new Map(); // address -> data: URL
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
function copyLoaded(img) {
  const src = img.currentSrc || img.src;
  if (!copied.has(src)) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    copied.set(src, c.toDataURL("image/png"));
  }
  return copied.get(src);
}

export async function sameSiteImages(el) {
  const swapped = [];
  // Safari draws the picture as an image of the page, where nothing is ever "in view": an image marked loading="lazy" (the team logos)
  // is never loaded there and came out blank, while the player photo (no such mark) showed (founder, Nov 30 2026). Chrome ignores the
  // marks there, so it only ever failed in Safari. For the moment of the picture every image loads eagerly and decodes in step.
  for (const img of el.querySelectorAll("img")) {
    const loading = img.getAttribute("loading"), decoding = img.getAttribute("decoding");
    if (loading == null && decoding == null) continue;
    img.removeAttribute("loading"); img.removeAttribute("decoding");
    swapped.push(() => {
      if (loading != null) img.setAttribute("loading", loading);
      if (decoding != null) img.setAttribute("decoding", decoding);
    });
  }
  await Promise.all([...el.querySelectorAll("img")].map(async (img) => {
    const src = foreign(img);
    if (!src) {
      const own = img.currentSrc || img.src;
      if (!own || own.startsWith("data:") || own.startsWith("blob:")) return;
      // never loaded (the other theme's hidden logo): a blank stands in, so the picture downloads nothing
      let data = BLANK;
      if (img.complete && img.naturalWidth) { try { data = copyLoaded(img); } catch { return; } }
      const { srcset } = img;
      img.removeAttribute("srcset"); img.src = data;
      // a hidden lazy image never decodes (it waits to be shown), so only the visible ones are waited for
      if (data !== BLANK) await img.decode().catch(() => {});
      swapped.push(() => { img.src = own; if (srcset) img.srcset = srcset; });
      return;
    }
    const local = await relay(src);
    if (local) {
      const { srcset } = img;
      img.removeAttribute("srcset"); img.src = local; await img.decode().catch(() => {});
      swapped.push(() => { img.src = src; if (srcset) img.srcset = srcset; });
    } else {
      const keep = img.style.visibility; img.style.visibility = "hidden"; // can't be relayed: left out rather than failing the whole picture
      swapped.push(() => { img.style.visibility = keep; });
    }
  }));
  return () => swapped.forEach((undo) => undo());
}

// Everything a share needs before it can draw -- the library, the page's fonts as embeddable CSS and the relayed photos -- fetched while the
// browser is idle, so pressing Share only has to draw (founder, Nov 23 2026: "sharing loading takes way too long").
export function warmShare(el) {
  const go = () => {
    loadLib().then(() => fontsFor(el)).catch(() => {});
    if (el) for (const img of el.querySelectorAll("img")) { const src = foreign(img); if (src) relay(src); }
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(go, { timeout: 2000 });
  else setTimeout(go, 300);
}

// How many picture pixels per page pixel: 3 (sharp after the card shrinks a big dashboard to fit), held to 2 at least and to what keeps the
// picture under ~16M pixels (Safari refuses a bigger canvas). Founder, Nov 30 2026: share pictures looked fuzzy; 2 left text soft once fitted.
export function captureRatio(el) {
  const area = Math.max(1, el.offsetWidth * el.offsetHeight);
  return Math.max(2, Math.min(3, Math.sqrt(15_500_000 / area)));
}

export async function snapshotPng(el, { skip = ".share-card-btn, [data-noshot]" } = {}) {
  const { toBlob } = await loadLib();
  await new Promise((r) => setTimeout(r, 20)); // lets the pop-up paint first
  const restore = await sameSiteImages(el);
  try {
    const fontEmbedCSS = await fontsFor(el);
    const blob = await withStyleList(el, () => toBlob(el, {
      pixelRatio: captureRatio(el),
      backgroundColor: bodyColor(),
      fontEmbedCSS,
      width: el.offsetWidth,
      height: el.offsetHeight,
      style: { margin: "0", position: "static", left: "auto", top: "auto", transform: "none" },
      filter: (node) => !(node instanceof Element && node.matches?.(skip)),
    }));
    if (!blob) throw new Error("no image");
    return blob;
  } finally {
    restore();
  }
}

const font = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "sans-serif";
const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// The picture on a 1.91 : 1 card (the shape every platform uses for a large link preview, so none of them crops it), in the page's own
// colours. With `head` = { left, right }: a branded strip across the top (the brand lockup -- initials logo + wordmark -- and what the picture is),
// a hairline under it, and the picture fitted in the rest. Without it (The Observatory's pictures carry their own heading): the picture alone.
// `blocks` (from blockRects): for a tall, narrow dashboard (the Dynasty Board's profile is ~10x taller than wide and would be a sliver on a
// wide card), the picture is cut at those sections and laid out in side-by-side columns, in reading order, with the column count chosen to
// show it largest.
// `unionRect(el, selector)`: the one region covering every match, for cropping the picture to part of a dashboard.
export function unionRect(el, selector) {
  const r = blockRects(el, selector);
  if (!r.length) return null;
  const x = Math.min(...r.map((b) => b.x)), y = Math.min(...r.map((b) => b.y));
  const out = [{ x, y, w: Math.max(...r.map((b) => b.x + b.w)) - x, h: Math.max(...r.map((b) => b.y + b.h)) - y }];
  out.cropW = el.offsetWidth; // the picture's width in page pixels, to scale the crop
  return out;
}
export function blockRects(el, selector) {
  const box = el.getBoundingClientRect();
  const out = [...el.querySelectorAll(selector)].filter((b) => b.offsetHeight > 0).map((b) => { const r = b.getBoundingClientRect(); return { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height }; });
  out.cropW = el.offsetWidth; // the picture's width in page pixels: the scale for every cut (NOT the blocks' own extent, which leaves out the padding)
  return out;
}
function columnsFor(blocks, gap, boxW, boxH) {
  const W0 = Math.max(...blocks.map((b) => b.w)), total = blocks.reduce((a, b) => a + b.h, 0) + gap * (blocks.length - 1);
  let best = null;
  for (let k = 1; k <= Math.min(6, blocks.length); k++) {
    const cols = [[]], target = total / k;
    let h = 0;
    for (const b of blocks) { if (h > 0 && h + b.h / 2 > target && cols.length < k) { cols.push([]); h = 0; } cols[cols.length - 1].push(b); h += b.h + gap; }
    const tall = Math.max(...cols.map((c) => c.reduce((a, b) => a + b.h, 0) + gap * (c.length - 1)));
    const s = Math.min(boxW / (cols.length * W0 + (cols.length - 1) * gap), boxH / tall);
    if (!best || s > best.s) best = { s, cols, W0 };
  }
  return best;
}

// Encoded as PNG: JPEG blurred the small text and the coloured figures (founder, Nov 30 2026: "the resolution is fuzzy"). `type` "image/jpeg"
// (an upload) only falls back to a high-quality JPEG when the PNG would pass the upload cap.
const blobOf = (canvas, type, q) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no card"))), type, q));
async function encode(canvas, type) {
  const png = await blobOf(canvas, "image/png");
  if (type !== "image/jpeg" || png.size <= SHARE_MAX_BYTES * 0.9) return png;
  return blobOf(canvas, "image/jpeg", 0.96);
}

export async function toShareCard(blob, head = null, blocks = null, { type = "image/png" } = {}) {
  const img = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high"; // the picture is shrunk onto the card: the browser's best filter keeps text crisp
  ctx.fillStyle = bodyColor();
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  let top = 40;
  if (head) {
    const ink = cssVar("--star", "#ECE7DC"), dim = cssVar("--star-dim", "#A39E92"), ember = cssVar("--ember", "#E8643F"), line = cssVar("--line", "#27251F");
    ctx.fillStyle = ember; ctx.fillRect(0, 0, SHARE_W, 8);
    // the brand lockup: the initials logo + DYNASTY SINGULARITY set like the landing page's hero bar (app/brandCanvas.js)
    await drawBrand(ctx, 64, 74, 66, { ink, accent: cssVar("--mark-accent", "#4C7DF0"), bg: bodyColor() });
    ctx.textBaseline = "middle";
    if (head.right) { ctx.textAlign = "right"; ctx.fillStyle = dim; ctx.font = `400 30px ${font("--font-mono")}`; ctx.fillText(String(head.right).toUpperCase(), SHARE_W - 64, 74); ctx.textAlign = "left"; }
    ctx.fillStyle = line; ctx.fillRect(64, 128, SHARE_W - 128, 2);
    top = 156;
  }
  const pad = 48, boxW = SHARE_W - 2 * pad, boxH = SHARE_H - top - pad;
  if (blocks?.length > 1) {
    const k = img.width / blocks.cropW; // picture pixels per page pixel
    const px = blocks.map((b) => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k }));
    const gap = 24 * k, lay = columnsFor(px, gap, boxW, boxH);
    const colW = lay.W0 * lay.s, used = lay.cols.length * colW + (lay.cols.length - 1) * gap * lay.s;
    lay.cols.forEach((col, ci) => {
      // each column centred on its own, so a short column sits level with the middle of the tall ones (founder, Nov 17 2026)
      let y = top + (boxH - (col.reduce((a, b) => a + b.h, 0) + gap * (col.length - 1)) * lay.s) / 2;
      const x0 = (SHARE_W - used) / 2 + ci * (colW + gap * lay.s);
      for (const b of col) { ctx.drawImage(img, b.x, b.y, b.w, b.h, x0, y, b.w * lay.s, b.h * lay.s); y += (b.h + gap) * lay.s; }
    });
    return encode(canvas, type);
  }
  // one block = crop the picture to that region (DashboardShareButton's `only`); none = the whole picture
  const k1 = blocks?.length === 1 ? img.width / blocks.cropW : 1;
  const src = blocks?.length === 1 ? { x: blocks[0].x * k1, y: blocks[0].y * k1, w: blocks[0].w * k1, h: blocks[0].h * k1 } : { x: 0, y: 0, w: img.width, h: img.height };
  const s = Math.min(boxW / src.w, boxH / src.h);
  const w = src.w * s, h = src.h * s;
  ctx.drawImage(img, src.x, src.y, src.w, src.h, (SHARE_W - w) / 2, top + (boxH - h) / 2, w, h);
  return encode(canvas, type);
}

// Uploads a share picture (app/api/lab-share -> /s/<id>) and returns its link.
export async function uploadShare(card, { title, caption, view }) {
  const form = new FormData();
  form.append("image", card, card.type === "image/jpeg" ? "share.jpg" : "share.png");
  form.append("title", title);
  form.append("caption", caption || "");
  form.append("view", view);
  const res = await fetch("/api/lab-share", { method: "POST", body: form });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) { // sharing needs an account: a signed-out visitor goes to the sign-up prompt and comes back here
    window.location.assign(joinHref(window.location.pathname + window.location.search));
    throw new Error("Sign up to share (a free account is enough).");
  }
  if (!res.ok || !body.url) throw new Error(body.error || "Couldn't create the share link.");
  return body.url;
}
