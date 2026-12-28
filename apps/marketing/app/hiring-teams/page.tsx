import { Note } from "@hirevine/ui/blocks/note";
import { Flag, ListChecks, Mail, Quote, ShieldCheck } from "lucide-react";

import { Enquiry } from "@/components/enquiry";
import { Faq, faqSchema, type FaqItem } from "@/components/faq";
import { ArrowLink, BigButton, Chip, Feature, Row } from "@/components/parts";
import { PipelineScene } from "@/components/pipeline-scene";
import { Results } from "@/components/results";
import { Screen } from "@/components/screen";
import { Story } from "@/components/story";
import { Arrive } from "@/components/arrive";
import { StructuredData } from "@/components/structured-data";
import { appSchema, pageMetadata } from "@/lib/seo";
import { CONTAINER, HIRING, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "AI screening and interviews for hiring teams",
  description: "Resume review, take-homes, assessments and spoken AI interviews. Every score quotes its evidence, and your team makes every decision.",
  path: HIRING,
  share: "hiring-teams",
});

const FAQ: FaqItem[] = [
  {
    q: "How do we request access?",
    a: "Access is by invitation. Contact us with details of your hiring needs. If Hirevine is a good fit, we send you a link to set up your organisation, and you can then invite the rest of your team.",
  },
  {
    q: "Does the AI make hiring decisions?",
    a: "No. AI scores and drafts, and your team decides. Any score can be overridden with a reason, every decision requires a note, and nothing reaches candidates until your team releases it.",
  },
  {
    q: "How does the AI interview work?",
    a: "Candidates are informed in advance that the interviewer is an AI. The interview is a voice call in which the interviewer asks questions, listens and follows up. Speech is transcribed in real time, and no audio or video is stored. Questions follow the role’s themes and refer to projects from the candidate’s own resume.",
  },
  {
    q: "How do you prevent bias?",
    a: "Personal details are removed before any model sees a resume, models are told not to consider protected characteristics, accent or writing style, and every score must cite evidence. Our bias audit swaps names and gendered signals: none of 42 variants moved beyond run-to-run noise.",
  },
  {
    q: "What happens with candidate data?",
    a: "Resumes are stored privately, only redacted text goes to AI models, and interview audio is never stored. Candidates can withdraw an application, and their consent with it, before the outcome. Automatic deletion and self-serve data export come before we open for live hiring.",
  },
  {
    q: "Is it ready for real hiring?",
    a: "Not yet. Hirevine is in preview. Invited teams can use the complete workflow, but the legal terms are in draft and usage limits are conservative.",
  },
  {
    q: "Which AI models do you use?",
    a: "Models are routed through OpenRouter: OpenAI’s open-weight gpt-oss-120b, with gpt-oss-20b as a fallback, for drafting, scoring and conversation. Voice interviews run on LiveKit, with Deepgram for speech to text and Cartesia for the interviewer’s voice.",
  },
];

const FEATURE_SIZES = "(min-width: 1440px) 760px, (min-width: 1024px) 54vw, 94vw";

export default function HiringTeamsPage() {
  return (
    <>
      <StructuredData data={appSchema()} />
      <StructuredData data={faqSchema(FAQ)} />

      <div className={CONTAINER}>
        <section className="grid items-center gap-12 pt-12 pb-14 sm:pt-16 lg:grid-cols-2 lg:gap-16 lg:pt-20 lg:pb-20">
          <div className="arrive-each flex flex-col items-start gap-6">
            <h1 className="type-display">
              <span className="block text-balance">Screen every applicant fairly.</span>
              <span className="block text-balance">Decide every hire yourself.</span>
            </h1>
            <p className="type-lead max-w-[37.5rem] text-muted-foreground">
              Resume review, take-homes, assessments and spoken AI interviews. Every AI stage works only from your job
              description, your criteria and the applicant’s own work, and every score quotes its evidence.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <BigButton href={LINKS.contactUs}>Contact us</BigButton>
              <ArrowLink href="#how">See how it works</ArrowLink>
            </div>
          </div>
          <PipelineScene />
        </section>

        <section className="relative pb-14 lg:px-6 lg:pb-24">
          <Screen
            name="board"
            alt="The candidates board: eleven applicants with their stage, status, resume score and the AI’s recommendation"
            sizes="(min-width: 1440px) 1296px, 94vw"
            priority
            className="tilt"
          />
          <Chip icon={ShieldCheck} className="absolute top-[6%] right-0 hidden lg:flex">Names hidden from the model</Chip>
          <Chip icon={ListChecks} className="absolute right-[4%] bottom-[16%] hidden lg:flex">No action until you confirm</Chip>
        </section>

        <section id="how" className="scroll-mt-16 border-t pt-14 lg:pt-18">
          <Arrive className="grid items-end gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
            <div className="flex flex-col gap-4">
              <p className="font-heading text-sm font-semibold text-link">Grounded in your data</p>
              <h2 className="type-headline max-w-2xl">Every AI stage works from information you already hold.</h2>
              <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">
                Your job description and criteria, and the applicant’s own resume, work and answers. No web searches and no assumptions about the person. Follow a single resume line through the entire process.
              </p>
            </div>
            <Note tone="ai" title="Removed before any model reads a resume">
              Names, email addresses, phone numbers, links, street addresses and dates of birth.
            </Note>
          </Arrive>
          <div className="story-space pt-12 pb-16"><Story /></div>
        </section>

        <Feature
          eyebrow="01 · Set up"
          title="From job description to hiring pipeline."
          body="Provide a job description. Hirevine drafts the listing and an editable hiring pipeline, and flags potentially discriminatory requirements before you publish."
          points={["Resume criteria from your must-haves", "A take-home, an assessment and interview topics", "Requirements about age, gender or background are flagged"]}
        >
          <Screen name="builder" alt="A job description in the chat, and the five-stage pipeline drafted from it" sizes={FEATURE_SIZES} />
          <Chip icon={Flag} className="absolute bottom-[12%] -left-3 hidden lg:flex">Requirement flagged</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="02 · Review"
          title="Evidence behind every score."
          body="Every score cites its source: a line in the resume, a passage in the assignment, an answer in the interview. Your team decides, with the AI recommendation for reference."
          points={["Quotes are checked against the source", "You see the resume exactly as the AI saw it", "Override any score, with a reason on record"]}
        >
          <Screen name="report" alt="A candidate’s resume report: each criterion with its quoted line, beside the resume with the name removed" sizes={FEATURE_SIZES} />
          <Chip icon={Quote} className="absolute top-[8%] -right-3 hidden lg:flex">“3k requests a second” · line 4</Chip>
        </Feature>
        <Feature
          eyebrow="03 · Decide"
          title="Release all outcomes together."
          body="Shortlist and not-selected messages are drafted with feedback from each stage and sent to all applicants at the same time."
          points={["A response for every applicant", "Feedback written for each person", "Every message editable before release"]}
        >
          <Screen name="outcome" alt="The outcome page: ranked candidates and their drafted messages, ready to release" sizes={FEATURE_SIZES} />
          <Chip icon={Mail} className="absolute bottom-[16%] -left-3 hidden lg:flex">Nothing is sent until you release</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="04 · Improve"
          title="Full visibility of your funnel."
          body="Pass rates, drop-off and time in stage for every listing, so you can refine your process with data."
          points={["Pass rates by stage", "Where applicants drop off", "Agreement between your team and the AI"]}
        >
          <Screen name="analytics" alt="Listing analytics: the funnel by stage, and how often decisions matched the AI" sizes={FEATURE_SIZES} />
        </Feature>

        <Row label="Evaluation results">
          <Results />
          <ArrowLink href="/responsible-ai" className="mt-6">How we test</ArrowLink>
        </Row>

        <Row id="pricing" label="Pricing">
          <div className="grid gap-6 md:grid-cols-2">
            <div className="panel flex flex-col items-start gap-4 p-6">
              <div className="flex w-full items-baseline justify-between font-heading">
                <h3 className="text-lg font-semibold">Preview</h3>
                <span className="text-3xl font-bold">₹0</span>
              </div>
              <ul className="flex flex-col gap-2 text-muted-foreground">
                <li>By invitation, for your whole hiring team</li>
                <li>2 job listings to start, 200 applicants each</li>
                <li>All five stages, AI interview included</li>
                <li>Requirement checks and a complete change history</li>
              </ul>
              <BigButton href={LINKS.contactUs}>Contact us</BigButton>
            </div>
            <div className="well flex flex-col gap-4 p-6">
              <div className="flex items-baseline justify-between font-heading">
                <h3 className="text-lg font-semibold">Team</h3>
                <span className="text-3xl font-bold">Coming soon</span>
              </div>
              <ul className="flex flex-col gap-2 text-muted-foreground">
                <li>Higher listing and applicant limits</li>
                <li>Single sign-on and granular roles</li>
                <li>Integration with your applicant tracking system</li>
              </ul>
              <p className="text-sm text-muted-foreground">Planned. Availability and pricing to be announced.</p>
            </div>
          </div>
        </Row>

        <Row id="faq" label="FAQ">
          <Faq items={FAQ} />
          <p className="mt-6 text-muted-foreground">
            Have another question?{" "}
            <a href="/contact" className="font-medium text-link hover:opacity-80">
              Contact support
            </a>
          </p>
        </Row>
        <Arrive as="section" id="contact" className="grid scroll-mt-16 gap-10 border-t py-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20 lg:py-24">
          <div className="flex flex-col gap-4">
            <h2 className="type-closing">Make your next hire with Hirevine.</h2>
            <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
              Hiring teams join by invitation. Tell us about your needs, and our team will be in touch.
            </p>
            <p className="max-w-md text-muted-foreground">
              Already using Hirevine? Ask your organisation&apos;s administrator for an invitation, or{" "}
              <a href={LINKS.managerSignIn} className="font-medium text-link hover:opacity-80">sign in</a>.
            </p>
          </div>
          <Enquiry />
        </Arrive>
      </div>
    </>
  );
}
