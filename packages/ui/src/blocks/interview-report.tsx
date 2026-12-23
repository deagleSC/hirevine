import { Bot, Keyboard, Mic, Quote, RotateCcw, Sparkles, TriangleAlert, UserRound } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { cn } from "@hirevine/ui/lib/utils";

import { Recommendation } from "./recommendation";

export interface InterviewEvidence {
  /** The answer's number in the transcript ([A3] is 3). */
  answer: number;
  quote: string;
}

export interface InterviewTheme {
  id: string;
  name: string;
  description?: string;
  weight: number;
  /** 0 not shown, 1 attempted, 2 partly met, 3 met, 4 exceeded. */
  level: number;
  label: string;
  rationale: string;
  evidence: InterviewEvidence[];
}

export interface InterviewTurn {
  ordinal: number;
  speaker: "interviewer" | "candidate";
  kind: string;
  text: string;
  mode?: "voice" | "typed" | null;
  /** Candidate turns: the answer's number in the scoring. */
  answer?: number | null;
  /** The interviewer used a planned question because the generated one failed its checks. */
  fallback?: boolean;
  /** The question drew on excerpts from the resume. */
  grounded?: boolean;
}

export interface InterviewReportProps {
  /** 0 to 100, or null before scoring. */
  score: number | null;
  status: "invited" | "in_progress" | "submitted" | "scored" | "needs_review" | "missed" | "closed";
  reason?: string | null;
  threshold?: number | null;
  recommendation?: "advance" | "stop" | null;
  /** What the hiring team decided at this stage, once they have. */
  decided?: "advanced" | "stopped" | null;
  override?: { aiScore: number | null; note: string } | null;
  mode?: "voice" | "typed" | null;
  durationMinutes: number;
  minutesUsed?: number | null;
  endedReason?: string | null;
  rejoins?: number;
  disconnects?: number;
  modeSwitches?: number;
  themes?: InterviewTheme[];
  transcript?: InterviewTurn[];
  injectionFlags?: { answer: number; kind: string; excerpt: string }[];
  /** Warnings the interviewer gave, in order. They don't change the score. */
  warnings?: { category: string; number: number; detail: string; at: string }[];
  flags?: string[];
  /** Actions such as "Change score". */
  footer?: ReactNode;
}

const FLAGS: Record<string, string> = {
  possible_injection: "Text aimed at the scorer",
  short_interview: "Short interview",
  no_evidence: "A level without a quote was dropped",
  conduct_warnings: "Warned about language",
  off_topic_warnings: "Warned about going off topic",
  integrity_warnings: "Left the interview screen",
};

const NEEDS_REVIEW: Record<string, string> = {
  no_answers: "The candidate didn't answer any questions: read the transcript and decide.",
  model_failed: "The AI scoring didn't finish: read the transcript and score it yourself.",
};

const ENDED: Record<string, string> = {
  completed: "The interviewer finished its questions",
  ended_early: "The candidate ended early",
  time_up: "Time ran out",
  conduct: "Ended after 3 warnings about language",
  off_topic: "Ended after 3 warnings about going off topic",
  integrity: "Ended after 3 warnings for leaving the interview screen",
  inactivity: "Closed after a minute without an answer",
};

const LEVEL_TONE = ["bg-muted", "bg-danger-foreground", "bg-warning-foreground", "bg-success-foreground", "bg-teal-foreground"] as const;

function Level({ level, label }: { level: number; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cn("h-2 w-4 rounded-full", n <= level ? LEVEL_TONE[level] : "bg-muted")} />
        ))}
      </span>
      <span className="w-20 text-right text-sm tabular-nums">
        {label}
        <span className="sr-only">, level {level} of 4</span>
      </span>
    </span>
  );
}

/** A candidate's AI interview, for the hiring team: the score against the threshold and how the session went,
 *  then each theme's level with the quotes from the candidate's answers that show it. A quote's answer number
 *  opens the transcript at that answer. */
export function InterviewReport(props: InterviewReportProps) {
  const { score, status, threshold, recommendation, override, flags = [], themes = [], transcript = [] } = props;
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<number | null>(null);
  const answerId = (n: number) => `${uid}-answer-${n}`;
  const show = (n: number) => {
    setOpen(true);
    setHighlight(n);
    // After the transcript opens.
    requestAnimationFrame(() => document.getElementById(answerId(n))?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };
  const description =
    status === "scored"
      ? (threshold != null ? `Threshold ${threshold}.` : "")
      : status === "needs_review"
        ? (NEEDS_REVIEW[props.reason ?? ""] ?? "Couldn't be scored automatically: read the transcript and decide.")
        : status === "submitted"
          ? props.reason === "waiting_budget"
            ? "Finished. Scoring waits for tomorrow's AI budget."
            : "Finished. Scoring…"
          : status === "in_progress"
            ? "The candidate is in the interview now."
            : status === "missed"
              ? "The window closed before the candidate started."
              : status === "closed"
                ? "Closed: the candidate withdrew."
                : "Waiting for the candidate.";
  const answers = transcript.filter((t) => t.answer != null).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          AI interview
          {score !== null ? (
            <>
              <span className="font-heading text-2xl tabular-nums">{Math.round(score)}</span>
              <span className="text-sm font-normal text-muted-foreground">/ 100</span>
            </>
          ) : null}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          {override ? (
            <Badge variant="outline">Changed by you</Badge>
          ) : score !== null ? (
            <Badge variant="violet">
              <Sparkles aria-hidden /> AI scored
            </Badge>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {recommendation && score !== null ? (
          <Recommendation recommendation={recommendation} score={score} threshold={threshold} overridden={!!override} decided={props.decided} />
        ) : null}
        {override ? (
          <p className="text-sm text-muted-foreground">
            AI score {override.aiScore === null ? "none" : Math.round(override.aiScore)}. Your note: {override.note}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {props.mode ? (
            <Badge variant="outline">
              {props.mode === "voice" ? <Mic aria-hidden /> : <Keyboard aria-hidden />}
              {props.mode === "voice" ? "Voice" : "Typed"}
              {props.modeSwitches ? " (switched)" : ""}
            </Badge>
          ) : null}
          {props.minutesUsed != null ? (
            <Badge variant="outline">
              {props.minutesUsed < 1 ? "Under 1" : Math.round(props.minutesUsed)} of {props.durationMinutes} min
            </Badge>
          ) : (
            <Badge variant="outline">{props.durationMinutes} min</Badge>
          )}
          {props.endedReason ? <Badge variant="outline">{ENDED[props.endedReason] ?? props.endedReason.replace(/_/g, " ")}</Badge> : null}
          {props.rejoins ? (
            <Badge variant="outline">
              <RotateCcw aria-hidden /> Rejoined {props.rejoins} {props.rejoins === 1 ? "time" : "times"}
            </Badge>
          ) : null}
          {flags.map((f) => (
            <Badge key={f} variant="warning">
              <TriangleAlert aria-hidden /> {FLAGS[f] ?? f.replace(/_/g, " ")}
            </Badge>
          ))}
        </div>

        {props.injectionFlags?.length ? (
          <div className="rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground">
            <p className="font-medium">Text aimed at the scorer was found and not followed:</p>
            <ul className="mt-1 list-disc pl-4">
              {props.injectionFlags.map((f, i) => (
                <li key={i}>
                  A{f.answer} <q>{f.excerpt}</q>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs">These lines were hidden from the AI and can't count as evidence. Check them in the transcript.</p>
          </div>
        ) : null}

        {props.warnings?.length ? (
          <div className="rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground">
            <p className="font-medium">
              The interviewer gave {props.warnings.length} {props.warnings.length === 1 ? "warning" : "warnings"}:
            </p>
            <ul className="mt-1 list-disc pl-4" aria-label="Warnings">
              {props.warnings.map((w, i) => (
                <li key={i}>
                  {w.detail}, <time dateTime={w.at}>{new Date(w.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</time>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs">Warnings don't change the score. Switching windows can be innocent, so read the transcript before you decide.</p>
          </div>
        ) : null}

        {themes.length ? (
          <ol className="flex flex-col divide-y" aria-label="Themes">
            {themes.map((t) => (
              <li key={t.id}>
                <Collapsible className="py-3">
                  <CollapsibleTrigger className="flex w-full items-center gap-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <span className="flex-1">
                      <span className="font-medium">{t.name}</span>
                      <span className="text-muted-foreground"> · weight {t.weight}</span>
                    </span>
                    <Level level={t.level} label={t.label} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 flex flex-col gap-2 text-sm">
                    {t.description ? <p className="text-muted-foreground">{t.description}</p> : null}
                    {t.evidence.length ? (
                      <ul className="flex flex-col gap-2" aria-label={`Evidence for ${t.name}`}>
                        {t.evidence.map((ev, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => show(ev.answer)}
                              className="shrink-0 rounded-sm font-mono text-xs text-link hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                            >
                              A{ev.answer}
                              <span className="sr-only"> (show in the transcript)</span>
                            </button>
                            <blockquote className="flex flex-1 gap-1.5 rounded-md bg-muted px-2 py-1 text-xs">
                              <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                              <span>{ev.quote}</span>
                            </blockquote>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted-foreground">Nothing the candidate said shows this.</p>
                    )}
                    {t.rationale ? <p>{t.rationale}</p> : null}
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ol>
        ) : null}

        {transcript.length ? (
          <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger className="text-sm text-link hover:opacity-80">
              {open ? "Hide the transcript" : `Read the transcript (${answers} ${answers === 1 ? "answer" : "answers"})`}
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ol className="mt-3 flex flex-col gap-3 text-sm" aria-label="Transcript">
                {transcript.map((t) => (
                  <li
                    key={t.ordinal}
                    id={t.answer ? answerId(t.answer) : undefined}
                    className={cn("flex gap-2 rounded-md p-1.5", t.answer && t.answer === highlight && "bg-muted ring-1 ring-ring")}
                  >
                    {t.speaker === "interviewer" ? (
                      <Bot className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Interviewer" />
                    ) : (
                      <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Candidate" />
                    )}
                    <span className="flex flex-col gap-0.5">
                      {t.answer ? <span className="font-mono text-xs text-muted-foreground">A{t.answer}</span> : null}
                      <span className={cn("whitespace-pre-wrap", t.speaker === "interviewer" && "text-muted-foreground")}>{t.text}</span>
                      {t.fallback ? <span className="text-xs text-muted-foreground">Planned question (the generated one failed its checks)</span> : null}
                    </span>
                  </li>
                ))}
              </ol>
            </CollapsibleContent>
          </Collapsible>
        ) : null}
      </CardContent>
      {props.footer ? <CardFooter className="flex flex-wrap gap-2">{props.footer}</CardFooter> : null}
    </Card>
  );
}
