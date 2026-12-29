import { PageHeading, Prose } from "@/components/page-parts";
import { Closing } from "@/components/parts";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, pageSchema } from "@/lib/seo";
import { LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "About Hirevine: AI hiring people can check",
  wholeTitle: true,
  description: "Most applicants never hear back, and most teams have no time to read every resume. With Hirevine, AI does the reading, shows its evidence and people decide.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <StructuredData data={pageSchema("AboutPage", "About Hirevine", "/about")} />
      <PageHeading
        title="Faster screening, without cutting corners on fairness"
        intro="Most applicants never receive a response, and most hiring teams do not have the time to read every resume carefully. AI can take on the reading, provided that it shows its evidence and people remain in control."
      />
      <Prose>
        <h2>What we believe</h2>
        <ul>
          <li><strong className="text-foreground">Evidence first.</strong> A score without a reason cannot be verified, challenged or explained to a candidate.</li>
          <li><strong className="text-foreground">People decide.</strong> AI drafts and ranks. The hiring team reviews, edits and decides.</li>
          <li><strong className="text-foreground">Every applicant receives a response.</strong> Every applicant receives an outcome and individual feedback, released at the same time as everyone else's.</li>
          <li><strong className="text-foreground">Measured, not promised.</strong> Fairness and consistency are tested against labelled data, and the results are public.</li>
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
          Hirevine is in preview. The full flow works end to end, free and by invitation, but it isn&apos;t ready for live hiring yet:
          the legal terms are drafts and usage limits are conservative. We&apos;ll announce when it is.
        </p>
        <h2 id="contact" className="scroll-mt-20">Contact</h2>
        <p>
          For questions, more listings, a problem with your account or a request about your data,{" "}
          <a href="/contact">contact support</a>.
        </p>
      </Prose>
      <Closing title="Fill your next role with evidence, not guesswork." action={{ label: "Request access", href: LINKS.requestAccess }} />
    </>
  );
}
