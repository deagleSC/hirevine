import { CircleAlert, CloudCheck, CloudOff, Clock, Flag, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@hirevine/ui/lib/utils";

/** "29:05", or "1:02:30" past an hour. Never negative. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

function inWords(seconds: number): string {
  const m = Math.ceil(seconds / 60);
  return m <= 1 ? "Less than one minute remaining" : `${m} minutes remaining`;
}

export interface AssessmentTimerProps {
  /** Seconds until the server's deadline. The server's clock decides; this only shows it. */
  secondsLeft: number;
  /** On a call: a dot and the words, without a box until time is short. */
  plain?: boolean;
  className?: string;
}

/** The time left in a timed task. Calm with time to spare, amber from five minutes and red in
 *  the last minute, always with the clock icon and the words, so colour is never the only signal. Screen
 *  readers hear it at five minutes and at one minute, not every second. */
export function AssessmentTimer({ secondsLeft, plain = false, className }: AssessmentTimerProps) {
  const tone = secondsLeft <= 60 ? "danger" : secondsLeft <= 300 ? "warning" : "info";
  const [announce, setAnnounce] = useState("");
  const said = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const [mark, words] of [[300, "5 minutes remaining"], [60, "1 minute remaining"]] as const) {
      if (secondsLeft <= mark && secondsLeft > mark - 30 && !said.current.has(words)) {
        said.current.add(words);
        setAnnounce(words);
      }
    }
  }, [secondsLeft]);
  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-transparent px-2.5 py-1 text-sm font-medium whitespace-nowrap tabular-nums",
        tone === "info" && (plain ? "text-muted-foreground" : "border-border"),
        tone === "warning" && "bg-warning text-warning-foreground",
        tone === "danger" && "bg-danger text-danger-foreground",
        className,
      )}
      role="timer"
      aria-label={`Time remaining: ${inWords(secondsLeft)}`}
    >
      {plain && tone === "info" ? <span aria-hidden className="size-2 rounded-full bg-success-foreground" /> : <Clock className="size-4" aria-hidden />}
      <span aria-hidden>{formatClock(secondsLeft)} left</span>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}

export type SaveState = "saved" | "saving" | "offline" | "error";

const SAVE: Record<SaveState, { icon: typeof CloudCheck; words: string; className?: string }> = {
  saved: { icon: CloudCheck, words: "Saved" },
  saving: { icon: LoaderCircle, words: "Saving…", className: "[&>svg]:animate-spin" },
  offline: { icon: CloudOff, words: "Offline: answers are kept on this device and saved when you reconnect", className: "rounded-md bg-warning px-2 py-0.5 text-warning-foreground" },
  error: { icon: CircleAlert, words: "Unable to save. Retrying…", className: "rounded-md bg-warning px-2 py-0.5 text-warning-foreground" },
};

/** Where the candidate's answers are: saved on the server, on the way, or held on the device while offline. */
export function SaveStatus({ state, className }: { state: SaveState; className?: string }) {
  const s = SAVE[state];
  return (
    <p role="status" className={cn("inline-flex items-center gap-1.5 text-sm text-muted-foreground [&>svg]:size-4", s.className, className)}>
      <s.icon aria-hidden />
      {s.words}
    </p>
  );
}

export interface GridQuestion {
  id: string;
  number: number;
  answered: boolean;
  /** Marked by the candidate to come back to. */
  flagged?: boolean;
}

export interface QuestionGridProps {
  questions: GridQuestion[];
  current: string;
  onSelect: (id: string) => void;
  className?: string;
}

/** "6 answered · 14 left · 1 flagged". */
export function gridSummary(questions: GridQuestion[]): string {
  const done = questions.filter((q) => q.answered).length;
  const flagged = questions.filter((q) => q.flagged).length;
  return [`${done} answered`, `${questions.length - done} left`, flagged ? `${flagged} flagged` : null].filter(Boolean).join(" · ");
}

/** Every question as a numbered button: tinted when answered, ringed when open, with a flag to come back to. Beside the
 *  question on desktop, in a drawer on phones. */
export function QuestionGrid({ questions, current, onSelect, className }: QuestionGridProps) {
  return (
    <nav aria-label="Questions" className={className}>
      <ol className="grid grid-cols-5 gap-2.5">
        {questions.map((q) => (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => onSelect(q.id)}
              aria-current={q.id === current ? "step" : undefined}
              aria-label={`Question ${q.number}, ${q.answered ? "answered" : "not answered"}${q.flagged ? ", flagged" : ""}`}
              className={cn(
                "relative flex h-10 w-full items-center justify-center rounded-md border text-sm font-medium tabular-nums transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                q.answered ? "border-transparent bg-primary/20" : "hover:bg-accent",
                q.id === current && "border-primary font-semibold ring-1 ring-primary",
              )}
            >
              {q.number}
              {q.flagged ? <Flag className="absolute -top-1 -right-1 size-3.5 fill-current text-warning-foreground" aria-hidden /> : null}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
