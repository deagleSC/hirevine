import { PageHeading, Prose } from "@/components/page-parts";
import { Closing } from "@/components/parts";
import { pageMetadata } from "@/lib/seo";
import { LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "About",
  description: "Most applicants never hear back, and most hiring teams lack time to read every resume. Why Hirevine exists, how it’s built, and where it is now.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <PageHeading
        title="Faster screening shouldn't mean less fair"
        intro="Hirevine exists because most applicants never hear back, and most hiring teams don't have time to read every resume carefully. AI can do the reading, if it shows its work and people stay in charge."
      />
      <Prose>
        <h2>What we believe</h2>
        <ul>
          <li><strong className="text-foreground">Evidence over vibes.</strong> A score without a reason can't be checked, challenged or explained to a candidate.</li>
          <li><strong className="text-foreground">People decide.</strong> The AI drafts and ranks; the hiring team reviews, edits and makes the call.</li>
          <li><strong className="text-foreground">Everyone hears back.</strong> Every applicant gets an outcome and feedback written for them, released at the same time as everyone else's.</li>
          <li><strong className="text-foreground">Measure, don't promise.</strong> Fairness and consistency are tested against labelled data, and the results are public.</li>
        </ul>
        <h2>How it's built</h2>
        <p>
          Separate apps for hiring teams, candidates and our own admins talk to twelve small services behind one gateway. Each
          service owns its data, and row-level security in Postgres backs up every permission check. Background steps run on
          events that carry record IDs, never resumes or answers. Models are routed through OpenRouter, with
          schema-validated outputs, daily budgets and a fallback model.
        </p>
        <p>
          The architecture decisions, evaluation results and source are on <a href={LINKS.github}>GitHub</a>.
        </p>
        <h2>Where we are</h2>
        <p>
          Hirevine is in preview. The full flow works end to end and is free to try, but it isn&apos;t ready for live hiring yet:
          the legal terms are drafts and usage limits are conservative. We&apos;ll announce when it is.
        </p>
        <h2 id="contact" className="scroll-mt-20">Contact</h2>
        <p>
          For questions, more listings, a problem with your account or a request about your data,{" "}
          <a href="/contact">contact support</a>.
        </p>
      </Prose>
      <Closing title="Make your next hire on Hirevine." action={{ label: "Try the preview", href: LINKS.tryPreview }} />
    </>
  );
}
