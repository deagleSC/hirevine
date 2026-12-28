import { cn } from "@hirevine/ui/lib/utils";
import { Check, Clock } from "lucide-react";
import type { CSSProperties } from "react";

import { Faq, faqSchema, type FaqItem } from "@/components/faq";
import { ArrowLink, BigButton, Chip, Closing, Feature, Row } from "@/components/parts";
import { Phone, PhoneScreen } from "@/components/screen";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata } from "@/lib/seo";
import { CONTAINER, JOBSEEKERS, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Jobs with clear steps and real feedback",
  description: "See every step before you apply, take each one on your own schedule, and receive reasons with every outcome. Free for jobseekers.",
  path: JOBSEEKERS,
  share: "jobseekers",
});

// `from` is how far through the list each step reaches the middle of the window, when each is 48vh tall.
const STEPS = [
  { title: "Review the process first", body: "Each job page lists the steps that company uses, before you apply.", screen: "phone-job", alt: "A job page with its hiring steps listed", from: "0%" },
  { title: "Apply with your resume", body: "Upload a PDF or Word file and read exactly how it will be assessed.", screen: "phone-apply", alt: "The application form with resume upload", from: "33%" },
  { title: "Discuss your own work", body: "A short spoken interview about your projects. You start it when you’re ready.", screen: "phone-interview", alt: "A spoken interview with the AI interviewer and a live transcript", from: "49%" },
  { title: "Receive an outcome with reasons", body: "Every applicant receives an outcome and individual feedback.", screen: "phone-outcome", alt: "A released outcome with what stood out and where to grow", from: "65%" },
];

const DATA = [
  { title: "Audio is never stored", body: "Your answers are transcribed as you speak. No audio or video is stored." },
  { title: "Names are excluded from scoring", body: "Your name and contact details are removed before any AI reads your resume." },
  { title: "Withdraw at any time", body: "Withdraw an application, and your consent with it, any time before the outcome." },
];

const FAQ: FaqItem[] = [
  {
    q: "Is the interviewer a person?",
    a: "No, and this is made clear before you start. An AI asks about the role and the projects on your resume, and follows up on your answers. A member of the hiring team reviews the result and makes the decision.",
  },
  {
    q: "What do I need for the interview?",
    a: "A current browser, a microphone and a quiet room. You test your microphone first, and the timer starts only when you select Start. You can ask the interviewer to repeat a question. Remain on the page, as leaving it results in a warning.",
  },
  {
    q: "Who sees my CTC and notice period?",
    a: "Only the hiring team for that role. Both are optional, and they’re never used to score you.",
  },
  {
    q: "Will the AI judge my accent or how I write?",
    a: "It is instructed not to, and never asks about age, family, religion, health or nationality. Scores have to point to what you actually said or wrote.",
  },
  {
    q: "When will I receive a decision?",
    a: "When the hiring team releases outcomes, every applicant is informed at the same time. Until then you can see your progress, but not scores or rankings.",
  },
  {
    q: "Does it cost anything?",
    a: "No. Hirevine is free for jobseekers. It’s in preview, so you’ll mostly see roles from teams trying it out.",
  },
];

export default function JobseekersPage() {
  return (
    <>
      <StructuredData data={faqSchema(FAQ)} />
      <div className={CONTAINER}>
        <section className="grid items-center gap-10 pt-12 pb-14 lg:grid-cols-2 lg:gap-12 lg:pt-18">
          <div className="arrive-each flex flex-col items-start gap-6">
            <h1 className="type-display">
              Apply once.
              <br />
              Know where you stand.
            </h1>
            <p className="type-lead max-w-[32.5rem] text-muted-foreground">
              See every step before you apply, take each one on your own schedule, and receive meaningful feedback from every role.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <BigButton href={LINKS.browseJobs}>Browse open roles</BigButton>
              <ArrowLink href={LINKS.candidateSignUp}>Create an account</ArrowLink>
            </div>
          </div>
          <div className="relative mx-auto arrive-each h-130 w-full max-w-lg sm:h-165 lg:max-w-xl">
            <Phone name="phone-application" alt="An application with its steps and what to do next" className="absolute top-0 left-0 sm:left-[2%]" />
            <Phone name="phone-interview" alt="A spoken interview with the AI interviewer" className="absolute top-14 right-0" />
            <Chip icon={Clock} className="absolute bottom-[18%] -left-4 hidden sm:flex">Interview due in 7 days</Chip>
            <Chip icon={Check} className="absolute top-0 right-0 hidden sm:flex">Shortlisted · feedback ready</Chip>
          </div>
        </section>

        <Row id="how" label="How it works">
          <div className="walk grid gap-16 lg:grid-cols-[minmax(0,1fr)_auto]">
            <ol>
              {STEPS.map((s, i) => (
                <li key={s.title} className="walk-step border-b py-4.5 last:border-b-0" style={{ "--from": s.from, "--to": STEPS[i + 1]?.from ?? "100%" } as CSSProperties}>
                  <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-4">
                    <span className="font-heading font-semibold text-muted-foreground tabular-nums">0{i + 1}</span>
                    <div>
                      <h3 className="font-heading text-lg font-semibold">{s.title}</h3>
                      <p className="mt-1 max-w-md text-muted-foreground">{s.body}</p>
                      <Phone name={s.screen} alt={s.alt} className="walk-own my-6" />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div aria-hidden className="scene-only lg:pr-[8vw]">
              <div className="walk-phone">
                <Phone>
                  {STEPS.map((s, i) => (
                    <div key={s.screen} className={cn(i > 0 && "later")} style={{ "--from": s.from } as CSSProperties}>
                      <PhoneScreen name={s.screen} alt="" />
                    </div>
                  ))}
                </Phone>
              </div>
            </div>
          </div>
        </Row>

        <Feature
          flip
          eyebrow="Full transparency"
          title="Clear communication after you apply."
          body="Your applications page shows the status of every application and what is due next. When the hiring team decides, every applicant is informed at the same time, with reasons."
          points={["Your next step and its deadline first", "Feedback reviewed by the hiring team", "The same format for every applicant"]}
        >
          <div className="flex justify-center gap-6">
            <Phone name="phone-outcome" alt="A released outcome with what stood out and where to grow" />
            <Phone name="phone-job" alt="A job page with its hiring steps" className="hidden sm:block" />
          </div>
        </Feature>

        <Row label="Your data">
          <div className="grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {DATA.map((d) => (
              <div key={d.title}>
                <h3 className="font-heading text-lg font-semibold">{d.title}</h3>
                <p className="mt-2 text-muted-foreground">{d.body}</p>
              </div>
            ))}
          </div>
        </Row>

        <Row id="faq" label="FAQ">
          <Faq items={FAQ} />
        </Row>
      </div>
      <Closing title="Find your next role with a clear process." action={{ label: "Browse open roles", href: LINKS.browseJobs }} />
    </>
  );
}
