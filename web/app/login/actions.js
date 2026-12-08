"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { FORM_COOKIE, authErrorCode, safeNext } from "@/lib/authMessages";
import { siteOrigin } from "@/lib/siteOrigin";
import { cookies, headers } from "next/headers";
import { allowHit, clientIp, isLimited, recordHit } from "@/lib/rateLimit";
import { recordReferral } from "@/lib/referrals";
import { addSubscriber } from "@/lib/emailList";
import { pushSubscriber } from "@/lib/beehiiv";
import { restartTrialClock, startTrial } from "@/lib/trial";
import { fetchSleeperUser } from "@/lib/sleeper";
import { REF_COOKIE } from "@/lib/referralRules";
import { TURNSTILE_FIELD, tooFast } from "@/lib/turnstile";

const MIN_PASSWORD = 8;

// Back to the sign-in page with a fixed message code (lib/authMessages.js), keeping where the visitor was headed and which form
// they were on (`mode`: "signin" / "signup", the one-button versions of /login; founder, Nov 23 2026).
function back(path, key, code, next, mode) {
  redirect(`${path}?${key}=${code}${mode ? `&mode=${mode}` : ""}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
}

// What the visitor typed (never the password) is kept for two minutes in an httpOnly cookie, so a rejected sign-in or sign-up shows the
// form filled in again (founder, Dec 7 2026: a mistyped Sleeper name used to wipe everything). Read by app/login/page.js.
async function keepTyped(formData) {
  const email = String(formData.get("email") || "").trim().slice(0, 254);
  const sleeper = String(formData.get("sleeper") || "").trim().slice(0, 40);
  (await cookies()).set(FORM_COOKIE, JSON.stringify({ email, sleeper }), { httpOnly: true, sameSite: "lax", secure: true, path: "/login", maxAge: 120 });
}

function fields(formData) {
  const email = String(formData.get("email") || "").trim().slice(0, 254);
  const password = String(formData.get("password") || "").slice(0, 200);
  return { email, password, next: safeNext(formData.get("next")) };
}

// Anti-bot (Nov 16 2026): the Turnstile token goes to Supabase Auth (it checks it once captcha is on in the Supabase dashboard);
// a filled honeypot or a form sent faster than a person types is treated as a bot and quietly gets the normal answer.
const captcha = (formData) => {
  const t = String(formData.get(TURNSTILE_FIELD) || "");
  return t ? { captchaToken: t } : {};
};
const isBot = (formData) => Boolean(formData.get("website")) || tooFast(formData.get("t"));

// Attempt limits (security pass, Nov 16 2026; reworked Dec 7 2026 so a real person never trips them). These calls reach Supabase from OUR
// server, so Supabase's own per-address limits see Vercel's addresses, not the visitor's: without these, one person could guess passwords
// against an account, or use the forms to flood someone's inbox. Per address AND per email, per server instance (lib/rateLimit.js).
// Sign-in counts only WRONG passwords; sign-up counts only accounts actually requested (a typo or an unknown Sleeper name caught before
// anything is sent never uses up a try -- that is what locked the founder out on Dec 7 2026). Wait times are in AUTH_ERRORS["rate-limit"].
const MIN = 60_000;
const LIMITS = {
  login: [new Map(), 30, 15 * MIN, new Map(), 10, 15 * MIN],
  signup: [new Map(), 10, 60 * MIN, new Map(), 5, 60 * MIN],
  reset: [new Map(), 6, 60 * MIN, new Map(), 3, 60 * MIN],
  resend: [new Map(), 6, 60 * MIN, new Map(), 3, 60 * MIN],
};
async function keys(email) {
  return [clientIp(await headers()), String(email || "").toLowerCase()];
}
async function limited(kind, email) {
  const [byIp, ipMax, ipWin, byEmail, emailMax, emailWin] = LIMITS[kind];
  const [ip, em] = await keys(email);
  const now = Date.now();
  return isLimited(byIp, ip, now, ipMax, ipWin) || isLimited(byEmail, em, now, emailMax, emailWin);
}
async function countTry(kind, email) {
  const [byIp, , ipWin, byEmail, , emailWin] = LIMITS[kind];
  const [ip, em] = await keys(email);
  const now = Date.now();
  recordHit(byIp, ip, now, ipWin);
  recordHit(byEmail, em, now, emailWin);
}
// Supabase's errors are logged (Vercel runtime logs) so "it said too many attempts" can be traced to us or to Supabase's email sender.
const logAuth = (where, error) => console.error(`[auth] ${where}:`, error?.code || "", error?.message || error);

export async function login(formData) {
  const { email, password, next } = fields(formData);
  if (!email || !password) back("/login", "error", "missing-fields", next, "signin");
  if (await limited("login", email)) {
    await keepTyped(formData);
    back("/login", "error", "rate-limit", next, "signin");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password, options: captcha(formData) });
  if (error) {
    const code = authErrorCode(error);
    if (code === "credentials") await countTry("login", email);
    else logAuth("login", error);
    await keepTyped(formData);
    back("/login", "error", code, next, "signin");
  }
  await restartTrialClock(data?.user);
  revalidatePath("/", "layout");
  redirect(next || "/my-team");
}

export async function signup(formData) {
  const { email, password, next } = fields(formData);
  const fail = async (code) => {
    await keepTyped(formData);
    back("/login", "error", code, next, "signup");
  };
  if (!email || !password) await fail("missing-fields");
  if (password.length < MIN_PASSWORD) await fail("weak-password");
  // A new account types its password twice (founder, Nov 22 2026), so a typo can't lock someone out of an account they just made; sign-in
  // uses the same form and ignores this field.
  if (String(formData.get("confirm") || "").slice(0, 200) !== password) await fail("passwords-differ");
  if (isBot(formData)) back("/login", "message", "check-email", next, "signin");
  // A Sleeper username is required to sign up (founder, Nov 22 2026): the 14-day Explorer trial belongs to that Sleeper account, one trial
  // per Sleeper account (lib/trial.js). It must be a real Sleeper account; checked before the account is made.
  const sleeperName = String(formData.get("sleeper") || "").trim().slice(0, 40);
  if (!sleeperName) await fail("missing-sleeper");
  if (await limited("signup", email)) await fail("rate-limit");
  const sleeper = await fetchSleeperUser(sleeperName).catch(() => null);
  if (!sleeper?.user_id) await fail("sleeper-not-found");
  await countTry("signup", email);
  const supabase = await createClient();
  // The confirmation email links to /auth/confirm, which signs the new account in and continues to `next`.
  const confirm = `${await siteOrigin()}/auth/confirm?next=${encodeURIComponent(next || "/my-team?welcome=1")}`;
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: confirm, ...captcha(formData) } });
  if (error) {
    logAuth("signup", error);
    await fail(authErrorCode(error));
  }
  // Came through a friend's link? Record it now (a brand-new account only: Supabase answers an existing email with a user
  // that has no identities, so it can't be claimed by someone typing another person's address).
  const ref = (await cookies()).get(REF_COOKIE)?.value;
  const isNew = Boolean(data?.user?.id && data.user.identities?.length);
  if (ref && isNew) await recordReferral(data.user.id, ref);
  if (isNew) {
    // The Singularity Drive Newsletter: a box at sign-up, ticked to start (Dec 6 2026, founder: replaced joining every account
    // automatically, because beehiiv, which sends it, only accepts people who chose it). Can't stop the sign-up.
    if (formData.get("newsletter") === "on") {
      await addSubscriber(email, "signup").catch((e) => console.error("[signup] newsletter:", e?.message || e));
      after(() => pushSubscriber({ email, source: "signup" }));
    }
    const trial = await startTrial(data.user.id, sleeper);
    if (trial.trial === "used") back("/login", "message", "check-email-trial-used", next, "signin");
  }
  back("/login", "message", "check-email", next, "signin");
}

// "Send the confirmation email again" (shown with the "confirm your email first" message). Always answers the same way, so it can't be used
// to find out which emails have accounts.
export async function resendConfirmation(formData) {
  const { email, next } = fields(formData);
  if (!email) back("/login", "error", "missing-fields", next, "signin");
  await keepTyped(formData);
  if (await limited("resend", email)) back("/login", "error", "rate-limit", next, "signin");
  await countTry("resend", email);
  const supabase = await createClient();
  const confirm = `${await siteOrigin()}/auth/confirm?next=${encodeURIComponent(next || "/my-team?welcome=1")}`;
  const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: confirm, ...captcha(formData) } });
  if (error) {
    logAuth("resend", error);
    const code = authErrorCode(error);
    if (code === "captcha" || code === "email-busy" || code === "rate-limit") back("/login", "error", code, next, "signin");
  }
  back("/login", "message", "resent", next, "signin");
}

// The live "found it" check under the Sleeper username box on the sign-up form. -> { found, name } | { found: false } | null (unknown).
const sleeperChecks = new Map();
export async function checkSleeperName(name) {
  const n = String(name || "").trim().slice(0, 40);
  if (n.length < 2) return null;
  if (!allowHit(sleeperChecks, clientIp(await headers()), Date.now(), 60, 10 * MIN)) return null;
  const u = await fetchSleeperUser(n).catch(() => undefined);
  if (u === undefined) return null;
  return u?.user_id ? { found: true, name: u.display_name || u.username || n } : { found: false };
}

// "Forgot password": always answers the same way, so the form can't be used to find out which emails have accounts.
export async function requestPasswordReset(formData) {
  const { email } = fields(formData);
  if (!email) back("/login/reset", "error", "missing-fields");
  if (isBot(formData)) back("/login", "message", "reset-sent");
  if (await limited("reset", email)) back("/login/reset", "error", "rate-limit");
  await countTry("reset", email);
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/confirm?next=${encodeURIComponent("/account/password")}`,
    ...captcha(formData),
  });
  if (error) {
    logAuth("reset", error);
    const code = authErrorCode(error);
    if (code === "captcha" || code === "rate-limit" || code === "email-busy") back("/login/reset", "error", code);
  }
  back("/login", "message", "reset-sent");
}

// Sets a new password for the signed-in account (after the reset link, or from the account page).
export async function updatePassword(formData) {
  const password = String(formData.get("password") || "").slice(0, 200);
  const confirm = String(formData.get("confirm") || "").slice(0, 200);
  if (password.length < MIN_PASSWORD) back("/account/password", "error", "weak-password");
  if (password !== confirm) back("/account/password", "error", "passwords-differ");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) back("/login/reset", "error", "reset-needs-session");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) back("/account/password", "error", authErrorCode(error));
  redirect("/account?notice=password-updated");
}

export async function signout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login?message=signed-out");
}
