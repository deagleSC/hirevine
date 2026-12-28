import { Check, CircleCheck, CircleX, Clock, Quote, RotateCcw, Sparkles, TimerOff, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { Progress } from "@hirevine/ui/components/progress";
import { cn } from "@hirevine/ui/lib/utils";

import { Recommendation } from "./recommendation";

export interface ReportPoint {
  point: string;
  /** 0 not made, 1 partly, 2 clearly. */
  met: number;
  quote: string;
}

export interface ReportQuestion {
  number: number;
  kind: "mcq" | "open";
  prompt: string;
  skill: string;
  difficulty: "easy" | "medium" | "hard";
  answered: boolean;
  /** 0 to 1. */
  value: number;
  options?: string[];
  answerIndex?: number | null;
  choice?: number | null;
  text?: string;
  points?: ReportPoint[];
  feedback?: string;
  flagged?: boolean;
}

export interface AssessmentReportProps {
  /** 0 to 100, or null before grading. */
  score: number | null;
  status: "invited" | "in_progress" | "submitted" | "graded" | "needs_review" | "missed" | "closed";
  threshold?: number | null;
  recommendation?: "advance" | "stop" | null;
  /** What the hiring team decided at this stage, once they have. */
  decided?: "advanced" | "stopped" | null;
  timeLimitMinutes: number;
  timeUsedSeconds?: number | null;
  submittedBy?: "candidate" | "timeout" | null;
  resumes?: number;
  answered: number;
  total: number;
  mcq?: { correct: number; total: number } | null;
  open?: { points: number; max: number } | null;
  skills?: { skill: string; score: number; questions: number }[];
  questions?: ReportQuestion[];
  flags?: string[];
  /** The manager changed the AI's score: shows both. */
  override?: { aiScore: number | null; note: string } | null;
  footer?: ReactNode;
}

const FLAGS: Record<string, string> = {
  possible_injection: "Embedded instructions detected in an answer",
  flagged_quote: "Quote from a flagged line excluded",
  no_evidence: "Some points without supporting quotes",
  not_graded: "An answer was not graded",
};

const STATUS: Record<AssessmentReportProps["status"], string> = {
  invited: "Not started yet.",
  in_progress: "In progress.",
  submitted: "Submitted. Grading in progress…",
  graded: "",
  needs_review: "Automatic grading was unsuccessful. Enter a score manually.",
  missed: "The start window closed before the candidate began.",
  closed: "Closed: the candidate withdrew.",
};

const minutes = (s: number) => (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);

function Mcq({ q }: { q: ReportQuestion }) {
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Options">
      {(q.options ?? []).map((o, i) => {
        const right = i === q.answerIndex;
        const picked = i === q.choice;
        return (
          <li
            key={o}
            className={cn(
              "flex items-start gap-2 rounded-md px-2 py-1 text-sm",
              right && "bg-success text-success-foreground",
              picked && !right && "bg-danger text-danger-foreground",
            )}
          >
            {right ? <Check className="mt-0.5 size-4 shrink-0" aria-hidden /> : picked ? <X className="mt-0.5 size-4 shrink-0" aria-hidden /> : <span className="size-4 shrink-0" />}
            <span>
              {o}
              {right ? <span className="sr-only"> (correct answer)</span> : null}
              {picked ? <span className="font-medium"> · Candidate's answer</span> : null}
            </span>
          </li>
        );
      })}
      {q.choice == null ? <li className="text-sm text-muted-foreground">Not answered.</li> : null}
    </ul>
  );
}

function Open({ q }: { q: ReportQuestion }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-md bg-muted px-3 py-2 font-mono text-sm whitespace-pre-wrap">{q.answered ? q.text : "Not answered."}</div>
      <ul className="flex flex-col gap-2" aria-label="Rubric points">
        {(q.points ?? []).map((p) => (
          <li key={p.point} className="flex flex-col gap-1 text-sm">
            <span className="flex items-center gap-2">
              {p.met === 2 ? (
                <CircleCheck className="size-4 text-success-foreground" aria-hidden />
              ) : p.met === 1 ? (
                <CircleCheck className="size-4 text-warning-foreground" aria-hidden />
              ) : (
                <CircleX className="size-4 text-muted-foreground" aria-hidden />
              )}
              <span>{p.point}</span>
              <span className="ml-auto text-muted-foreground tabular-nums">
                {p.met} / 2<span className="sr-only">{p.met === 2 ? ", made" : p.met === 1 ? ", partially met" : ", not met"}</span>
              </span>
            </span>
            {p.quote ? (
              <blockquote className="ml-6 flex gap-1.5 text-muted-foreground">
                <Quote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>{p.quote}</span>
              </blockquote>
            ) : null}
          </li>
        ))}
      </ul>
      {q.feedback ? <p className="text-sm text-muted-foreground">{q.feedback}</p> : null}
    </div>
  );
}

/** The online assessment of one candidate, for the hiring team: the score against the threshold, how the time
 *  went (handed in or timed out, reconnects), scores by skill, then every question with the candidate's answer.
 *  Multiple choice shows the right option and theirs; open answers show each rubric point with the words that
 *  made it, verified against the answer. */
export function AssessmentReport(props: AssessmentReportProps) {
  const { score, status, threshold, recommendation, override, flags = [], skills = [], questions = [] } = props;
  const description =
    status === "graded"
      ? (threshold != null ? `Threshold ${threshold}.` : "")
      : STATUS[status];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          Online assessment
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
            <Badge variant="outline">Adjusted by your team</Badge>
          ) : score !== null ? (
            <Badge variant="violet">
              <Sparkles aria-hidden /> AI graded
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
            AI score {override.aiScore === null ? "none" : Math.round(override.aiScore)}. Note: {override.note}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {props.submittedBy === "timeout" ? (
            <Badge variant="warning">
              <TimerOff aria-hidden /> Time limit reached: saved answers submitted
            </Badge>
          ) : props.submittedBy === "candidate" ? (
            <Badge variant="outline">
              <Clock aria-hidden /> Submitted after {minutes(props.timeUsedSeconds ?? 0)} of {props.timeLimitMinutes} min
            </Badge>
          ) : null}
          {props.resumes ? (
            <Badge variant="outline">
              <RotateCcw aria-hidden /> Reconnected {props.resumes} {props.resumes === 1 ? "time" : "times"}
            </Badge>
          ) : null}
          {flags.map((f) => (
            <Badge key={f} variant="warning">
              <TriangleAlert aria-hidden /> {FLAGS[f] ?? f}
            </Badge>
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Answered</dt>
            <dd className="font-heading text-lg tabular-nums">
              {props.answered} of {props.total}
            </dd>
          </div>
          {props.mcq ? (
            <div>
              <dt className="text-muted-foreground">Correct multiple-choice answers</dt>
              <dd className="font-heading text-lg tabular-nums">
                {props.mcq.correct} of {props.mcq.total}
              </dd>
            </div>
          ) : null}
          {props.open && props.open.max ? (
            <div>
              <dt className="text-muted-foreground">Written answer points</dt>
              <dd className="font-heading text-lg tabular-nums">
                {props.open.points} of {props.open.max}
              </dd>
            </div>
          ) : null}
        </dl>
        {skills.length ? (
          <section aria-label="Scores by skill" className="flex flex-col gap-3">
            {skills.map((s) => (
              <div key={s.skill} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span>
                    {s.skill} <span className="text-muted-foreground">· {s.questions} {s.questions === 1 ? "question" : "questions"}</span>
                  </span>
                  <span className="tabular-nums">{Math.round(s.score)}</span>
                </div>
                <Progress value={s.score} aria-label={`${s.skill}: ${Math.round(s.score)} of 100`} className="h-1.5" />
              </div>
            ))}
          </section>
        ) : null}
        {questions.length ? (
          <ol className="flex flex-col divide-y" aria-label="Questions and answers">
            {questions.map((q) => (
              <li key={q.number}>
                <Collapsible className="py-3">
                  <CollapsibleTrigger className="flex w-full items-start gap-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <span className="w-6 shrink-0 text-muted-foreground tabular-nums">{q.number}.</span>
                    <span className="flex-1">
                      {q.prompt}
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        <Badge variant="outline">{q.skill || "General"}</Badge>
                        <Badge variant="outline">{q.difficulty}</Badge>
                        <Badge variant="outline">{q.kind === "mcq" ? "Multiple choice" : "Written answer"}</Badge>
                        {q.flagged ? (
                          <Badge variant="warning">
                            <TriangleAlert aria-hidden /> Flagged
                          </Badge>
                        ) : null}
                      </span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">
                      {q.kind === "mcq" ? (q.value === 1 ? "Correct" : q.answered ? "Incorrect" : "Unanswered") : `${Math.round(q.value * 100)}%`}
                    </span>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 pl-9">{q.kind === "mcq" ? <Mcq q={q} /> : <Open q={q} />}</CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ol>
        ) : null}
      </CardContent>
      {props.footer ? <CardFooter>{props.footer}</CardFooter> : null}
    </Card>
  );
}
