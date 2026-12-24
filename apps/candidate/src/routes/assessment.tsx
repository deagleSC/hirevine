import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, CircleCheck, Clock, ListChecks, Play, Send } from "lucide-react";
import { useId, useMemo, useState } from "react";

import { AppPane, PaneSection } from "@hirevine/ui/blocks/app-pane";
import { AssessmentTimer, QuestionGrid, SaveStatus } from "@hirevine/ui/blocks/assessment";
import { Note } from "@hirevine/ui/blocks/note";
import { TaskSteps, TaskTime } from "@hirevine/ui/blocks/task";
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

function HowItWorks({ a }: { a: Attempt }) {
  return (
    <>
      <PaneSection title="How it works">
        <TaskSteps
          label="How the assessment works"
          steps={[
            { icon: Play, title: `Start when you're ready`, detail: `Pick a quiet moment with a steady connection. The ${a.time_limit_minutes}-minute clock runs from the moment you press Start and doesn't pause.` },
            { icon: ListChecks, title: `Answer ${a.question_count} questions`, detail: `${a.mcq_count} multiple choice and ${a.open_count} in your own words. Go back and forth as you like: every answer saves itself.` },
            { icon: Send, title: "Submit, or let the time run out", detail: "Either way, what you've saved is handed in, and someone on the hiring team reviews it." },
          ]}
        />
      </PaneSection>
      <Note tone="info" title="If you lose your connection">
        Your answers stay on this device and save when you're back. Come back before the time is up and you'll pick up where you were.
      </Note>
      <p className="text-sm text-muted-foreground">
        Written answers are read against what a strong answer covers, not their length or polish.
      </p>
    </>
  );
}

function QuestionView({ q, value, onChange }: { q: Question; value: LocalAnswer | undefined; onChange: (v: { choice?: number; text?: string }) => void }) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-prompt`} className="flex flex-col gap-5">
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

function Running({ s }: { s: ReturnType<typeof useAttempt> }) {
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
      <AppPane>
        <div className="flex flex-col gap-4">
          <Note tone="warning" title="Time's up">
            Handing in the answers saved so far. This takes a few seconds.
          </Note>
          <SaveStatus state={s.saveState} />
        </div>
      </AppPane>
    );
  }
  return (
    <>
      <AppPane
        head={
          <div className="flex w-full items-center justify-between gap-3">
            <SaveStatus state={s.saveState} />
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
          {q ? <QuestionView key={q.id} q={q} value={s.answers[q.id]} onChange={(v) => s.change(q, v)} /> : null}
        </div>
      </AppPane>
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
  const shell = {
    title: "Online assessment",
    tabTitle: app.data ? `Assessment: ${app.data.listing_title}` : undefined,
    crumbs: [{ title: "My applications", href: "/" }, { title: "Application", href: `/applications/${applicationId}` }],
    fill: true,
    task: true,
  };
  const body = useMemo(() => {
    if (s.error) {
      return (
        <AppPane>
          <Note tone={isProblem(s.error, "not_found") ? "info" : "danger"} title={isProblem(s.error, "not_found") ? "Your assessment isn't ready yet" : "Couldn't load your assessment"}>
            {isProblem(s.error, "not_found") ? "It appears here a moment after you're invited. This page updates by itself." : errorMessage(s.error)}
          </Note>
        </AppPane>
      );
    }
    if (!a) {
      return (
        <AppPane>
          <Skeleton className="h-72" />
        </AppPane>
      );
    }
    return null;
  }, [a, s.error]);

  if (body) return <CandidateShell {...shell}>{body}</CandidateShell>;
  const attempt = a!;
  if (attempt.status === "in_progress") {
    return (
      <CandidateShell {...shell}>
        <Running s={s} />
      </CandidateShell>
    );
  }
  return (
    <CandidateShell {...shell}>
      {attempt.status === "ready" || attempt.status === "preparing" ? (
        <AppPane
          foot={
            <>
              <p className="text-sm text-muted-foreground max-sm:hidden">
                <Clock className="mr-1 inline size-4 align-text-bottom" aria-hidden />
                {attempt.time_limit_minutes} minutes once you start
              </p>
              <Button
                className="max-sm:w-full"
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
          <div className="flex flex-col gap-1">
            {app.data ? <p className="text-muted-foreground">{[app.data.listing_title, app.data.company].filter(Boolean).join(" · ")}</p> : null}
            <TaskTime deadline={attempt.window_closes_at} minutes={attempt.time_limit_minutes} verb="Start by" work="timed" />
          </div>
          {attempt.status === "preparing" ? (
            <Note tone="info" title="Your questions are being prepared">
              This usually takes a few minutes, and this page updates by itself.
            </Note>
          ) : null}
          <HowItWorks a={attempt} />
          {startError ? <Note tone="danger" title={errorMessage(startError)} /> : null}
        </AppPane>
      ) : (
        <AppPane>
          <div className="flex flex-col gap-4">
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
        </AppPane>
      )}
    </CandidateShell>
  );
}
