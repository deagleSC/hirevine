import { AudioLines, FileCode2, FileText, ListChecks, Mail, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

const STAGES: { icon: LucideIcon; name: string; detail: string }[] = [
  { icon: FileText, name: "Resume analysis", detail: "Python, PostgreSQL, AWS" },
  { icon: FileCode2, name: "Take-home", detail: "Build a payments API" },
  { icon: ListChecks, name: "Online assessment", detail: "45 minutes" },
  { icon: AudioLines, name: "AI interview", detail: "Schema design, mentoring" },
  { icon: Mail, name: "Outcome", detail: "Everyone hears back" },
];

const at = (ms: number) => ({ "--at": `${ms}ms` }) as CSSProperties;

/** A phrase the pipeline is built from: its highlight is drawn, and the words are always there. */
function From({ ms, children }: { ms: number; children: string }) {
  return (
    <span className="relative isolate font-medium whitespace-nowrap text-foreground">
      <span className="fill absolute inset-x-[-0.12em] inset-y-0 -z-10 rounded-sm bg-primary/25" style={at(ms)} />
      {children}
    </span>
  );
}

/** A job description becoming a five-stage pipeline. It plays once, then rests. */
export function PipelineScene() {
  return (
    <div
      role="img"
      aria-label="An example: a job description for a Senior Backend Engineer becomes a pipeline of five stages: resume analysis, take-home, online assessment, AI interview and outcome."
      className="relative mx-auto w-full max-w-120 lg:mr-0"
    >
      <div className="rounded-xl border bg-background p-5 pb-16 lg:mr-14">
        <p className="font-heading font-semibold">Senior Backend Engineer, Payments</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Design APIs in <From ms={250}>Python</From>, own our <From ms={400}>PostgreSQL</From> schema, run services on{" "}
          <From ms={550}>AWS</From> and <From ms={700}>mentor two engineers</From>.
        </p>
      </div>
      <div className="lifted relative mx-3 -mt-11 flex flex-col rounded-xl bg-card px-5 py-3 lg:mr-0 lg:ml-14">
        <span className="absolute top-8 bottom-8 left-[2.1875rem] w-px bg-border" />
        <span className="flow absolute top-8 bottom-8 left-[2.1875rem] w-px bg-primary" style={at(700)} />
        {STAGES.map(({ icon: Icon, name, detail }, i) => (
          <div key={name} className="rise relative flex items-center gap-3.5 py-2" style={at(600 + i * 130)}>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
              <Icon className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-heading text-sm font-semibold">{name}</span>
              <span className="text-sm text-muted-foreground">{detail}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
