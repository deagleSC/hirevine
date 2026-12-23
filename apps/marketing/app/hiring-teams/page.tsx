import { Note } from "@hirevine/ui/blocks/note";
import { Flag, ListChecks, Mail, Quote, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";

import { Faq, faqSchema, type FaqItem } from "@/components/faq";
import { ArrowLink, BigButton, Chip, Closing, Feature, Row } from "@/components/parts";
import { Results } from "@/components/results";
import { Screen } from "@/components/screen";
import { Story } from "@/components/story";
import { StructuredData } from "@/components/structured-data";
import { CONTACT_EMAIL, CONTAINER, HIRING, LINKS, SITE_DESCRIPTION, SITE_NAME, siteUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "For hiring teams",
  description: "Resume review, take-homes, assessments and spoken AI interviews. Every score quotes its evidence, and your team makes every decision.",
  alternates: { canonical: HIRING },
};

const FAQ: FaqItem[] = [
  {
    q: "Does the AI make hiring decisions?",
    a: "No. AI scores and drafts; people decide. You can override any score with a reason, every decision needs a note, and nothing reaches candidates until your team releases it.",
  },
  {
    q: "How does the AI interview work?",
    a: "Candidates are told up front that the interviewer is an AI. It’s a voice call: the interviewer asks, listens and follows up. Speech is turned into text as they talk, and no audio or video is kept. Questions follow the role’s themes and refer to projects from the candidate’s own resume.",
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
    a: "Not yet. Hirevine is in preview: you can try the full flow end to end, but the legal terms are drafts and limits are conservative.",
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
      <StructuredData
        data={{
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          name: SITE_NAME,
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: siteUrl(),
          description: SITE_DESCRIPTION,
          offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
        }}
      />
      <StructuredData data={faqSchema(FAQ)} />

      <div className={CONTAINER}>
        <section className="flex flex-col items-start gap-6 pt-12 pb-10 sm:pt-16 lg:pt-24 lg:pb-14">
          <h1 className="type-display max-w-4xl">
            Screen every applicant fairly.
            <br />
            Decide every hire yourself.
          </h1>
          <p className="type-lead max-w-[37.5rem] text-muted-foreground">
            Resume review, take-homes, assessments and spoken AI interviews. Every AI stage works only from your job
            description, your criteria and the applicant’s own work, and every score quotes its evidence.
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <BigButton href={LINKS.tryPreview}>Try the preview</BigButton>
            <ArrowLink href="#how">See how it works</ArrowLink>
          </div>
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
          <Chip icon={ListChecks} className="absolute right-[4%] bottom-[16%] hidden lg:flex">Nothing moves until you confirm</Chip>
        </section>

        <section id="how" className="scroll-mt-16 border-t pt-14 lg:pt-18">
          <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
            <div className="flex flex-col gap-4">
              <p className="font-heading text-sm font-semibold text-link">Grounded in known data</p>
              <h2 className="type-headline max-w-2xl">Every AI stage works from what you already know.</h2>
              <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">
                Your job description and criteria, and the applicant’s own resume, work and answers. No web searches, no
                guesses about the person. Follow one resume line all the way through.
              </p>
            </div>
            <Note tone="ai" title="Removed before any model reads a resume">
              Names, email addresses, phone numbers, links, street addresses and dates of birth.
            </Note>
          </div>
          <div className="story-space pt-12 pb-16"><Story /></div>
        </section>

        <Feature
          eyebrow="01 · Set up"
          title="Describe the role. Get a pipeline."
          body="Paste a job description into the chat. Hirevine drafts the listing and a pipeline you can edit on a canvas, and flags anything unfair before you publish."
          points={["Resume criteria from your must-haves", "A take-home, an assessment and interview topics", "Requirements about age, gender or background are flagged"]}
        >
          <Screen name="builder" alt="A job description in the chat, and the five-stage pipeline drafted from it" sizes={FEATURE_SIZES} />
          <Chip icon={Flag} className="absolute bottom-[12%] -left-3 hidden lg:flex">Requirement flagged</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="02 · Review"
          title="Evidence, not guesses."
          body="Every score quotes what it rests on: a line in the resume, a passage in the take-home, an answer in the interview. You decide, with the AI’s suggestion beside you."
          points={["Quotes are checked against the source", "You see the resume exactly as the AI saw it", "Override any score, with a reason on record"]}
        >
          <Screen name="report" alt="A candidate’s resume report: each criterion with its quoted line, beside the resume with the name removed" sizes={FEATURE_SIZES} />
          <Chip icon={Quote} className="absolute top-[8%] -right-3 hidden lg:flex">“3k requests a second” · line 4</Chip>
        </Feature>
        <Feature
          eyebrow="03 · Decide"
          title="Release outcomes together."
          body="Shortlist and not-selected messages are drafted for you with feedback from each stage, and go to everyone at the same moment."
          points={["Every applicant hears back", "Feedback written for each person", "Edit every message before it goes"]}
        >
          <Screen name="outcome" alt="The outcome page: ranked candidates and their drafted messages, ready to release" sizes={FEATURE_SIZES} />
          <Chip icon={Mail} className="absolute bottom-[16%] -left-3 hidden lg:flex">Nothing sent until you release</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="04 · Improve"
          title="See the whole funnel."
          body="Pass rates, drop-off and time in each stage for every listing, so you can tune the pipeline instead of guessing."
          points={["Pass rates by stage", "Where applicants drop off", "How often you agree with the AI"]}
        >
          <Screen name="analytics" alt="Listing analytics: the funnel by stage, and how often decisions matched the AI" sizes={FEATURE_SIZES} />
        </Feature>

        <Row label="Measured">
          <Results />
          <ArrowLink href="/responsible-ai" className="mt-6">How we test</ArrowLink>
        </Row>

        <Row id="pricing" label="Pricing">
          <div className="grid gap-12 md:grid-cols-2">
            <div className="flex flex-col items-start gap-4">
              <p className="flex w-full items-baseline justify-between font-heading">
                <span className="text-lg font-semibold">Preview</span>
                <span className="text-3xl font-bold">₹0</span>
              </p>
              <ul className="flex flex-col gap-2 text-muted-foreground">
                <li>2 job listings, 200 applicants each</li>
                <li>All five stages, AI interview included</li>
                <li>Requirement checks and a history of every change</li>
              </ul>
              <BigButton href={LINKS.tryPreview}>Try the preview</BigButton>
            </div>
            <div className="flex flex-col gap-4">
              <p className="flex items-baseline justify-between font-heading">
                <span className="text-lg font-semibold">Team</span>
                <span className="text-3xl font-bold">Later</span>
              </p>
              <ul className="flex flex-col gap-2 text-muted-foreground">
                <li>More listings and applicants</li>
                <li>Team roles and shared reviews</li>
                <li>Links to your applicant tracking system</li>
              </ul>
              <p className="text-sm text-muted-foreground">Planned, with no date or price yet.</p>
            </div>
          </div>
        </Row>

        <Row id="faq" label="FAQ">
          <Faq items={FAQ} />
          <p className="mt-6 text-muted-foreground">
            Something else?{" "}
            <a href={CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}` : `${LINKS.github}/issues`} className="font-medium text-link hover:underline">
              {CONTACT_EMAIL ? "Email us" : "Ask on GitHub"}
            </a>
          </p>
        </Row>
      </div>
      <Closing title="Make your next hire on Hirevine." action={{ label: "Try the preview", href: LINKS.tryPreview }} />
    </>
  );
}
