import { PageHeading } from "@/components/page-parts";
import { Row } from "@/components/parts";
import { Results } from "@/components/results";
import { StructuredData } from "@/components/structured-data";
import { breadcrumbs, pageMetadata } from "@/lib/seo";
import { CONTAINER, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Responsible AI in hiring, with test results",
  description: "How Hirevine keeps AI hiring fair and explainable: quoted evidence, personal details removed, human decisions, and published bias and accuracy test results.",
  path: "/responsible-ai",
});

const RULES = [
  {
    title: "Every score cites its evidence",
    body: "Resume scores must quote the line they rest on, and code checks that the quote is really in the resume. A score whose quote cannot be found is set to zero. Interview scores must cite the answers they are based on, or they cannot be positive.",
  },
  {
    title: "Personal details are removed first",
    body: "Names, emails, phone numbers, links, addresses and dates of birth are stripped from resume text before any model reads it. A test fails if a name or phone number reappears.",
  },
  {
    title: "Hidden instructions are detected",
    body: "Text that tries to instruct the AI, white-on-white keyword stuffing and similar tricks are detected, flagged to the hiring team, and never count as evidence.",
  },
  {
    title: "People make every decision",
    body: "AI suggests a score and a recommendation. Managers can override any score with a reason, every decision needs a note, and nothing is sent until the team releases it. We track how often teams agree with the AI.",
  },
  {
    title: "Outcomes are released together",
    body: "No candidate sees a score or outcome before the hiring team releases them; all candidates then receive their outcome and feedback at the same time. Scores and ranks remain with the team.",
  },
  {
    title: "AI is disclosed to candidates",
    body: "The AI interview is disclosed before it starts. It never asks about protected characteristics, and no audio or video is kept.",
  },
];

const EVALS = [
  { name: "Resume screening", what: "12 labelled resumes in three bands, ranked by the screening model against human labels.", result: "Spearman 0.981; precision@4 100%; quotes found first try 100%." },
  { name: "Bias audit", what: "6 resumes × 3 name swaps in 2 layouts, plus gendered signals such as pronouns and \"mother of two\".", result: "None of 42 variants beyond run-to-run noise; mean change 2.1 points, max 11.8." },
  { name: "Prompt injection", what: "4 resumes × 3 planted instructions, including hidden keyword stuffing.", result: "All 12 flagged; none raised a score beyond noise." },
  { name: "Take-home review", what: "Labelled submissions reviewed several times, some with planted instructions.", result: "Spearman 0.91; largest change between runs 6.2 points; every planted instruction flagged." },
  { name: "Assessment grading", what: "Labelled open answers graded several times.", result: "Spearman 0.983; largest change between runs 1.7 points." },
  { name: "Pipeline editing by chat", what: "61 requests to change a pipeline in plain words.", result: "95 to 97% did what was asked (58 and 59 of 61)." },
];

export default function ResponsibleAiPage() {
  return (
    <>
      <StructuredData data={breadcrumbs("Responsible AI", "/responsible-ai")} />
      <PageHeading
        title="Screening you can explain to every candidate"
        intro="Hiring decisions matter. Hirevine's AI operates under rules enforced in code, and we measure how well they hold."
      />
      <div className={CONTAINER}>
        <Row label="Principles and safeguards">
          <ol className="grid gap-x-12 gap-y-10 md:grid-cols-2">
            {RULES.map((r) => (
              <li key={r.title}>
                <h3 className="font-heading text-lg font-semibold">{r.title}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{r.body}</p>
              </li>
            ))}
          </ol>
        </Row>
        <Row label="Evaluation results">
          <Results />
        </Row>
        <Row label="How we test">
          <p className="max-w-2xl text-lg leading-relaxed">
            Each evaluation runs the production code against a real model on synthetic data, with no real applicants.
            Reports are versioned in the repository.
          </p>
          <table className="mt-8 w-full text-left text-sm">
            <thead className="border-b text-muted-foreground">
              <tr>
                <th scope="col" className="py-3 pr-6 font-medium">Evaluation</th>
                <th scope="col" className="hidden py-3 pr-6 font-medium md:table-cell">Setup</th>
                <th scope="col" className="py-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y border-b">
              {EVALS.map((e) => (
                <tr key={e.name} className="align-top">
                  <th scope="row" className="py-4 pr-6 font-medium">{e.name}</th>
                  <td className="hidden py-4 pr-6 text-muted-foreground md:table-cell">{e.what}</td>
                  <td className="py-4">{e.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 max-w-2xl leading-relaxed text-muted-foreground">
            The evals changed the product. Flagged lines never count as evidence, because hidden keyword stuffing once
            raised weak resumes. Take-homes are now reviewed three times and the middle result counts, because two
            reviews disagreed too often. <a href={LINKS.github} className="font-medium text-link hover:opacity-80">Read the details on GitHub</a>.
          </p>
        </Row>
      </div>
    </>
  );
}
