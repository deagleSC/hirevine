import { Badge } from "@hirevine/ui/components/badge";
import { ArrowRight, Check, CodeXml, FileCode2, FileText, ListChecks, MailCheck, Mic, Quote, ShieldCheck, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Arrive } from "@/components/arrive";
import { ArrowLink, Chip } from "@/components/parts";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteSchema } from "@/lib/seo";
import { CONTAINER, HIRING, JOBSEEKERS, SITE_DESCRIPTION } from "@/lib/site";

export const metadata = pageMetadata({
  title: "AI candidate screening that shows its evidence",
  description: SITE_DESCRIPTION,
  path: "/",
});

const SIDES = [
  { href: HIRING, label: "For hiring teams", body: "Get to a shortlist without reading 200 resumes" },
  { href: JOBSEEKERS, label: "For jobseekers", body: "See every step and hear back from every role" },
];

const STAGES: { icon: LucideIcon; name: string; body: string }[] = [
  { icon: FileText, name: "Resume review", body: "Scores each must-have and quotes the line it found." },
  { icon: CodeXml, name: "Take-home review", body: "Reads the submitted work against your rubric." },
  { icon: ListChecks, name: "Online assessment", body: "Drafts questions for the role and grades the answers." },
  { icon: Mic, name: "AI interview", body: "A voice interview about the candidate’s own projects." },
  { icon: MailCheck, name: "Outcomes with reasons", body: "Drafts personal feedback for everyone, for you to send." },
];

const SCORES = [
  { stage: "Resume", score: 86 },
  { stage: "Take-home", score: 82 },
  { stage: "Assessment", score: 78 },
  { stage: "AI interview", score: 79 },
];

const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

/** One candidate's scores with the evidence around them. It plays once, then rests. */
function CandidateCard() {
  return (
    <div
      role="img"
      aria-label="An example candidate: four stage scores with the resume line and README section they rest on. The AI suggests advancing them, and the button says You decide."
      className="relative mx-auto h-112 w-full max-w-160 sm:h-130"
    >
      {/* Clipped: the corners of a turning square would make the page scroll for a moment. */}
      <div className="absolute inset-0 overflow-clip">
        <span className="orbit"><i /></span>
        <span className="orbit orbit-inner"><i /></span>
      </div>
      <div className="lifted panel absolute top-[43%] left-1/2 flex w-75 -translate-1/2 flex-col gap-4 p-5 sm:top-1/2 sm:w-90">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-muted text-sm font-medium">AK</span>
          <span className="flex-1">
            <span className="block font-heading font-semibold">Aarav Kulkarni</span>
            <span className="text-xs text-muted-foreground">Senior Backend Engineer</span>
          </span>
          <span className="font-heading text-3xl font-bold tabular-nums">82</span>
        </div>
        <div className="flex flex-col gap-2.5 text-sm">
          {SCORES.map((s, i) => (
            <div key={s.stage} className="grid grid-cols-[6rem_minmax(0,1fr)_1.75rem] items-center gap-2.5">
              <span className="text-muted-foreground">{s.stage}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-foreground/15">
                <span className="fill block h-full rounded-full bg-primary" style={{ width: `${s.score}%`, ...at(300 + i * 180) }} />
              </span>
              <span className="text-right font-semibold tabular-nums">{s.score}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Badge variant="ai"><Sparkles aria-hidden /> AI suggests advance</Badge>
          <span className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">You decide</span>
        </div>
      </div>
      <Chip icon={Quote} className="absolute top-16 left-0 hidden sm:flex">“2k requests per second” · resume, line 5</Chip>
      <Chip icon={ShieldCheck} className="absolute top-4 right-0">Names hidden from the AI</Chip>
      <Chip icon={FileCode2} className="absolute bottom-16 left-0 hidden sm:flex">README §2 · trade-offs</Chip>
      <div className="rise lifted absolute right-4 bottom-5 flex items-center gap-2.5 rounded-lg bg-card px-3.5 py-3 text-sm sm:right-0 sm:bottom-9" style={at(1300)}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-success-foreground"><Check className="size-4" /></span>
        <span>
          <span className="block font-semibold">28 outcomes sent</span>
          <span className="text-muted-foreground">Every candidate, with reasons</span>
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className={CONTAINER}>
      <StructuredData data={siteSchema()} />
      <section className="grid items-center gap-6 pt-8 pb-10 sm:pt-12 lg:min-h-209 lg:grid-cols-[minmax(0,23fr)_minmax(0,20fr)] lg:gap-12 lg:py-0">
        <div className="arrive-each flex flex-col gap-6">
          <h1 className="type-hero">
            <span className="block text-balance">Every applicant assessed.</span>{" "}
            <span className="block text-balance">Every decision explained.</span>
          </h1>
          <p className="type-lead max-w-[33.75rem] text-muted-foreground">
            Hirevine reads every resume, reviews take-homes and runs first interviews with AI, then shows your team the
            evidence behind each score. You pick the shortlist, and every candidate hears back with reasons.
          </p>
          <nav aria-label="Choose your side" className="mt-1 flex max-w-[33.75rem] flex-col border-t">
            {SIDES.map((s) => (
              <Link key={s.href} href={s.href} className="group flex items-center justify-between gap-4 border-b py-4">
                <span>
                  <span className="block font-heading text-xl font-semibold group-hover:text-link">{s.label}</span>
                  <span className="text-muted-foreground">{s.body}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>
            ))}
          </nav>
        </div>
        <CandidateCard />
      </section>

      <Arrive as="section" className="border-t py-14 lg:py-18">
        <h2 className="type-headline max-w-3xl text-balance">One AI screening process, from resume to reply</h2>
        <p className="type-lead mt-3 max-w-[42.5rem] text-muted-foreground">
          Use all five stages or only the ones a role needs. Your team sets the criteria, checks the evidence and makes the
          call at each one.
        </p>
        <ol className="mt-6 grid lg:mt-10 lg:grid-cols-5 lg:gap-6">
          {STAGES.map(({ icon: Icon, name, body }) => (
            <li key={name} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-4 gap-y-0.5 border-t py-4.5 lg:flex lg:flex-col lg:gap-2 lg:border-t-2 lg:py-5">
              <Icon className="row-span-2 mt-0.5 size-5 text-link lg:mb-1" aria-hidden />
              <h3 className="font-heading text-lg font-semibold">{name}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
        <ArrowLink href={HIRING} className="mt-6">See how it works for hiring teams</ArrowLink>
      </Arrive>
    </div>
  );
}
