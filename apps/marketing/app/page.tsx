import { Badge } from "@hirevine/ui/components/badge";
import { ArrowRight, Check, FileCode2, Quote, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Chip } from "@/components/parts";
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

const SCORES = [
  { stage: "Resume", score: 86 },
  { stage: "Take-home", score: 82 },
  { stage: "Assessment", score: 78 },
  { stage: "AI interview", score: 79 },
];

const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

/** One candidate's scores with the evidence around them. It plays once, then rests. Left out where the window has no
 *  room for it under the words: on phones and short tablets. */
function CandidateCard() {
  return (
    <div
      role="img"
      aria-label="An example candidate: four stage scores with the resume line and README section they rest on. The AI suggests advancing them, and the button says You decide."
      className="relative mx-auto hidden h-130 w-full max-w-160 sm:max-lg:tall:block sm:max-lg:tall:[zoom:0.8] lg:block lg:short:[zoom:0.8]"
    >
      {/* Clipped: the corners of a turning square would make the page scroll for a moment. */}
      <div className="absolute inset-0 overflow-clip">
        <span className="orbit"><i /></span>
        <span className="orbit orbit-inner"><i /></span>
      </div>
      <div className="lifted panel absolute top-1/2 left-1/2 flex w-90 -translate-1/2 flex-col gap-4 p-5">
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
      <Chip icon={Quote} className="absolute top-16 left-0">“2k requests per second” · resume, line 5</Chip>
      <Chip icon={ShieldCheck} className="absolute top-4 right-0">Names hidden from the AI</Chip>
      <Chip icon={FileCode2} className="absolute bottom-16 left-0">README §2 · trade-offs</Chip>
      <div className="rise lifted absolute right-0 bottom-9 flex items-center gap-2.5 rounded-lg bg-card px-3.5 py-3 text-sm" style={at(1300)}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-success-foreground"><Check className="size-4" /></span>
        <span>
          <span className="block font-semibold">28 outcomes sent</span>
          <span className="text-muted-foreground">Every candidate, with reasons</span>
        </span>
      </div>
    </div>
  );
}

/** One screen: it fills what the header and footer leave of the window, and only scrolls when the window is too small. */
export default function Home() {
  return (
    <div className={`${CONTAINER} flex flex-1 flex-col`}>
      <StructuredData data={siteSchema()} />
      <section className="grid flex-1 content-center items-center gap-6 py-4 short:py-1.5 lg:grid-cols-[minmax(0,23fr)_minmax(0,20fr)] lg:gap-12">
        <div className="arrive-each flex flex-col gap-6 short:gap-4">
          <h1 className="type-hero max-sm:short:text-3xl">
            <span className="block text-balance">Every applicant assessed.</span>{" "}
            <span className="block text-balance">Every decision explained.</span>
          </h1>
          <p className="type-lead max-w-[33.75rem] max-sm:short:text-base/normal text-muted-foreground">
            Hirevine reads every resume, reviews take-homes and runs first interviews with AI, then shows your team the
            evidence behind each score. You pick the shortlist, and every candidate hears back with reasons.
          </p>
          <nav aria-label="Choose your side" className="mt-1 flex max-w-[33.75rem] flex-col border-t">
            {SIDES.map((s) => (
              <Link key={s.href} href={s.href} className="group flex items-center justify-between gap-4 border-b py-4 short:py-2">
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
    </div>
  );
}
