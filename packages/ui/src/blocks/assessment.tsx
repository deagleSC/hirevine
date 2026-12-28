import { CircleAlert, CloudCheck, CloudOff, Clock, LoaderCircle } from "lucide-react";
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
  className?: string;
}

/** The time left in an online assessment. Calm (`info`) with time to spare, amber from five minutes and red in
 *  the last minute, always with the clock icon and the words, so colour is never the only signal. Screen
 *  readers hear it at five minutes and at one minute, not every second. */
export function AssessmentTimer({ secondsLeft, className }: AssessmentTimerProps) {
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
        "inline-flex items-center gap-2 rounded-md px-2.5 py-1 font-heading text-base font-semibold tabular-nums",
        tone === "info" && "bg-info text-info-foreground",
        tone === "warning" && "bg-warning text-warning-foreground",
        tone === "danger" && "bg-danger text-danger-foreground",
        className,
      )}
      role="timer"
      aria-label={`Time remaining: ${inWords(secondsLeft)}`}
    >
      <Clock className="size-4" aria-hidden />
      <span aria-hidden>{formatClock(secondsLeft)}</span>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}

export type SaveState = "saved" | "saving" | "offline" | "error";

const SAVE: Record<SaveState, { icon: typeof CloudCheck; words: string; className?: string }> = {
  saved: { icon: CloudCheck, words: "All answers saved" },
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
}

export interface QuestionGridProps {
  questions: GridQuestion[];
  current: string;
  onSelect: (id: string) => void;
  className?: string;
}

/** Every question as a numbered button: filled when answered, ringed when open. Beside the question on
 *  desktop, above it on phones. */
export function QuestionGrid({ questions, current, onSelect, className }: QuestionGridProps) {
  const answered = questions.filter((q) => q.answered).length;
  return (
    <nav aria-label="Questions" className={cn("flex flex-col gap-3", className)}>
      <p className="text-sm text-muted-foreground">
        {answered} of {questions.length} answered
      </p>
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-2">
        {questions.map((q) => (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => onSelect(q.id)}
              aria-current={q.id === current ? "step" : undefined}
              aria-label={`Question ${q.number}, ${q.answered ? "answered" : "not answered"}`}
              className={cn(
                "flex size-10 items-center justify-center rounded-md border text-sm font-medium tabular-nums transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                q.answered ? "border-transparent bg-selected text-selected-foreground" : "bg-background hover:bg-accent",
                q.id === current && "ring-2 ring-primary ring-offset-2 ring-offset-background",
              )}
            >
              {q.number}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
