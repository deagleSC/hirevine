import { Badge } from "@hirevine/ui/components/badge";
import { ArrowRight, Check, FileCode2, Quote, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";

import { Chip } from "@/components/parts";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, siteSchema } from "@/lib/seo";
import { AUDIENCES, CONTAINER, SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";

export const metadata = pageMetadata({
  title: `${SITE_NAME}: AI candidate screening that shows its work`,
  wholeTitle: true,
  description: SITE_DESCRIPTION,
  path: "/",
});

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
      className="relative mx-auto w-full max-w-160 sm:h-130"
    >
      {/* Clipped: the corners of a turning square would make the page scroll for a moment. */}
      <div className="absolute inset-0 hidden overflow-clip sm:block">
        <span className="orbit"><i /></span>
        <span className="orbit orbit-inner"><i /></span>
      </div>
      <div className="lifted relative mx-auto flex w-full max-w-90 flex-col gap-4 rounded-xl bg-card p-5 sm:absolute sm:top-1/2 sm:left-1/2 sm:-translate-1/2">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-secondary text-sm font-medium text-secondary-foreground">AK</span>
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
              <span className="h-1.5 overflow-hidden rounded-full bg-muted shadow-well">
                <span className="fill block h-full rounded-full bg-primary" style={{ width: `${s.score}%`, ...at(300 + i * 180) }} />
              </span>
              <span className="text-right font-semibold tabular-nums">{s.score}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <Badge className="bg-violet text-violet-foreground"><Sparkles aria-hidden /> AI suggests advance</Badge>
          <span className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">You decide</span>
        </div>
      </div>
      <Chip icon={Quote} className="absolute top-16 left-0 hidden sm:flex"><span>“3k requests a second” · resume, line 4</span></Chip>
      <Chip icon={ShieldCheck} className="absolute top-4 right-0 hidden sm:flex">Names hidden from the model</Chip>
      <Chip icon={FileCode2} className="absolute bottom-16 left-0 hidden sm:flex">README · trade-offs</Chip>
      <div className="rise lifted mx-auto mt-4 flex w-full max-w-90 items-center gap-2.5 rounded-lg bg-card px-3.5 py-3 text-sm sm:absolute sm:right-0 sm:bottom-9 sm:mt-0 sm:w-auto" style={at(1300)}>
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-success text-success-foreground"><Check className="size-4" /></span>
        <span>
          <span className="block font-semibold">28 outcomes sent</span>
          <span className="text-muted-foreground">With reasons, to every applicant</span>
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className={`${CONTAINER} grid flex-1 items-center gap-10 py-10 lg:grid-cols-2 lg:gap-12 lg:py-6`}>
      <StructuredData data={siteSchema()} />
      <div className="arrive-each flex flex-col gap-6 lg:gap-7">
        <h1 className="type-tagline">
          Hiring that
          <br />
          shows its work.
          <span className="caret" aria-hidden />
        </h1>
        <p className="type-lead max-w-[31rem] text-muted-foreground">
          AI handles the screening. Your team makes every decision. Every applicant receives an outcome with clear reasons.
        </p>
        <nav aria-label="Choose your side" className="mt-2 flex max-w-[32.5rem] flex-col gap-4">
          {AUDIENCES.map((a) => (
            <Link key={a.href} href={a.href} className="lift panel group flex items-center justify-between px-5 py-4.5 font-heading text-xl font-semibold hover:text-link">
              {a.label}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          ))}
        </nav>
      </div>
      <CandidateCard />
    </div>
  );
}
