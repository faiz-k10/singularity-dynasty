import SiteHeader from "../SiteHeader";
import ManagerQuiz from "../ManagerQuiz";

export const metadata = {
  title: "The Singularity Drive — Dynasty Singularity",
  description: "Answer ten questions for our algorithm to sort you into the dynasty manager style that fits you best.",
};

// The newsletter sign-up page: the Dynasty Manager quiz (app/ManagerQuiz.js), linked from the header's Newsletter menu.
export default function NewsletterPage() {
  return (
    <div className="auth-page">
      <SiteHeader />
      <main id="main-content" className="wrap doc-wrap nl-wrap">
        <div className="eyebrow">The Singularity Drive</div>
        <h1 className="doc-h1">What&rsquo;s your dynasty manager style?</h1>
        <p className="doc-lede">Answer ten questions for our algorithm to sort you into the dynasty manager style that fits you best.</p>
        <ManagerQuiz source="newsletter" />
      </main>
    </div>
  );
}
