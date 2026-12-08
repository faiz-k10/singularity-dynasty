"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import BotGuard from "@/app/BotGuard";
import { emailTypo } from "@/lib/emailTypo";

// The sign-in / sign-up form (Dec 7 2026, founder: "the easiest part of that user's day"). The server actions do every check; this only
// makes the form kind: one press = one request (buttons lock and say what they're doing, so a double click can't spend the one-time
// security token twice -- which is what produced "we couldn't confirm you're a person"), the buttons wait for the invisible security
// check (at most a few seconds), show / hide password, a caps-lock warning, "did you mean @gmail.com?", and a live "found it" for the
// Sleeper username. `shown` = what was typed before a rejected attempt (never the password).
const TURNSTILE = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
const CHECK_WAIT_MS = 5000; // never hold the buttons longer than this: if the check can't load, the server still answers

function Submit({ action, label, busy, primary, ready, skipChecks }) {
  const { pending, action: running } = useFormStatus();
  const mine = pending && running === action;
  return (
    <button formAction={action} className={primary ? "btn-primary" : "btn-ghost"} disabled={pending || !ready} formNoValidate={skipChecks} aria-busy={mine || undefined}>
      {mine ? busy : !ready ? "One moment…" : label}
    </button>
  );
}

function Password({ id, name, autoComplete, label, required, placeholder, onValue, inputRef }) {
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const onKey = (e) => setCaps(Boolean(e.getModifierState?.("CapsLock")));
  return (
    <>
      <label className="feed-label mono" htmlFor={id}>{label}</label>
      <div className="auth-pw">
        <input
          id={id}
          name={name}
          type={show ? "text" : "password"}
          required={required}
          maxLength={200}
          minLength={autoComplete === "new-password" ? 8 : undefined}
          autoComplete={autoComplete}
          className="feed-input auth-input"
          placeholder={placeholder}
          ref={inputRef}
          onChange={(e) => onValue?.(e.target.value)}
          onKeyUp={onKey}
          onKeyDown={onKey}
          onBlur={() => setCaps(false)}
        />
        <button type="button" className="auth-pw-toggle mono" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-controls={id}>
          {show ? "Hide" : "Show"}
        </button>
      </div>
      {caps && <p className="auth-hint mono" role="status">Caps Lock is on.</p>}
    </>
  );
}

function SleeperField({ initial, check, required }) {
  const [value, setValue] = useState(initial || "");
  const [state, setState] = useState(null); // null | "checking" | { found, name }
  const seq = useRef(0);
  useEffect(() => {
    const n = value.trim();
    if (n.length < 2) return;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setState("checking");
      const r = await check(n).catch(() => null);
      if (my === seq.current) setState(r);
    }, 550);
    return () => clearTimeout(t);
  }, [value, check]);
  return (
    <>
      <label className="feed-label mono" htmlFor="sleeper">SLEEPER USERNAME</label>
      <input
        id="sleeper"
        name="sleeper"
        type="text"
        required={required}
        maxLength={40}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="feed-input auth-input"
        placeholder="your Sleeper name"
        value={value}
        onChange={(e) => { setValue(e.target.value); setState(null); }}
        aria-describedby="sleeper-status"
      />
      <p id="sleeper-status" className="auth-hint mono" role="status">
        {state === "checking" ? "Looking it up…"
          : state?.found ? <span className="is-ok">✓ Found {state.name} on Sleeper</span>
          : state && !state.found ? <span className="is-bad">No Sleeper account has that username. It&apos;s the name on your Sleeper profile.</span>
          : "Your Sleeper username, so we can find your leagues."}
      </p>
    </>
  );
}

export default function AuthForm({ mode, next, shown = {}, showResend, actions }) {
  const up = mode !== "signin", inn = mode !== "signup";
  const [token, setToken] = useState("");
  const [waited, setWaited] = useState(!TURNSTILE);
  const [email, setEmail] = useState(shown.email || "");
  const [typo, setTypo] = useState(null);
  // Passwords are checked here before anything is sent (Dec 7 2026: a mismatch used to round-trip to the server, which never keeps
  // passwords, so both boxes came back empty). The browser blocks the submit with this message; an empty confirm box (signing in on the
  // combined form) is never flagged.
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const confirmRef = useRef(null);
  const mismatch = Boolean(pw2) && pw2 !== pw;
  useEffect(() => {
    confirmRef.current?.setCustomValidity(mismatch ? "The two passwords don't match." : "");
  }, [mismatch]);
  useEffect(() => {
    if (waited) return;
    const t = setTimeout(() => setWaited(true), CHECK_WAIT_MS);
    return () => clearTimeout(t);
  }, [waited]);
  const ready = !TURNSTILE || Boolean(token) || waited;

  return (
    <form className="auth-form">
      {next && <input type="hidden" name="next" value={next} />}
      <label className="feed-label mono" htmlFor="email">EMAIL</label>
      <input
        id="email"
        name="email"
        type="email"
        required
        maxLength={254}
        autoComplete={up && !inn ? "email" : "username"}
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="feed-input auth-input"
        placeholder="you@email.com"
        value={email}
        onChange={(e) => { setEmail(e.target.value); setTypo(null); }}
        onBlur={() => setTypo(emailTypo(email))}
        autoFocus={!shown.email}
      />
      {typo && (
        <p className="auth-hint mono" role="status">
          Did you mean{" "}
          <button type="button" className="auth-link" onClick={() => { setEmail(typo); setTypo(null); }}>{typo}</button>?
        </p>
      )}

      <Password
        id="password"
        name="password"
        label="PASSWORD"
        required
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
        onValue={setPw}
      />

      {up && (
        <>
          <Password
            id="confirm"
            name="confirm"
            label="CONFIRM PASSWORD"
            autoComplete="new-password"
            required={mode === "signup"}
            placeholder={mode === "signup" ? "Type it again" : "Type it again (new accounts)"}
            onValue={setPw2}
            inputRef={confirmRef}
          />
          {pw2 && (
            <p className="auth-hint mono" role="status">
              {mismatch ? <span className="is-bad">Doesn&apos;t match yet.</span> : <span className="is-ok">✓ Passwords match</span>}
            </p>
          )}
          <SleeperField initial={shown.sleeper} check={actions.checkSleeper} required={mode === "signup"} />
          {/* ticked to start; beehiiv (which sends the newsletter) only takes people who chose it */}
          <label className="auth-check">
            <input type="checkbox" name="newsletter" defaultChecked />
            <span>Send me The Singularity Drive,<br />the free Tuesday newsletter</span>
          </label>
        </>
      )}

      <BotGuard action="login" onToken={setToken} />
      <div className="auth-actions">
        {inn && <Submit action={actions.login} label="Sign In" busy="Signing in…" primary ready={ready} />}
        {up && <Submit action={actions.signup} label="Create Account" busy="Creating your account…" primary={mode === "signup"} ready={ready} />}
        {showResend && <Submit action={actions.resend} label="Resend confirmation email" busy="Sending…" ready={ready} skipChecks />}
      </div>
      {up && <p className="auth-foot mono">New accounts get 14 days of Explorer free, one per Sleeper account. No card needed.</p>}
      {up && (
        <p className="auth-legal">
          By creating an account you agree to our <Link href="/terms">Terms</Link> and <Link href="/disclaimer">Disclaimer</Link>.{" "}
          <strong>Dynasty Singularity is not a gambling, betting or wagering service, and none of our content is intended for that use.</strong>{" "}
          Rankings, projections and simulations are for information and entertainment in managing fantasy football rosters; any use of them
          for betting or cash-prize contests is entirely at your own risk.
        </p>
      )}
      {inn && (
        <p className="auth-foot mono">
          <Link href="/login/reset">Forgot your password?</Link>
        </p>
      )}
    </form>
  );
}
