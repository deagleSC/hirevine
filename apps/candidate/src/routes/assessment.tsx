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
import { errorMessage, isProblem, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { answered, useAttempt, type Attempt, type LocalAnswer, type Question } from "../lib/assessment";
import { dateTime } from "../lib/format";
import { CandidateShell } from "./shell";

const MAX_CHARS = 5000;

function HowItWorks({ a }: { a: Attempt }) {
  return (
    <>
      <PaneSection title="How it works">
        <TaskSteps
          label="How the assessment works"
          steps={[
            { icon: Play, title: "Start when you are ready", detail: `Choose a quiet place with a stable connection. The ${a.time_limit_minutes}-minute timer begins when you select Start and cannot be paused.` },
            { icon: ListChecks, title: `Answer ${a.question_count} questions`, detail: `${a.mcq_count} multiple-choice and ${a.open_count} written. You can move between questions freely, and answers are saved automatically.` },
            { icon: Send, title: "Submit before the time limit", detail: "If time runs out, your saved answers are submitted automatically. The hiring team reviews every submission." },
          ]}
        />
      </PaneSection>
      <Note tone="info" title="If you lose your connection">
        Your answers are kept on this device and saved once you reconnect. Return before the time limit to continue where you left off.
      </Note>
      <p className="text-sm text-muted-foreground">
        Written answers are assessed on content, not on length or style.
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
          Question {q.number} · {q.kind === "mcq" ? "Select one option" : "Answer in a few sentences"}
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
          <Note tone="warning" title="Time limit reached">
            Submitting your saved answers. This takes a few seconds.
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
                ? `${blank} of ${a.questions.length} questions are unanswered. Answers cannot be changed after submission.`
                : "All questions are answered. Answers cannot be changed after submission."}
            </DialogDescription>
          </DialogHeader>
          {submitError ? <Note tone="destructive" title={errorMessage(submitError)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Return to assessment</Button>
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
          <Note tone={isProblem(s.error, "not_found") ? "info" : "destructive"} title={isProblem(s.error, "not_found") ? "Your assessment is not ready yet" : "Unable to load your assessment"}>
            {isProblem(s.error, "not_found") ? "It becomes available shortly after you are invited. This page updates automatically." : errorMessage(s.error)}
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
              This usually takes a few minutes. This page updates automatically.
            </Note>
          ) : null}
          <HowItWorks a={attempt} />
          {startError ? <Note tone="destructive" title={errorMessage(startError)} /> : null}
        </AppPane>
      ) : (
        <AppPane>
          <div className="flex flex-col gap-4">
            {attempt.status === "submitted" ? (
              <Note tone="success" title={attempt.submitted_by === "timeout" ? "Time limit reached. Your saved answers were submitted" : "Assessment submitted"}>
                {attempt.submitted_at ? `Submitted ${dateTime(attempt.submitted_at)}. ` : ""}
                The hiring team will review it next. You will be notified of any update.
              </Note>
            ) : attempt.status === "missed" ? (
              <Note tone="warning" title="The start window for this assessment has closed">
                {attempt.window_closes_at ? `It was available until ${dateTime(attempt.window_closes_at)}. ` : ""}
                The hiring team can see that it was not completed.
              </Note>
            ) : (
              <Note tone="info" title="This assessment is closed">
                You withdrew this application.
              </Note>
            )}
            <Button asChild variant="outline" className="w-fit">
              <Link to="/applications/$applicationId" params={{ applicationId }}>
                <CircleCheck aria-hidden /> Back to application
              </Link>
            </Button>
          </div>
        </AppPane>
      )}
    </CandidateShell>
  );
}
