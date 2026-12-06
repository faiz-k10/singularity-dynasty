"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { trapTab } from "./useFocusTrap";
import { composeUrl } from "@/lib/shareLinks";
import SleeperMark from "./my-team/SleeperMark";

// The Share to social pop-up, for every shareable thing on the site (The Observatory's charts, the player / dynasty / start-sit cards, Receipts,
// Smash Spots). `prepare({ onPreview })` makes the share link -- calling onPreview(src) as soon as there is a picture to show -- and resolves
// { url, getFile, downloads, caption }: the link, whose link preview IS the picture, (optional) a way to get the picture as a File for the phone share
// sheet, (optional) plain download links [{ label, href }] (e.g. the 1080 x 1350 Instagram size) and (optional) a better starting caption.
// Then each button opens that platform with the post already written, so all that's left is to press Post:
//   X, Threads, Bluesky, Facebook, LinkedIn, Reddit   their own "compose a post" pages
//   Discord     copies the caption + link and opens Discord: pasted into any channel, the picture shows under it (Discord has no compose link)
//   Instagram / TikTok   neither takes a post from a website at all; on a phone the button hands the picture to the app through the share sheet
// A signed-in member's links carry their referral code (the server adds it), so every share also counts as a referral.

const isTouch = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(pointer: coarse)").matches);

const ICONS = {
  x: <path d="M17.8 3h3.1l-6.8 7.8L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z" />,
  threads: (
    <path d="M12.2 2.5c-5.6 0-9.2 3.7-9.2 9.5s3.6 9.5 9.2 9.5c3.9 0 6.9-2 8.1-5.3l-2.3-.8c-.9 2.4-3 3.7-5.8 3.7-4.2 0-6.7-2.8-6.7-7.1s2.5-7.1 6.7-7.1c3.6 0 5.8 1.9 6.4 5.2-.9-.3-1.9-.4-3-.4-3.5 0-5.6 1.6-5.6 4 0 2.2 1.9 3.7 4.3 3.7 3 0 4.8-2 5-5.5l.1-1.3c-.3-4.5-3.2-7.4-7.2-7.4Zm2.2 13c-1.2 0-1.9-.6-1.9-1.4 0-1 1-1.6 3-1.6.6 0 1.2.1 1.8.2-.2 1.9-1.2 2.8-2.9 2.8Z" />
  ),
  bluesky: (
    <path d="M6.3 4.2C8.6 5.9 11.1 9.4 12 11.3c.9-1.9 3.4-5.4 5.7-7.1 1.7-1.2 4.3-2.2 4.3.8 0 .6-.3 5-.5 5.7-.7 2.5-3.2 3.1-5.5 2.7 4 .7 5 2.9 2.8 5.2-4.2 4.3-6-1.1-6.5-2.5l-.3-.8-.3.8c-.5 1.4-2.3 6.8-6.5 2.5-2.2-2.3-1.2-4.5 2.8-5.2-2.3.4-4.8-.2-5.5-2.7C2.3 10 2 5.6 2 5c0-3 2.6-2 4.3-.8Z" />
  ),
  facebook: <path d="M14 8.5V6.8c0-.8.5-1.3 1.4-1.3H17V2.2h-2.6C11.7 2.2 10.3 4 10.3 6.6v1.9H8v3.3h2.3V22h3.7V11.8h2.6l.4-3.3H14Z" />,
  linkedin: (
    <path d="M4.5 8.5h3.4V20H4.5V8.5Zm1.7-5.3a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm3.8 5.3h3.3v1.6c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.4 4.3 5.4V20h-3.4v-5.6c0-1.3 0-3-1.9-3s-2.2 1.4-2.2 2.9V20H10V8.5Z" />
  ),
  reddit: (
    <path d="M22 12.2a2.2 2.2 0 0 0-3.7-1.6 10.8 10.8 0 0 0-5.7-1.8l1-4.6 3.2.7a1.6 1.6 0 1 0 .2-1l-3.6-.8a.5.5 0 0 0-.6.4l-1.1 5.3a10.8 10.8 0 0 0-5.8 1.8 2.2 2.2 0 1 0-2.4 3.6v.6c0 3.3 3.9 6 8.6 6s8.6-2.7 8.6-6v-.6a2.2 2.2 0 0 0 1.3-2ZM7.6 13.8a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm8.3 4a5.4 5.4 0 0 1-3.9 1.2 5.4 5.4 0 0 1-3.9-1.2.4.4 0 0 1 .6-.6 4.7 4.7 0 0 0 3.3 1 4.7 4.7 0 0 0 3.3-1 .4.4 0 0 1 .6.6Zm-.3-2.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z" />
  ),
  discord: (
    <path d="M19.6 5.3A16.5 16.5 0 0 0 15.5 4l-.5 1a15.3 15.3 0 0 0-6 0l-.5-1a16.5 16.5 0 0 0-4.1 1.3C1.8 9.2 1.1 13 1.4 16.7a16.6 16.6 0 0 0 5 2.6l1.1-1.7a10.7 10.7 0 0 1-1.7-.8l.4-.3a11.8 11.8 0 0 0 11.6 0l.4.3a10.7 10.7 0 0 1-1.7.8l1.1 1.7a16.6 16.6 0 0 0 5-2.6c.4-4.3-.6-8.1-2.9-11.4ZM8.4 14.4c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm7.2 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" />
  ),
  instagram: (
    <g fill="none" stroke="currentColor" strokeWidth="1.9">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
    </g>
  ),
  tiktok: <path d="M16.6 2h-3.3v13.2a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9a6.3 6.3 0 1 0 5.3 6.2V8.6a7.9 7.9 0 0 0 4.4 1.3V6.6a4.5 4.5 0 0 1-4.4-4.6Z" />,
};
const NAMES = { x: "X", threads: "Threads", bluesky: "Bluesky", facebook: "Facebook", linkedin: "LinkedIn", reddit: "Reddit", discord: "Discord", instagram: "Instagram", tiktok: "TikTok" };
const COMPOSE = ["x", "threads", "bluesky", "facebook", "linkedin", "reddit"];

export default function ShareDialog({ prepare, heading = "Share to social", caption, onClose }) {
  const [share, setShare] = useState(null); // { url, preview, getFile }
  const [failed, setFailed] = useState(null);
  const [text, setText] = useState(caption);
  const [note, setNote] = useState(null);
  const dialogRef = useRef(null);
  const edited = useRef(false);
  const fileRef = useRef(null); // Promise of the picture as a File, for the Sleeper chat
  const linkRef = useRef(null); // Promise of the link, so a post button can be pressed before the upload finishes
  const sheet = isTouch() && typeof navigator.canShare === "function";

  // Make the picture and the link -- once per opening. The preview shows as soon as there is one; the buttons wait for the link.
  useEffect(() => {
    let alive = true;
    const made = prepare({ onPreview: (preview) => alive && setShare((cur) => ({ ...cur, preview })) });
    linkRef.current = made.then((r) => r.url);
    linkRef.current.catch(() => {});
    made
      .then(({ url, getFile, downloads, caption: suggested, sleeper }) => {
        if (!alive) return;
        // A league card also goes to its Sleeper league chat: fetch the picture now so the click can copy it straight away.
        if (sleeper && getFile) {
          fileRef.current = getFile();
          fileRef.current.catch(() => {});
        }
        setShare((cur) => ({ ...cur, url, getFile, downloads, sleeper }));
        if (suggested && !edited.current) setText(suggested); // the server's caption carries the card's own numbers
      })
      .catch((e) => {
        if (!alive) return;
        setFailed(e.message || "Couldn't prepare the post.");
        setNote(`${e.message || "Couldn't prepare the post."} Close this and try again.`);
      });
    return () => {
      alive = false;
    };
  }, [prepare]);

  // Escape closes and Tab stays inside; focus moves into the pop-up while it is open and back to the page after. Heard first (window, capture)
  // and not passed on, so a panel the pop-up was opened from (the dynasty profile, with its own Escape and focus trap) doesn't react too.
  useEffect(() => {
    const before = document.activeElement;
    dialogRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "Tab") {
        e.stopPropagation();
        trapTab(e, dialogRef.current);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [onClose]);

  const copy = async (value, done, failed = "Couldn't copy here: select the link below and copy it by hand.") => {
    try {
      await navigator.clipboard.writeText(value);
      setNote(done);
      return true;
    } catch {
      setNote(failed);
      return false;
    }
  };

  // X, Threads, Bluesky, Facebook, LinkedIn, Reddit and Discord are BUTTONS that open the page from the click itself. (They were links for a while,
  // but ad / privacy blockers hide any link that points at a share page -- twitter.com/intent, facebook.com/sharer, ... -- so for some people the
  // buttons simply weren't there; a button with no address in the page can't be matched.) The window is opened straight inside the click, before
  // anything else happens, which is what pop-up blockers allow; if one blocks it anyway, the address is copied and the note says so.
  const hrefFor = (key) => {
    if (!share?.url) return null;
    if (COMPOSE.includes(key)) return composeUrl(key, { url: share.url, text });
    return key === "discord" ? "https://discord.com/app" : null;
  };
  const openPost = (key) => {
    // Pressed while the link is still uploading (founder, Nov 23 2026: no waiting): the tab is opened now, inside the click (what pop-up
    // blockers allow), and sent to the ready post the moment the link exists.
    if (!share?.url && COMPOSE.includes(key) && linkRef.current) {
      const w = window.open("about:blank", "_blank");
      if (!w) return setNote(`Your browser blocked the new tab. Allow pop-ups for this site (the icon in the address bar), then click ${NAMES[key]} again.`);
      setNote(`Opening ${NAMES[key]}…`);
      const caption = text;
      linkRef.current.then(
        (url) => {
          w.opener = null;
          w.location.href = composeUrl(key, { url, text: caption });
          setNote(`${NAMES[key]} opened in a new tab with your post written and the picture as its preview. Just press Post.`);
        },
        () => w.close()
      );
      return;
    }
    const href = hrefFor(key);
    if (!href) return;
    const w = window.open(href, "_blank");
    if (w) w.opener = null;
    if (key === "discord") copy(`${text} ${share.url}`, "Caption and link copied. Paste them into any Discord channel: the picture shows right under the link.");
    else if (w) setNote(`${NAMES[key]} opened in a new tab with your post written and the picture as its preview. Just press Post.`);
    else
      copy(
        href,
        `Your browser blocked the new tab, so the ${NAMES[key]} post link was copied: paste it into the address bar.`,
        `Your browser blocked the new tab. Allow pop-ups for this site (the icon in the address bar), then click ${NAMES[key]} again.`
      );
  };
  // Instagram / TikTok on a phone: the share sheet hands the chart to the app.
  const sendToApp = async (key) => {
    if (!share?.url || !sheet) return;
    try {
      const file = await share.getFile?.();
      await navigator.share({ ...(file ? { files: [file] } : {}), text: `${text} ${share.url}` });
    } catch (e) {
      if (e?.name !== "AbortError") setNote(`Couldn't open the share sheet. Copy the link below and post it on ${NAMES[key]}.`);
    }
  };

  // Sleeper league chat (founder, Dec 6 2026: "as easily as possible to sleeper chats"). Sleeper has no "compose a post" link, so the PICTURE
  // itself goes in the chat. Computer: one click copies the picture (the ClipboardItem is made inside the click with the picture still
  // loading, which Safari requires) and opens the league in a new tab -- click the chat, paste, send. Phone: step 1 hands the picture to the
  // share sheet (Save Image, or Sleeper itself when it is listed), step 2 opens the league in the Sleeper app.
  const toSleeperDesktop = () => {
    const pic = fileRef.current;
    let copying = null;
    if (pic && typeof window.ClipboardItem === "function" && navigator.clipboard?.write) {
      try {
        copying = navigator.clipboard.write([new window.ClipboardItem({ "image/png": pic.then((f) => new Blob([f], { type: "image/png" })) })]);
      } catch {
        copying = null;
      }
    }
    const w = window.open(share.sleeper, "_blank");
    if (w) w.opener = null;
    const opened = w ? "Your league opened in Sleeper in a new tab." : "Your browser blocked the new tab: allow pop-ups for this site, or open your league in Sleeper yourself.";
    const fallback = `${opened} Your browser wouldn't copy the picture, so use Download below and attach it in the chat.`;
    if (!copying) return setNote(fallback);
    setNote("Copying the picture…");
    copying.then(
      () => setNote(`Picture copied. ${opened} Click into the league chat, paste (⌘V on a Mac, Ctrl+V on Windows) and send.`),
      () => setNote(fallback)
    );
  };
  const savePicture = async () => {
    try {
      const file = await fileRef.current;
      await navigator.share({ files: [file] });
      setNote("Now tap Open Sleeper, go to the league chat and add the picture from your photos.");
    } catch (e) {
      if (e?.name !== "AbortError") setNote("Couldn't open the share sheet. Use Download below, then add the picture in the Sleeper chat.");
    }
  };

  const describe = (key) => {
    if (COMPOSE.includes(key)) return "Opens a ready post: just press Post";
    if (key === "discord") return "Copies the post, opens Discord";
    return sheet ? `Sends the picture to the ${NAMES[key]} app` : "On your phone: sends the picture to the app";
  };
  // The compose buttons work as soon as the picture shows (the link follows); Discord and the phone apps need the finished link.
  const enabled = (key) => (COMPOSE.includes(key) ? Boolean(share?.preview || share?.url) && !failed : Boolean(share?.url) && (key === "discord" || (sheet && share.getFile)));

  // Drawn at the end of <body>: opened from inside a table cell or a size container, a fixed pop-up would otherwise be positioned (and clipped)
  // by that container instead of the window.
  return createPortal(
    <div className="lab-share-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lab-share glass-panel" role="dialog" aria-modal="true" aria-labelledby="lab-share-title" tabIndex={-1} ref={dialogRef}>
        <div className="lab-share-head">
          <h2 id="lab-share-title">{heading}</h2>
          <button type="button" className="lab-chip-x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <div className="lab-share-preview">
          {share?.preview ? (
            /* eslint-disable-next-line @next/next/no-img-element -- the card just drawn (a local object URL or the card's own image address) */
            <img src={share.preview} alt="The picture as it will appear in the post" />
          ) : (
            <span>{failed || "Preparing your post…"}</span>
          )}
        </div>

        {share?.sleeper && (
          <div className="lab-share-sleeper">
            <SleeperMark size={26} />
            <div className="lab-share-sleeper-text">
              <b>Post to your Sleeper league chat</b>
              <span>{sheet ? "Save the picture, then open the league in Sleeper and add it to the chat." : "Copies the picture and opens your league: paste it in the chat and send."}</span>
            </div>
            {sheet ? (
              <div className="lab-share-sleeper-steps">
                <button type="button" className="btn-primary" onClick={savePicture}>1. Save picture</button>
                <a className="btn-ghost" href={share.sleeper} target="_blank" rel="noopener noreferrer">2. Open Sleeper</a>
              </div>
            ) : (
              <button type="button" className="btn-primary" onClick={toSleeperDesktop}>Copy &amp; open Sleeper</button>
            )}
          </div>
        )}

        <div className="lab-share-grid">
          {Object.keys(NAMES).map((key) => (
            <button key={key} type="button" className={`lab-share-btn is-${key}`} disabled={!enabled(key)} onClick={() => (COMPOSE.includes(key) || key === "discord" ? openPost(key) : sendToApp(key))}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                {ICONS[key]}
              </svg>
              <b>{NAMES[key]}</b>
              <span>{describe(key)}</span>
            </button>
          ))}
        </div>
        {note && (
          <p className="lab-share-note" role="status">
            {note}
          </p>
        )}

        <label className="lab-field lab-share-caption">
          <span className="lab-field-label">Caption</span>
          <textarea className="lab-select" rows={2} value={text} onChange={(e) => {
              edited.current = true;
              setText(e.target.value);
            }} />
        </label>
        <div className="lab-share-foot">
          <span className="lab-share-link">
            {share?.url || (failed ? "" : "Making the link…")}
          </span>
          <button type="button" className="lab-copy" disabled={!share?.url} onClick={() => copy(`${text} ${share.url}`, "Caption and link copied.")}>
            Copy caption + link
          </button>
        </div>
        {share?.downloads?.length > 0 && (
          <div className="lab-share-downloads">
            {share.downloads.map((d) => (
              <a key={d.href} className="lab-copy" href={d.href} download={d.download || true}>
                {d.label}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
