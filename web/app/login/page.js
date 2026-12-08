import Link from "next/link";
import { checkSleeperName, login, resendConfirmation, signup } from "./actions";
import AuthForm from "./AuthForm";
import AuthCard from "./AuthCard";
import { FORM_COOKIE, safeNext } from "@/lib/authMessages";
import { cookies } from "next/headers";

export const metadata = {
  title: "Sign In — Dynasty Singularity",
};

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const next = safeNext(params?.next);
  // ?mode=signup shows only Create Account, ?mode=signin only Sign In (founder, Nov 23 2026: the sign-up gate's Start Free Trial and
  // Sign In buttons each open one); no mode = both, as before. Each mode links to the other in one small line.
  const mode = params?.mode === "signup" || params?.mode === "signin" ? params.mode : null;
  const other = (m) => `/login?mode=${m}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  // What was typed before a rejected attempt (set by the actions, two minutes, never the password).
  let typed = {};
  try {
    typed = JSON.parse((await cookies()).get(FORM_COOKIE)?.value || "{}") || {};
  } catch {}
  const shown = params?.error ? typed : {};
  // Right after creating an account (or resending the email) the page asks them to confirm, so it doesn't greet them with "Welcome back."
  const justJoined = ["check-email", "check-email-trial-used", "resent"].includes(params?.message);
  const title = justJoined ? "Almost there." : mode === "signin" ? "Welcome back." : "Claim your orbit.";
  const sub = justJoined ? "Tap the link in your email, and you're in."
    : mode === "signup" ? "Create an account to start your 14 days of Explorer."
    : mode === "signin" ? "Sign in to pick up where you left off."
    : "Create an account to start your 14 days of Explorer, or sign in to pick up where you left off.";

  return (
    <AuthCard title={title} sub={sub} error={params?.error} message={params?.message}>
      <AuthForm
        mode={mode}
        next={next}
        shown={shown}
        showResend={params?.error === "unconfirmed"}
        actions={{ login, signup, resend: resendConfirmation, checkSleeper: checkSleeperName }}
      />
      {mode === "signup" && (
        <p className="auth-foot mono">
          Already have an account? <Link href={other("signin")}>Sign in</Link>
        </p>
      )}
      {mode === "signin" && (
        <p className="auth-foot mono">
          New here? <Link href={other("signup")}>Create an account</Link>
        </p>
      )}
    </AuthCard>
  );
}
