import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CircleCheck, Clock, ListChecks, Play, RefreshCw, Send } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";

import { AssessmentTimer, QuestionGrid, SaveStatus } from "@hirevine/ui/blocks/assessment";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldLabel } from "@hirevine/ui/components/field";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { answered, useAttempt, type Attempt, type LocalAnswer, type Question } from "../lib/assessment";
import { dateTime } from "../lib/format";
import { isProblem, unwrap } from "../lib/http";
import { CandidateShell } from "./shell";

const MAX_CHARS = 5000;

/** The pane every assessment screen uses: head, a body that scrolls on its own, and a pinned foot. */
function Pane({ applicationId, meta, aside, children, foot }: {
  applicationId: string;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  foot?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:px-8">
        <Link to="/applications/$applicationId" params={{ applicationId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
          <ArrowLeft className="size-4" aria-hidden /> Back to the application
        </Link>
        {meta}
      </div>
      <div className="flex min-h-0 flex-1">
        {aside ? <aside className="hidden w-64 shrink-0 overflow-y-auto border-r p-6 lg:block">{aside}</aside> : null}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">{children}</div>
      </div>
      {foot ? <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 md:px-8">{foot}</div> : null}
    </div>
  );
}

function Rules({ a }: { a: Attempt }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
      <li>
        {a.question_count} questions: {a.mcq_count} multiple choice and {a.open_count} to answer in your own words.
      </li>
      <li>
        You have {a.time_limit_minutes} minutes from the moment you press Start. The clock runs on our server and doesn't pause,
        even if you close this page.
      </li>
      <li>Every answer saves itself a moment after you change it. If you lose your connection, your answers stay on this device and save when you're back.</li>
      <li>If you're disconnected or close the tab, come back before the time is up: you'll pick up where you were.</li>
      <li>When the time runs out, the answers saved so far are handed in for you.</li>
      <li>Answer in your own words. Written answers are read against what a strong answer covers, not their length or polish.</li>
    </ul>
  );
}

function QuestionView({ q, value, onChange }: { q: Question; value: LocalAnswer | undefined; onChange: (v: { choice?: number; text?: string }) => void }) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-prompt`} className="flex max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          Question {q.number} · {q.kind === "mcq" ? "Choose one" : "Answer in a few sentences"}
        </p>
        <h2 id={`${id}-prompt`} className="font-heading text-xl font-semibold leading-snug whitespace-pre-wrap">
          {q.prompt}
        </h2>
      </div>
      {q.kind === "mcq" ? (
        <RadioGroup
          aria-labelledby={`${id}-prompt`}
          value={value?.choice != null ? String(value.choice) : ""}
          onValueChange={(v) => onChange({ choice: Number(v) })}
          className="flex flex-col gap-2"
        >
          {q.options.map((o, i) => (
            <Field
              key={o}
              orientation="horizontal"
              className="rounded-md border px-3 py-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
            >
              <RadioGroupItem value={String(i)} id={`${id}-${i}`} />
              <FieldLabel htmlFor={`${id}-${i}`} className="font-normal">
                {o}
              </FieldLabel>
            </Field>
          ))}
        </RadioGroup>
      ) : (
        <Field>
          <FieldLabel htmlFor={`${id}-text`} className="sr-only">
            Your answer
          </FieldLabel>
          <Textarea
            id={`${id}-text`}
            value={value?.text ?? ""}
            maxLength={MAX_CHARS}
            rows={10}
            className="min-h-56 font-mono"
            placeholder="Type your answer"
            onChange={(e) => onChange({ text: e.target.value })}
          />
          <p className="text-right text-xs text-muted-foreground tabular-nums">
            {(value?.text ?? "").length} / {MAX_CHARS}
          </p>
        </Field>
      )}
    </section>
  );
}

function Running({ applicationId, s }: { applicationId: string; s: ReturnType<typeof useAttempt> }) {
  const a = s.attempt!;
  const [current, setCurrent] = useState(a.questions[0]?.id ?? "");
  const [confirm, setConfirm] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const index = Math.max(0, a.questions.findIndex((q) => q.id === current));
  const q = a.questions[index];
  const grid = a.questions.map((x) => ({ id: x.id, number: x.number, answered: answered(s.answers[x.id]) }));
  const blank = grid.filter((g) => !g.answered).length;
  const go = (i: number) => setCurrent(a.questions[Math.min(Math.max(i, 0), a.questions.length - 1)]?.id ?? current);

  if (s.timeUp) {
    return (
      <Pane applicationId={applicationId}>
        <div className="flex max-w-3xl flex-col gap-4">
          <Note tone="warning" title="Time's up">
            Handing in the answers saved so far. This takes a few seconds.
          </Note>
          <SaveStatus state={s.saveState} />
        </div>
      </Pane>
    );
  }
  return (
    <>
      <Pane
        applicationId={applicationId}
        meta={
          <div className="flex items-center gap-3">
            <SaveStatus state={s.saveState} className="hidden sm:inline-flex" />
            {s.secondsLeft !== null ? <AssessmentTimer secondsLeft={s.secondsLeft} /> : null}
          </div>
        }
        aside={<QuestionGrid questions={grid} current={current} onSelect={setCurrent} />}
        foot={
          <>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0}>
                <ArrowLeft aria-hidden /> <span className="max-sm:sr-only">Previous</span>
              </Button>
              <Button variant="outline" onClick={() => go(index + 1)} disabled={index === a.questions.length - 1}>
                <span className="max-sm:sr-only">Next</span> <ArrowRight aria-hidden />
              </Button>
              <span className="text-sm text-muted-foreground tabular-nums">
                {index + 1} of {a.questions.length}
              </span>
            </div>
            <Button onClick={() => setConfirm(true)}>
              <Send aria-hidden /> Submit assessment
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-6">
          <QuestionGrid questions={grid} current={current} onSelect={setCurrent} className="lg:hidden" />
          <SaveStatus state={s.saveState} className="sm:hidden" />
          {q ? <QuestionView key={q.id} q={q} value={s.answers[q.id]} onChange={(v) => s.change(q, v)} /> : null}
        </div>
      </Pane>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit your assessment?</DialogTitle>
            <DialogDescription>
              {blank
                ? `${blank} of ${a.questions.length} questions have no answer yet. You can't change your answers after you submit.`
                : "Every question has an answer. You can't change them after you submit."}
            </DialogDescription>
          </DialogHeader>
          {submitError ? <Note tone="danger" title={errorMessage(submitError)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Keep going</Button>
            </DialogClose>
            <Button
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await s.submit();
                  setConfirm(false);
                } catch (e) {
                  setSubmitError(e);
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              {submitting ? <Spinner /> : <Send aria-hidden />} Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The candidate's online assessment: the rules and Start, then the timed questions, then the hand-in. */
export function AssessmentPage({ applicationId }: { applicationId: string }) {
  const s = useAttempt(applicationId);
  const app = useQuery({
    queryKey: ["applications", applicationId],
    queryFn: () => unwrap(api.GET("/v1/application/applications/mine/{application_id}", { params: { path: { application_id: applicationId } } })),
  });
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<unknown>(null);
  const a = s.attempt;
  const title = app.data ? `Assessment · ${app.data.listing_title}` : "Online assessment";
  useEffect(() => {
    document.title = `${title} · Hirevine`;
  }, [title]);
  const body = useMemo(() => {
    if (s.error) {
      return (
        <Pane applicationId={applicationId}>
          <Note tone={isProblem(s.error, "not_found") ? "info" : "danger"} title={isProblem(s.error, "not_found") ? "Your assessment isn't ready yet" : "Couldn't load your assessment"}>
            {isProblem(s.error, "not_found") ? "It appears here a moment after you're invited. Try again shortly." : errorMessage(s.error)}
          </Note>
        </Pane>
      );
    }
    if (!a) {
      return (
        <Pane applicationId={applicationId}>
          <Skeleton className="h-72 max-w-3xl" />
        </Pane>
      );
    }
    return null;
  }, [a, applicationId, s.error]);

  if (body) return <CandidateShell title={title} fill>{body}</CandidateShell>;
  const attempt = a!;
  if (attempt.status === "in_progress") {
    return (
      <CandidateShell title={title} fill>
        <Running applicationId={applicationId} s={s} />
      </CandidateShell>
    );
  }
  return (
    <CandidateShell title={title} fill>
      {attempt.status === "ready" || attempt.status === "preparing" ? (
        <Pane
          applicationId={applicationId}
          foot={
            <>
              <p className="text-sm text-muted-foreground">
                <Clock className="mr-1 inline size-4 align-text-bottom" aria-hidden />
                {attempt.time_limit_minutes} minutes once you start
              </p>
              <Button
                disabled={attempt.status !== "ready" || starting}
                onClick={async () => {
                  setStarting(true);
                  setStartError(null);
                  try {
                    await s.start();
                  } catch (e) {
                    setStartError(e);
                  } finally {
                    setStarting(false);
                  }
                }}
              >
                {starting ? <Spinner /> : <Play aria-hidden />} Start assessment
              </Button>
            </>
          }
        >
          <div className="flex max-w-3xl flex-col gap-6">
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-3xl font-semibold tracking-tight">Online assessment</h2>
              <p className="text-muted-foreground">{app.data ? `${app.data.listing_title}${app.data.company ? ` · ${app.data.company}` : ""}` : null}</p>
            </div>
            {attempt.window_closes_at ? (
              <Note tone="info" title={`Start by ${dateTime(attempt.window_closes_at)}`}>
                Pick a quiet moment with a steady connection: once you start, the clock doesn't stop.
              </Note>
            ) : null}
            {attempt.status === "preparing" ? (
              <Note tone="info" title="Your questions are being prepared">
                This usually takes a few minutes.{" "}
                <Button variant="link" className="h-auto p-0" onClick={() => void s.reload()}>
                  <RefreshCw aria-hidden /> Check again
                </Button>
              </Note>
            ) : null}
            <section aria-labelledby="rules" className="flex flex-col gap-3">
              <h3 id="rules" className="flex items-center gap-2 font-heading text-lg font-semibold">
                <ListChecks className="size-5" aria-hidden /> How it works
              </h3>
              <Rules a={attempt} />
            </section>
            {startError ? <Note tone="danger" title={errorMessage(startError)} /> : null}
          </div>
        </Pane>
      ) : (
        <Pane applicationId={applicationId}>
          <div className="flex max-w-3xl flex-col gap-4">
            {attempt.status === "submitted" ? (
              <Note tone="success" title={attempt.submitted_by === "timeout" ? "Time ran out, and your saved answers were handed in" : "Assessment submitted"}>
                {attempt.submitted_at ? `Handed in ${dateTime(attempt.submitted_at)}. ` : ""}
                The hiring team reviews it next. You'll get a notification when there's news.
              </Note>
            ) : attempt.status === "missed" ? (
              <Note tone="warning" title="The time to start this assessment has passed">
                {attempt.window_closes_at ? `It had to be started by ${dateTime(attempt.window_closes_at)}. ` : ""}
                The hiring team can see that it wasn't taken.
              </Note>
            ) : (
              <Note tone="info" title="This assessment is closed">
                You withdrew this application.
              </Note>
            )}
            <Button asChild variant="outline" className="w-fit">
              <Link to="/applications/$applicationId" params={{ applicationId }}>
                <CircleCheck aria-hidden /> Back to the application
              </Link>
            </Button>
          </div>
        </Pane>
      )}
    </CandidateShell>
  );
}
