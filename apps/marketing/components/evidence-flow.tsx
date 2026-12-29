"use client";

import { cn } from "@hirevine/ui/lib/utils";
import { AudioLines, Briefcase, Check, ClipboardCheck, CodeXml, FileSearch, FileText, FolderCode, ListChecks, MailCheck, Mic, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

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

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** What each AI stage is given to read, told by scrolling. Where the diagram fits the screen, the section holds still
 *  while the page moves on through one stage after another, and the wires draw as far as the page has moved (the
 *  `.evidence` rules in app/globals.css). On a phone the sources stay in view while the stages pass under them. For
 *  someone who asked for less motion nothing follows the scroll. Choosing a stage goes to it. */
export function EvidenceFlow({ children }: { children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const stages = useRef<HTMLUListElement>(null);
  const goTo = useRef<((i: number) => boolean) | null>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const outer = track.current, inner = stage.current;
    if (!outer || !inner || document.documentElement.dataset.motion === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let seen = 0;
    /** How far through the stages the page is, from 0 to their number, or null when the section isn't held. */
    const held = () => {
      const each = (outer.offsetHeight - inner.offsetHeight) / STAGES.length;
      if (each < 1) return null;
      return { each, at: (parseFloat(getComputedStyle(inner).top) - outer.getBoundingClientRect().top) / each };
    };
    const follow = () => {
      frame = 0;
      const h = held();
      let now: number;
      if (h) {
        now = clamp(Math.floor(h.at), 0, STAGES.length - 1);
        // The first stage starts to draw while the section is still arriving.
        const drawn = clamp((h.at - now + (now === 0 ? 0.5 : 0)) / 0.55, 0, 1);
        outer.style.setProperty("--draw", drawn.toFixed(3));
      } else {
        outer.style.removeProperty("--draw");
        const line = window.innerHeight * 0.65;
        const rows = [...(stages.current?.children ?? [])];
        now = Math.max(0, rows.filter((row) => row.getBoundingClientRect().top < line).length - 1);
      }
      // Only when the scroll reaches another stage, so one that was chosen stays until then.
      if (now !== seen) setStep(now);
      seen = now;
    };
    const queue = () => { frame ||= requestAnimationFrame(follow); };
    goTo.current = (i) => {
      const h = held();
      if (h) window.scrollBy({ top: (i + 0.7 - h.at) * h.each, behavior: "smooth" });
      return !!h;
    };
    const size = new ResizeObserver(() => {
      outer.style.setProperty("--height", `${inner.offsetHeight}px`);
      queue();
    });
    size.observe(inner);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    return () => {
      size.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      cancelAnimationFrame(frame);
      goTo.current = null;
    };
  }, []);

  const reads = STAGES[step]!.reads;
  return (
    <div ref={track} className="evidence">
      <div ref={stage} className="evidence-held">
        {children}
        <div className="mt-8 flex flex-col lg:mt-12 sm:grid sm:grid-cols-[minmax(0,5fr)_minmax(0,2fr)_minmax(0,6fr)] lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,6fr)]">
          <div className="min-w-0 max-sm:sticky max-sm:top-16 max-sm:z-10 max-sm:-mx-1 max-sm:bg-background max-sm:px-1 max-sm:py-3">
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

          <div aria-hidden className="relative hidden sm:block">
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
            </svg>
            <svg className="wires wires-on absolute bottom-0 h-102 w-full" viewBox="0 0 100 408" preserveAspectRatio="none">
              {reads.map((from) => <path key={`${step}-${from}`} className="wire-on" d={wire(from, step)} />)}
            </svg>
          </div>
          <div aria-hidden className="wire-down mx-auto mt-3 mb-2 h-14 w-[3px] overflow-hidden rounded-full bg-border sm:hidden"><i /></div>

          <div className="min-w-0">
            <h3 className="pb-2 font-heading text-sm font-semibold text-muted-foreground sm:pb-3.5">What each AI stage does with it</h3>
            <ul ref={stages} className="flex flex-col gap-3">
              {STAGES.map(({ icon: Icon, name, detail, reads: from }, i) => {
                const on = i === step;
                return (
                  <li key={name}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => { if (!goTo.current?.(i)) setStep(i); }}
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
      </div>
    </div>
  );
}
