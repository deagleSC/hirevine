import { Note } from "@hirevine/ui/blocks/note";
import { Check, Clock, Flag, Mail, Quote, ShieldCheck, Sparkles } from "lucide-react";

import { Arrive } from "@/components/arrive";
import { Enquiry } from "@/components/enquiry";
import { EvidenceFlow } from "@/components/evidence-flow";
import { Faq, type FaqItem } from "@/components/faq";
import { ArrowLink, BigButton, Chip, Feature, Row, Ticks } from "@/components/parts";
import { Screen } from "@/components/screen";
import { StructuredData } from "@/components/structured-data";
import { appSchema, breadcrumbs, pageMetadata } from "@/lib/seo";
import { CONTAINER, HIRING, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "AI resume screening and interview software",
  description: "Go from 200 applicants to a shortlist you can defend. AI resume screening, take-home review and voice interviews, with quoted evidence behind every score.",
  path: HIRING,
  share: "hiring-teams",
});

const FAQ: FaqItem[] = [
  {
    q: "Does the AI make hiring decisions?",
    a: "No. The AI scores, quotes its evidence and suggests a next step. Your team decides, can change any score with a reason, and nothing reaches a candidate until you release it.",
  },
  {
    q: "How does AI resume screening work in Hirevine?",
    a: "You set the criteria for the role. The AI scores each resume against them and has to quote the line each score rests on. The quote is then checked against the resume, and a score with no matching quote counts as zero.",
  },
  {
    q: "How does the AI interview work?",
    a: "It is a voice interview that candidates take when they are ready. They are told beforehand that the interviewer is an AI. It asks about the role and their own projects, follows up on their answers and shows a live transcript. No audio or video is stored.",
  },
  {
    q: "How do you prevent bias?",
    a: "Names, contact details, links, addresses and dates of birth are removed before the AI reads a resume, and every score must cite evidence. In our bias tests we swapped names and gendered signals 42 times, and no score moved beyond normal variation.",
  },
  {
    q: "Is Hirevine an applicant tracking system?",
    a: "It covers listings, screening, interviews and outcomes for a role. It does not connect to other applicant tracking systems yet. That is planned for the Team plan.",
  },
  {
    q: "What happens to candidate data?",
    a: "Resumes are stored privately and only text with personal details removed goes to AI models. Interview audio is never stored.",
  },
  {
    q: "Which AI models do you use?",
    a: "Models are routed through OpenRouter: OpenAI’s open-weight gpt-oss-120b, with gpt-oss-20b as a fallback, for drafting, scoring and conversation. Voice interviews run on LiveKit, with Deepgram for speech to text and Cartesia for the interviewer’s voice.",
  },
  {
    q: "Can we use it for live hiring today?",
    a: "Not yet. Hirevine is in preview. Invited teams can use the whole process, while the legal terms are still in draft and usage limits are low.",
  },
];

const SIZES = "(min-width: 1440px) 760px, (min-width: 1024px) 54vw, 94vw";

export default function HiringTeamsPage() {
  return (
    <div className={CONTAINER}>
      <StructuredData data={appSchema()} />
      <StructuredData data={breadcrumbs("For hiring teams", HIRING)} />

      <section className="arrive-each flex max-w-4xl flex-col items-start gap-6 pt-10 pb-10 sm:pt-16 lg:pt-24 lg:pb-14">
        <h1 className="type-display text-balance">Go from 200 applicants to a shortlist you can defend.</h1>
        <p className="type-lead max-w-[41.25rem] text-muted-foreground">
          AI resume screening, take-home review, assessments and voice interviews in one place. Every score quotes the
          candidate’s own words, so your team can check it, change it and explain it.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <BigButton href={LINKS.requestAccess}>Request access</BigButton>
          <ArrowLink href="#how">See how it works</ArrowLink>
        </div>
      </section>

      <section className="relative pb-12 lg:px-6 lg:pb-6">
        <Screen
          name="home"
          alt="Hirevine home for hiring teams: open listings, what needs attention and how many applicants are waiting for review"
          sizes="(min-width: 1440px) 1296px, 94vw"
          priority
          className="tilt"
        />
        <Chip icon={Sparkles} className="absolute top-[18%] left-0 hidden lg:flex">17 candidates ready for your decision</Chip>
        <Chip icon={ShieldCheck} className="absolute top-[-2%] right-0 hidden lg:flex">Fairness check passed</Chip>
        <Chip icon={Check} className="absolute right-[4%] bottom-8 lg:bottom-[14%]">Nothing is sent until you confirm</Chip>
      </section>

      <Arrive as="section" id="grounded" className="scroll-mt-16 border-t py-14 lg:mt-16 lg:py-18">
        <EvidenceFlow>
          <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
            <div className="flex flex-col gap-4">
              <h2 className="type-headline text-balance">Every score comes from something you can open and read</h2>
              <p className="type-lead max-w-[42.5rem] text-muted-foreground">
                The AI only sees your job description, your rubric and what the candidate gave you. It never searches the web
                or guesses about the person. Scroll through the stages to see exactly what each one reads.
              </p>
            </div>
            <Note tone="ai" icon={ShieldCheck} title="Never used for scoring">
              Names, contact details, links, addresses and dates of birth are removed before the AI reads a resume.
            </Note>
          </div>
        </EvidenceFlow>
      </Arrive>

      <div id="how" className="scroll-mt-16">
        <Feature
          eyebrow="Step 1: set up"
          title="Paste a job description. Get a hiring process."
          body="Hirevine turns it into a listing, screening criteria and the stages to run. Edit any of it, and see unfair requirements flagged before you publish."
          points={["Screening criteria from your must-haves", "A take-home, an assessment and interview topics", "Age, gender and college requirements flagged"]}
        >
          <Screen name="builder" alt="A job description in the chat and the hiring stages drafted from it" sizes={SIZES} />
          <Chip icon={Flag} className="absolute bottom-[16%] -left-3 hidden lg:flex">Requirement flagged</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="Step 2: review"
          title="See why, not only how much."
          body="Open any score to read the resume line, the passage in the take-home or the interview answer behind it. If you disagree, change it and leave a reason."
          points={["Quotes are checked against the original", "The strongest candidates first, with reasons", "Every change is recorded"]}
        >
          <Screen name="report" alt="A candidate report where each score sits beside its quoted evidence" sizes={SIZES} />
          <Chip icon={Quote} className="absolute -right-3 bottom-[14%] hidden lg:flex">Quoted from the resume</Chip>
        </Feature>
        <Feature
          eyebrow="Step 3: decide"
          title="Reply to everyone in one go."
          body="Hirevine drafts a personal message for each candidate, with feedback from the stages they took. Edit what you like, then release them all at the same time."
          points={["No candidate left waiting", "Feedback based on their own work", "Nothing is sent until you release it"]}
        >
          <Screen name="outcome" alt="Ranked candidates with their drafted outcome messages, ready to release" sizes={SIZES} />
          <Chip icon={Mail} className="absolute bottom-[18%] -left-3 hidden lg:flex">Outcomes ready to release</Chip>
        </Feature>
        <Feature
          flip
          eyebrow="Step 4: improve"
          title="Find where good candidates drop out."
          body="See pass rates, drop-off and how often your team agrees with the AI for each listing, and adjust the next one with real numbers."
          points={["Pass rates by stage", "Where applicants stop", "Agreement between your team and the AI"]}
        >
          <Screen name="analytics" alt="Listing analytics with the hiring funnel by stage" sizes={SIZES} />
        </Feature>
      </div>

      <Row id="pricing" label="Pricing">
        <div className="grid gap-12 md:grid-cols-2">
          <div className="flex flex-col items-start gap-4">
            <div className="flex w-full items-baseline justify-between font-heading">
              <h3 className="text-lg font-semibold">Preview</h3>
              <span className="text-3xl font-bold">₹0</span>
            </div>
            <Ticks points={["2 job listings, 200 applicants each", "All five stages, voice interviews included", "Fairness checks and a full change history", "By invitation, for your whole hiring team"]} />
            <BigButton href={LINKS.requestAccess}>Request access</BigButton>
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between font-heading">
              <h3 className="text-lg font-semibold">Team</h3>
              <span className="text-3xl font-bold">Coming soon</span>
            </div>
            <Ticks icon={Clock} points={["More listings and applicants", "Single sign-on and detailed roles", "Connection to your applicant tracking system"]} />
          </div>
        </div>
      </Row>

      <Row id="faq" label="Questions hiring teams ask">
        <Faq items={FAQ} />
        <p className="mt-6 text-muted-foreground">
          Have another question?{" "}
          <a href="/contact" className="font-medium text-link hover:opacity-80">Contact support</a>
        </p>
      </Row>

      <Arrive as="section" id="contact" className="grid scroll-mt-16 items-start gap-10 border-t py-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-18 lg:py-24">
        <div className="flex flex-col gap-4">
          <h2 className="type-headline text-balance">Fill your next role with evidence, not guesswork</h2>
          <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
            Hirevine is free during the preview and open by invitation. Tell us what you are hiring for. If it is a good fit,
            we email you a link to set up your team.
          </p>
          <p className="max-w-md text-muted-foreground">
            Already using Hirevine? Ask your organisation&apos;s administrator for an invitation, or{" "}
            <a href={LINKS.managerSignIn} className="font-medium text-link hover:opacity-80">sign in</a>.
          </p>
        </div>
        <Enquiry />
      </Arrive>
    </div>
  );
}
