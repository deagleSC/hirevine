import { Check, Clock } from "lucide-react";

import { Faq, type FaqItem } from "@/components/faq";
import { ArrowLink, BigButton, Chip, Closing, Feature, Row } from "@/components/parts";
import { Laptop, LaptopAndPhone, Phone } from "@/components/screen";
import { StructuredData } from "@/components/structured-data";
import { breadcrumbs, pageMetadata } from "@/lib/seo";
import { CONTAINER, JOBSEEKERS, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Jobs with clear steps and real feedback",
  description: "Apply once, see where you stand at every step, and get an outcome with reasons from every role. Free for jobseekers, with an AI interview about your own work.",
  path: JOBSEEKERS,
  share: "jobseekers",
});

const STEPS = [
  { title: "Apply with your resume", body: "Upload a PDF or Word file, add your details and send it. It takes about 3 minutes." },
  { title: "See every step for that role", body: "Once you apply, you see each stage, what it asks of you and when it is due." },
  { title: "Talk about your own work", body: "A short voice interview with an AI about your projects. You start it when you are ready." },
  { title: "Hear back, with reasons", body: "Everyone gets an outcome and feedback on what stood out and what to work on." },
];

const DATA = [
  { title: "Your voice is never stored", body: "The interview is turned into text while you speak. No audio or video is kept." },
  { title: "Your name stays out of scoring", body: "Names, contact details, links and dates of birth are removed before any AI reads your resume." },
  { title: "Salary details are never scored", body: "Only the hiring team for that role sees your CTC and notice period." },
];

const FAQ: FaqItem[] = [
  {
    q: "Is the interviewer a person?",
    a: "No, and you are told so before you start. An AI asks about the role and your projects and follows up on your answers. Someone on the hiring team reviews the result and makes the decision.",
  },
  {
    q: "What do I need for an AI interview?",
    a: "An up-to-date browser, a microphone and a quiet room. You test your microphone first, and the timer starts only when you select Start. You can ask for a question to be repeated.",
  },
  {
    q: "Will the AI judge my accent or how I write?",
    a: "It is told not to, and it never asks about age, family, religion, health or nationality. Scores have to point to what you said or wrote.",
  },
  {
    q: "Who sees my CTC and notice period?",
    a: "Only the hiring team for that role. They are never used to score you.",
  },
  {
    q: "When will I hear back?",
    a: "When the hiring team releases outcomes, everyone who applied is told at the same time. Until then you can see your progress and what is due next.",
  },
  {
    q: "Can I have my data deleted?",
    a: "Yes. Contact support to take back your consent, or to ask for a copy of your data or its deletion.",
  },
  {
    q: "Does it cost anything?",
    a: "No. Hirevine is free for jobseekers. It is in preview, so most roles you see are from teams trying it out.",
  },
];

export default function JobseekersPage() {
  return (
    <>
      <StructuredData data={breadcrumbs("For jobseekers", JOBSEEKERS)} />
      <div className={CONTAINER}>
        <section className="grid items-center gap-10 pt-8 pb-12 sm:pt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:pt-18">
          <div className="arrive-each flex flex-col items-start gap-6">
            <h1 className="type-hero text-balance">Apply once. Always know where you stand.</h1>
            <p className="type-lead max-w-[32.5rem] text-muted-foreground">
              Follow every step of your application, show your skills through your own work, and get a clear answer with
              reasons, whatever the outcome.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <BigButton href={LINKS.browseJobs}>Browse open roles</BigButton>
              <ArrowLink href={LINKS.candidateSignUp}>Create an account</ArrowLink>
            </div>
          </div>
          <LaptopAndPhone
            laptop={{ name: "applications", alt: "Your applications on a laptop, with the next step and its deadline first", priority: true }}
            phone={{ name: "phone-interview", alt: "A voice interview with the AI interviewer on a phone" }}
          >
            <Chip icon={Clock} className="absolute bottom-[2%] left-0 z-2 hidden sm:flex">Take-home due in 3 days</Chip>
            <Chip icon={Check} className="absolute top-[-5%] right-[2%] z-2 hidden sm:flex">Shortlisted, feedback ready</Chip>
          </LaptopAndPhone>
        </section>

        <Row id="how" label="How it works">
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-4 border-b py-4.5 first:pt-0">
                <span className="font-heading text-lg font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
                <div>
                  <h3 className="font-heading text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1 text-muted-foreground">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Row>

        <Feature
          flip
          eyebrow="Before you apply"
          title="See every step first."
          body="Each role shows what the work is, what the team looks for and every stage you will go through. Decide if it is worth your time before you send anything."
          points={["Every stage and what it asks of you", "How AI is used, explained before you agree", "Apply in about 3 minutes with your resume"]}
        >
          <LaptopAndPhone
            flip
            laptop={{ name: "jobs", alt: "Open roles with their company, city and level" }}
            phone={{ name: "phone-job", alt: "A job page with the hiring steps listed" }}
          />
        </Feature>
        <Feature
          eyebrow="The AI interview"
          title="Talk about work you have done."
          body="A voice interview about your own projects, on your laptop or phone. You can read along as it is written down, and nothing you say is stored as audio."
          points={["Start when you are ready", "A live transcript beside the call", "Ask for any question to be repeated"]}
        >
          <div className="px-[4%]"><Laptop name="interview" alt="An AI interview on a laptop with the live transcript open beside it" /></div>
        </Feature>
        <Feature
          flip
          eyebrow="After you apply"
          title="No more wondering if anyone read it."
          body="Your applications page shows where you are in every role and what to do next. When the team decides, everyone hears at the same time, with reasons."
          points={["Your next step and its deadline first", "Feedback reviewed by the hiring team", "A reply for every applicant"]}
        >
          <div className="flex items-start justify-center gap-3 sm:gap-7">
            <Phone name="phone-applications" alt="Your applications on a phone" className="max-sm:w-[46%] max-sm:shrink" />
            <Phone name="phone-outcome" alt="An outcome with what stood out and where to grow" className="mt-12 max-sm:w-[46%] max-sm:shrink" />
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

        <Row id="faq" label="Questions candidates ask">
          <Faq items={FAQ} />
        </Row>
      </div>
      <Closing title="Find a role that tells you where you stand." action={{ label: "Browse open roles", href: LINKS.browseJobs }} />
    </>
  );
}
