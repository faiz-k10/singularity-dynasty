// Every message the sign-in pages can show, keyed by the short code in ?error= / ?message=. The pages print ONLY these
// fixed texts -- they used to print whatever the URL said, so anyone could send a link that showed their own words
// ("Your account is locked, call ...") on our sign-in page.
export const AUTH_ERRORS = {
  credentials: "That email and password don't match an account.",
  unconfirmed: "Confirm your email first: open the link we sent you, then sign in. Can't find it? Check your spam folder, or send it again below.",
  "weak-password": "Use a password of at least 8 characters.",
  "rate-limit": "Too many tries in a short time. Please wait 15 minutes and try again.",
  "email-busy": "Our email system is busy for a moment. Wait a few minutes, then press the button again; what you typed is kept.",
  "missing-fields": "Enter your email and a password.",
  "link-expired":
    "That link has expired or was opened on another device. If you were confirming your email, it's confirmed: sign in below. To reset your password, request a new link.",
  "passwords-differ": "The two passwords don't match.",
  "same-password": "Choose a password different from your current one.",
  "reset-needs-session": "Open the reset link from your email to set a new password.",
  "missing-sleeper": "Enter your Sleeper username to create an account.",
  "sleeper-not-found": "We couldn't find that Sleeper username. Check the spelling (it's the name on your Sleeper profile) and try again.",
  captcha: "The quick security check didn't go through. Press the button again (if a box appears above it, tick it first).",
  unknown: "Something went wrong. Please try again.",
};

export const AUTH_MESSAGES = {
  "check-email": "Check your email to confirm your account, then sign in. Your 14 days of Explorer have started.",
  "check-email-trial-used": "Check your email to confirm your account, then sign in. That Sleeper account already used its free Explorer trial, so this account starts on Stargazer.",
  resent: "If that email is waiting to be confirmed, a new link is on its way. It can take a minute; check your spam folder too.",
  "reset-sent": "If that email has an account, a link to reset the password is on its way.",
  "signed-out": "You're signed out.",
  "account-deleted": "Your account and everything saved with it have been deleted. Any subscription was canceled.",
};

// A Supabase Auth error -> one of the codes above (error.code is stable; the message text is the fallback).
export function authErrorCode(error) {
  const code = error?.code || "";
  const msg = (error?.message || "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login")) return "credentials";
  if (code === "email_not_confirmed" || msg.includes("not confirmed")) return "unconfirmed";
  if (code === "same_password") return "same-password";
  if (code === "weak_password" || msg.includes("password should")) return "weak-password";
  if (code === "captcha_failed" || msg.includes("captcha")) return "captcha";
  if (code === "over_email_send_rate_limit" || msg.includes("email rate limit")) return "email-busy";
  if (code.startsWith("over_") || msg.includes("rate limit") || msg.includes("security purposes")) return "rate-limit";
  return "unknown";
}

// Only same-site paths ("/my-team"), never an absolute or protocol-relative URL.
// Security pass Nov 16 2026: browsers silently drop tabs and newlines from an address, so "/\t/evil.com" used to pass the old prefix
// checks and land on evil.com. Now any control character or space is refused, and the path is resolved the way a browser resolves it
// and must stay on this site.
const PROBE = "https://same-site.invalid";
export function safeNext(value) {
  const v = typeof value === "string" ? value.slice(0, 500) : "";
  if (!v.startsWith("/") || v.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(v)) return "";
  try {
    const u = new URL(v, PROBE);
    return u.origin === PROBE ? v : "";
  } catch {
    return "";
  }
}

// The cookie that keeps what a visitor typed (email, Sleeper name; never the password) across a rejected sign-in / sign-up (app/login).
export const FORM_COOKIE = "sd_auth_form";
