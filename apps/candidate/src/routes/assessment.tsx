import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Flag, LayoutGrid, ListChecks, Play, Send } from "lucide-react";
import { useId, useState } from "react";

import { PageBody } from "@hirevine/ui/blocks/app-shell";
import { AssessmentTimer, gridSummary, QuestionGrid, SaveStatus } from "@hirevine/ui/blocks/assessment";
import { Note } from "@hirevine/ui/blocks/note";
import { PaneSection } from "@hirevine/ui/blocks/pane-section";
import { TaskSteps, TaskTime } from "@hirevine/ui/blocks/task";
import { TaskFoot, TaskShell } from "@hirevine/ui/blocks/top-shell";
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
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, isProblem } from "@hirevine/web-core";

import { useApplication } from "../lib/application";
import { answered, useAttempt, useFlags, type Attempt, type LocalAnswer, type Question } from "../lib/assessment";
import { dateTime } from "../lib/format";
import { CandidateShell, Link as ShellLink } from "./shell";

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
    <section aria-labelledby={`${id}-prompt`} className="flex flex-col gap-4">
      <h2 id={`${id}-prompt`} className="max-w-prose font-heading text-lg leading-snug font-semibold whitespace-pre-wrap">
        {q.prompt}
      </h2>
      {q.kind === "mcq" ? (
        <RadioGroup
          aria-labelledby={`${id}-prompt`}
          value={value?.choice != null ? String(value.choice) : ""}
          onValueChange={(v) => onChange({ choice: Number(v) })}
          className="flex flex-col gap-2"
        >
          {q.options.map((o, i) => (
            <label
              key={o}
              htmlFor={`${id}-${i}`}
              className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3.5 text-sm transition-colors hover:bg-accent has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/10"
            >
              <RadioGroupItem value={String(i)} id={`${id}-${i}`} />
              <span className="min-w-0 break-words">{o}</span>
            </label>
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
      <p className="text-xs text-muted-foreground">The timer runs on our server and keeps going if you lose connection. Your answers are saved as you go.</p>
    </section>
  );
}

function Running({ s, applicationId, role }: { s: ReturnType<typeof useAttempt>; applicationId: string; role: string }) {
  const a = s.attempt!;
  const [current, setCurrent] = useState(a.questions[0]?.id ?? "");
  const [flags, toggleFlag] = useFlags(a.id);
  const [showGrid, setShowGrid] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const index = Math.max(0, a.questions.findIndex((q) => q.id === current));
  const q = a.questions[index];
  const grid = a.questions.map((x) => ({ id: x.id, number: x.number, answered: answered(s.answers[x.id]), flagged: flags.includes(x.id) }));
  const blank = grid.filter((g) => !g.answered).length;
  const flagged = !!q && flags.includes(q.id);
  const go = (i: number) => setCurrent(a.questions[Math.min(Math.max(i, 0), a.questions.length - 1)]?.id ?? current);
  const bar = { title: "Online assessment", context: role, homeHref: `/applications/${applicationId}`, Link: ShellLink };

  if (s.timeUp) {
    return (
      <TaskShell {...bar}>
        <PageBody label="Online assessment">
          <Note tone="warning" title="Time limit reached">
            Submitting your saved answers. This takes a few seconds.
          </Note>
          <SaveStatus state={s.saveState} />
        </PageBody>
      </TaskShell>
    );
  }
  return (
    <TaskShell
      {...bar}
      end={
        <>
          {s.secondsLeft !== null ? <AssessmentTimer secondsLeft={s.secondsLeft} /> : null}
          <Button size="sm" className="md:hidden" onClick={() => setConfirm(true)}>Finish</Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 border-b px-4 py-2 text-sm text-muted-foreground md:px-6">
            <p>Question {index + 1} of {a.questions.length} · {q?.kind === "open" ? "Answer in a few sentences" : "Select one option"}</p>
            <SaveStatus state={s.saveState} className="text-xs" />
          </div>
          <PageBody label="Question">
            {q ? <QuestionView key={q.id} q={q} value={s.answers[q.id]} onChange={(v) => s.change(q, v)} /> : null}
          </PageBody>
          <TaskFoot>
            <Button variant="ghost" aria-pressed={flagged} onClick={() => q && toggleFlag(q.id)}>
              <Flag aria-hidden className={cn(flagged && "fill-current text-warning-foreground")} /> {flagged ? "Flagged" : "Flag"}
            </Button>
            <Button variant="ghost" className="md:hidden" onClick={() => setShowGrid(true)}>
              <LayoutGrid aria-hidden /> {index + 1} of {a.questions.length}<span className="sr-only">, all questions</span>
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => go(index - 1)} disabled={index === 0}>
                <ChevronLeft aria-hidden /> <span className="max-md:sr-only">Previous</span>
              </Button>
              <Button variant="outline" onClick={() => go(index + 1)} disabled={index === a.questions.length - 1}>
                Next <ChevronRight aria-hidden />
              </Button>
            </div>
          </TaskFoot>
        </div>
        <aside aria-label="All questions" className="flex w-72 shrink-0 flex-col border-l max-md:hidden">
          <div className="flex min-h-14 shrink-0 flex-col justify-center border-b px-5 py-2">
            <h2 className="type-section">Questions</h2>
            <p className="text-sm text-muted-foreground">{gridSummary(grid)}</p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <QuestionGrid questions={grid} current={current} onSelect={setCurrent} />
          </div>
          <TaskFoot className="md:px-5"><Button className="w-full" onClick={() => setConfirm(true)}>Finish assessment</Button></TaskFoot>
        </aside>
      </div>
      <Dialog open={showGrid} onOpenChange={setShowGrid}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Questions</DialogTitle>
            <DialogDescription>{gridSummary(grid)}</DialogDescription>
          </DialogHeader>
          <QuestionGrid questions={grid} current={current} onSelect={(id) => { setCurrent(id); setShowGrid(false); }} />
        </DialogContent>
      </Dialog>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Finish your assessment?</DialogTitle>
            <DialogDescription>
              {blank
                ? `${blank} of ${a.questions.length} questions are unanswered.`
                : "All questions are answered."}
              {flags.length ? ` You flagged ${flags.length} to come back to.` : ""} Answers cannot be changed after you finish.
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
              {submitting ? <Spinner /> : null} Finish
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TaskShell>
  );
}

/** The candidate's online assessment: the rules and Start, then the timed questions, then the hand-in. */
export function AssessmentPage({ applicationId }: { applicationId: string }) {
  const s = useAttempt(applicationId);
  const { app, role, stage, back } = useApplication(applicationId, "online_assessment");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<unknown>(null);
  const a = s.attempt;
  const shell = {
    title: "Online assessment",
    tabTitle: app ? `Assessment: ${app.listing_title}` : undefined,
    back,
    head: { description: [stage, role].filter(Boolean).join(" · ") },
  };
  if (s.error) {
    const early = isProblem(s.error, "not_found");
    return (
      <CandidateShell {...shell}>
        <Note tone={early ? "info" : "destructive"} title={early ? "Your assessment is not ready yet" : "Unable to load your assessment"}>
          {early ? "It becomes available shortly after you are invited. This page updates automatically." : errorMessage(s.error)}
        </Note>
      </CandidateShell>
    );
  }
  if (!a) return <CandidateShell {...shell}><Skeleton className="h-72" /></CandidateShell>;
  const attempt = a;
  if (attempt.status === "in_progress") return <Running s={s} applicationId={applicationId} role={role} />;
  const open = attempt.status === "ready" || attempt.status === "preparing";
  return (
    <CandidateShell
      {...shell}
      foot={
        open ? (
          <>
            <p className="text-sm text-muted-foreground max-sm:hidden">
              {attempt.window_closes_at ? `You can start any time before ${dateTime(attempt.window_closes_at)}.` : `${attempt.time_limit_minutes} minutes once you start.`}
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
              {starting ? <Spinner /> : null} Start assessment
            </Button>
          </>
        ) : (
          <Button asChild variant="outline">
            <Link to="/applications/$applicationId" params={{ applicationId }}>Back to application</Link>
          </Button>
        )
      }
    >
      {open ? (
        <>
          <TaskTime deadline={attempt.window_closes_at} minutes={attempt.time_limit_minutes} verb="Start by" work="timed" />
          {attempt.status === "preparing" ? (
            <Note tone="info" title="Your questions are being prepared">
              This usually takes a few minutes. This page updates automatically.
            </Note>
          ) : null}
          <HowItWorks a={attempt} />
          {startError ? <Note tone="destructive" title={errorMessage(startError)} /> : null}
        </>
      ) : attempt.status === "submitted" ? (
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
        <Note tone="info" title="This assessment is closed">No further action is needed.</Note>
      )}
    </CandidateShell>
  );
}
