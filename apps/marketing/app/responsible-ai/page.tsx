import type { Metadata } from "next";

import { PageHero } from "@/components/page-hero";
import { CountUp, Reveal } from "@/components/reveal";
import { Section } from "@/components/section";
import { LINKS, RESULTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Responsible AI",
  description: "How Hirevine keeps AI screening explainable and fair: quoted evidence, redaction, injection defences, human decisions, and measured results.",
  alternates: { canonical: "/responsible-ai" },
};

const RULES = [
  {
    title: "Every score quotes its evidence",
    body: "Resume scores must quote the line they rest on, and code checks that the quote is really in the resume. A score whose quote can't be found is set to zero. Interview scores must cite the answers they're based on, or they can't be positive.",
  },
  {
    title: "Personal details are removed first",
    body: "Names, emails, phone numbers, links, addresses and dates of birth are stripped from resume text before any model reads it. A test fails if a name or phone number reappears.",
  },
  {
    title: "Instructions hidden in resumes don't work",
    body: "Text that tries to instruct the AI, white-on-white keyword stuffing and similar tricks are detected, flagged to the hiring team, and never count as evidence.",
  },
  {
    title: "People make every decision",
    body: "AI suggests a score and a recommendation. Managers can override any score with a reason, every decision needs a note, and nothing is sent until the team releases it. We track how often teams agree with the AI.",
  },
  {
    title: "Outcomes are released together",
    body: "No candidate sees a score or outcome before the hiring team releases them; then everyone gets their outcome and feedback at the same time. Scores and ranks stay with the team.",
  },
  {
    title: "Candidates know when it's AI",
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
      <PageHero
        eyebrow="Responsible AI"
        title="Screening you can explain to every candidate"
        intro="Hiring is high-stakes, so Hirevine's AI works under rules enforced in code, and we measure whether they hold."
      />
      <Section eyebrow="The rules" title="What the AI must do, and can't do">
        <ol className="grid gap-x-12 gap-y-12 md:grid-cols-2">
          {RULES.map((r, i) => (
            <Reveal as="li" key={r.title} delay={(i % 2) * 90} className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 border-t pt-6">
              <span className="row-span-2 text-4xl font-bold tracking-tight text-primary/25 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <h2 className="text-lg font-semibold">{r.title}</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">{r.body}</p>
            </Reveal>
          ))}
        </ol>
      </Section>
      <Section muted eyebrow="Measured" title="How we test it" intro="Each evaluation runs the production code paths against a real model on synthetic data — no real applicants. Reports are versioned in the repository.">
        <div className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-4">
          {RESULTS.map((r, i) => (
            <Reveal key={r.label} delay={i * 80} className="grid content-start gap-1 bg-card p-5 sm:p-6">
              <CountUp value={r.value} className="text-4xl font-bold tracking-tight text-primary tabular-nums" />
              <span className="text-sm font-medium">{r.label}</span>
            </Reveal>
          ))}
        </div>
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/50">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Evaluation</th>
                <th scope="col" className="hidden px-4 py-3 font-semibold md:table-cell">Setup</th>
                <th scope="col" className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {EVALS.map((e) => (
                <tr key={e.name} className="align-top">
                  <th scope="row" className="px-4 py-3 font-medium">{e.name}</th>
                  <td className="hidden px-4 py-3 text-muted-foreground md:table-cell">{e.what}</td>
                  <td className="px-4 py-3">{e.result}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          What the evals changed: flagged lines never count as evidence, because hidden keyword stuffing once raised weak resumes;
          take-homes are now reviewed three times and the middle result counts, because two reviews disagreed too often.{" "}
          <a href={LINKS.github} className="font-medium text-primary hover:underline">Read the details on GitHub</a>.
        </p>
      </Section>
    </>
  );
}
