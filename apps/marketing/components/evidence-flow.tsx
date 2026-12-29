"use client";

import { cn } from "@hirevine/ui/lib/utils";
import { AudioLines, Briefcase, Check, ClipboardCheck, CodeXml, FileSearch, FileText, FolderCode, ListChecks, MailCheck, Mic, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const SOURCES: { icon: LucideIcon; name: string; detail: string }[] = [
  { icon: Briefcase, name: "Your job description", detail: "Role, level and must-haves" },
  { icon: ListChecks, name: "Your rubric", detail: "The criteria and pass marks you set" },
  { icon: FileText, name: "Their resume", detail: "With personal details removed" },
  { icon: CodeXml, name: "Their submitted work", detail: "Take-home and test answers" },
  { icon: Mic, name: "Their interview", detail: "Transcript of what they said" },
];

/** `reads` lists the sources a stage is given, by their place above. */
const STAGES: { icon: LucideIcon; name: string; detail: string; reads: number[] }[] = [
  { icon: FileSearch, name: "Resume review", detail: "Quotes resume, line 5", reads: [0, 1, 2] },
  { icon: FolderCode, name: "Take-home review", detail: "Quotes README, section 2", reads: [1, 3] },
  { icon: ClipboardCheck, name: "Online assessment", detail: "Scored against your answer key", reads: [0, 3] },
  { icon: AudioLines, name: "AI interview", detail: "Asks about their own project", reads: [1, 2, 3, 4] },
  { icon: MailCheck, name: "Outcome feedback", detail: "Cites the result of each stage", reads: [1, 2, 3, 4] },
];

const y = (i: number) => 36 + 84 * i;
const wire = (from: number, to: number) => `M0,${y(from)} C50,${y(from)} 50,${y(to)} 100,${y(to)}`;
const box = "flex items-center rounded-lg border bg-card px-3 text-left transition-[border-color,box-shadow] duration-(--motion-slow) sm:px-4";
const tile = "grid shrink-0 place-items-center rounded-md bg-muted text-muted-foreground transition-colors";

/** What each AI stage is given to read. The stages take turns until someone picks one, only while the diagram is in
 *  view, and never for someone who asked for less motion. Choosing a stage says the same thing in words. */
export function EvidenceFlow() {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(false);

  useEffect(() => {
    if (picked || !root.current || document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const io = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry?.isIntersecting) timer = setInterval(() => setStep((s) => (s + 1) % STAGES.length), 3200);
    }, { threshold: 0.4 });
    io.observe(root.current);
    return () => {
      io.disconnect();
      clearInterval(timer);
    };
  }, [picked]);

  const reads = STAGES[step]!.reads;
  return (
    <div ref={root} className="mt-8 flex flex-col lg:mt-12 sm:grid sm:grid-cols-[minmax(0,5fr)_minmax(0,2fr)_minmax(0,6fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,6fr)]">
      <div className="min-w-0">
        <h3 className="pb-2 font-heading text-sm font-semibold text-muted-foreground sm:pb-3.5">What you and the candidate provide</h3>
        <ul className="flex flex-wrap gap-2 sm:flex-col sm:gap-3">
          {SOURCES.map(({ icon: Icon, name, detail }, i) => {
            const on = reads.includes(i);
            return (
              <li key={name} className={cn(box, "h-10 gap-2 max-sm:rounded-full sm:h-18 sm:gap-3", on && "border-ai-2/70")}>
                <span className={cn(tile, "max-sm:bg-transparent max-sm:text-link sm:size-9", on && "sm:bg-ai sm:text-ai-foreground")}><Icon className="size-4" aria-hidden /></span>
                <span className="min-w-0">
                  <span className="block font-heading text-sm font-semibold sm:text-base">{name}</span>
                  <span className="hidden text-sm leading-snug text-muted-foreground sm:block">{detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div aria-hidden className="hidden sm:block">
        <p className="pb-3.5 text-sm">&nbsp;</p>
        <svg className="wires h-102 w-full overflow-visible" viewBox="0 0 100 408" preserveAspectRatio="none">
          <defs>
            <linearGradient id="wire" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0">
              <stop offset="0" stopColor="var(--ai-1)" />
              <stop offset=".55" stopColor="var(--ai-2)" />
              <stop offset="1" stopColor="var(--ai-3)" />
            </linearGradient>
          </defs>
          {STAGES.map((s, to) => s.reads.map((from) => <path key={`${from}-${to}`} className="wire" d={wire(from, to)} />))}
          {reads.map((from) => (
            <g key={`${step}-${from}`}>
              <path className="wire-on" d={wire(from, step)} />
              <path className="wire-run" d={wire(from, step)} />
            </g>
          ))}
        </svg>
      </div>
      <div aria-hidden className="wire-down mx-auto mt-3 mb-2 h-14 w-[3px] overflow-hidden rounded-full bg-border sm:hidden"><i /></div>

      <div className="min-w-0">
        <h3 className="pb-2 font-heading text-sm font-semibold text-muted-foreground sm:pb-3.5">What each AI stage does with it</h3>
        <ul className="flex flex-col gap-3">
          {STAGES.map(({ icon: Icon, name, detail, reads: from }, i) => {
            const on = i === step;
            return (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setPicked(true);
                    setStep(i);
                  }}
                  className={cn(box, "h-18 w-full cursor-pointer gap-3 outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50", on && "stage-on")}
                >
                  <span className={cn(tile, "size-9", on && "bg-ai text-ai-foreground")}><Icon className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-heading font-semibold">{name}</span>
                    <span className="block text-sm leading-snug text-muted-foreground">{detail}</span>
                    <span className="sr-only">. Reads: {from.map((s) => SOURCES[s]!.name.toLowerCase()).join(", ")}.</span>
                  </span>
                  {on ? (
                    <span className="cited flex shrink-0 items-center gap-1 rounded-full bg-ai-deep px-2 py-0.5 text-xs font-semibold text-ai-foreground">
                      <Check className="size-3" aria-hidden /> Cited
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
