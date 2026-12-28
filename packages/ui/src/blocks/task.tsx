import { Clock, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { dateTime, duration, timeLeft } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";

/** How long is left and how long the work takes, then the exact time: "3 days left, about 4 hours of work" and
 *  "Due 26 Dec, 7:21 pm IST". It turns amber inside the last day. */
export function TaskTime({ deadline, minutes, verb = "Due", work = "about", now, className }: {
  deadline?: string | null;
  minutes?: number | null;
  /** What the exact time is for: "Due", or "Start by". */
  verb?: string;
  /** "about" for an estimate; "timed," for a clock. */
  work?: "about" | "timed";
  now?: string | number | Date;
  className?: string;
}) {
  if (!deadline && !minutes) return null;
  const soon = deadline ? new Date(deadline).getTime() - new Date(now ?? Date.now()).getTime() < 24 * 3_600_000 : false;
  const takes = minutes ? (work === "timed" ? `${duration(minutes)}, timed` : `about ${duration(minutes)} of work`) : null;
  return (
    <span className={cn("flex items-start gap-2 text-sm", className)}>
      <Clock className={cn("mt-0.5 size-4 shrink-0", soon ? "text-warning-foreground" : "text-muted-foreground")} aria-hidden />
      <span className="flex flex-wrap gap-x-2">
        <span className="font-medium text-foreground">
          {[deadline ? timeLeft(deadline, now) : null, takes].filter(Boolean).join(" · ")}
        </span>
        {deadline ? <span className="text-muted-foreground">{verb} {dateTime(deadline)}</span> : null}
      </span>
    </span>
  );
}

export interface TaskStep {
  icon: LucideIcon;
  title: string;
  detail: ReactNode;
}

/** What happens in a task, in order, before it starts. Three steps: more than that is a page of rules. */
export function TaskSteps({ steps, label }: { steps: TaskStep[]; label: string }) {
  return (
    <ol aria-label={label} className="grid gap-4 md:grid-cols-3 md:gap-6">
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-3 md:flex-col">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-card text-muted-foreground shadow-raised-sm">
            <s.icon className="size-4" />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="font-medium">
              <span className="sr-only">Step {i + 1}: </span>
              {s.title}
            </p>
            <p className="text-sm text-muted-foreground">{s.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** How far along an application is: a bar per step, filled up to the current one. */
export function StepBar({ done, total, className }: { done: number; total: number; className?: string }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <span aria-hidden className="flex flex-1 gap-1">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < done ? "bg-foreground/70" : i === done ? "bg-primary" : "bg-muted shadow-well")} />
        ))}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">Step {Math.min(done + 1, total)} of {total}</span>
    </span>
  );
}
