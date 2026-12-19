import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, PencilLine, ShieldAlert } from "lucide-react";
import { useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { AssessmentReport } from "@hirevine/ui/blocks/assessment-report";
import { InterviewReport } from "@hirevine/ui/blocks/interview-report";
import { Note } from "@hirevine/ui/blocks/note";
import { ScoreCard } from "@hirevine/ui/blocks/score-card";
import { StageBadge, StageStatusBadge } from "@hirevine/ui/blocks/stage-badge";
import { TakeHomeReport } from "@hirevine/ui/blocks/takehome-report";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { ScrollArea } from "@hirevine/ui/components/scroll-area";
import { Separator } from "@hirevine/ui/components/separator";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Textarea } from "@hirevine/ui/components/textarea";
import { cn } from "@hirevine/ui/lib/utils";
import { ApiError, errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { dateTime, lpa, NOTICE } from "../lib/format";
import { unwrap } from "../lib/http";

type Detail = Schemas["ApplicationDetail"];
type Report = Schemas["Report"];

const FLAG_LABELS: Record<string, string> = {
  possible_injection: "Possible prompt injection",
  flagged_quote: "Quote from a flagged line dropped",
  no_evidence: "Claim without evidence dropped",
  missing_must_have: "Missing a must-have",
  lower_confidence_language: "Not in English: check by hand",
};

function flagLabel(f: string) {
  return FLAG_LABELS[f] ?? f.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** The redacted resume, line-numbered, so every quote in the score card can be found. */
function ResumeText({ report, highlight }: { report: Report; highlight: number | null }) {
  return (
    <ScrollArea className="h-80 rounded-md border">
      <ol className="p-3 font-mono text-xs leading-relaxed">
        {report.redacted_lines.map((line, i) => {
          const n = i + 1;
          return (
            <li
              key={n}
              id={`resume-line-${n}`}
              className={cn("flex gap-3 rounded-sm px-1", highlight === n && "bg-violet ring-1 ring-violet-foreground/40")}
            >
              <span className="w-8 shrink-0 text-right text-muted-foreground select-none">{n}</span>
              <span className="whitespace-pre-wrap break-words">{line || " "}</span>
            </li>
          );
        })}
      </ol>
    </ScrollArea>
  );
}

function OverrideForm({ run, onDone }: { run: Schemas["StageRun"]; onDone: (d: Detail) => void }) {
  const [score, setScore] = useState(run.score != null ? String(Math.round(run.score)) : "");
  const [note, setNote] = useState("");
  const uid = useId();
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/application/stage-runs/{run_id}/override", { params: { path: { run_id: run.id } }, body: { score: Number(score), note } })),
    onSuccess: onDone,
  });
  const valid = score !== "" && Number(score) >= 0 && Number(score) <= 100 && note.trim().length >= 5;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${uid}-score`}>Your score (0 to 100)</FieldLabel>
          <Input id={`${uid}-score`} type="number" min={0} max={100} inputMode="numeric" value={score} onChange={(e) => setScore(e.target.value)} className="w-28" />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-note`}>Why</FieldLabel>
          <Textarea id={`${uid}-note`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <FieldDescription>Kept in the audit trail beside the AI's score.</FieldDescription>
        </Field>
      </FieldGroup>
      {save.error ? <Note tone="danger" title={errorMessage(save.error)}>{save.error instanceof ApiError ? save.error.detail : null}</Note> : null}
      <div>
        <Button type="submit" size="sm" disabled={!valid || save.isPending}>
          Save score
        </Button>
      </div>
    </form>
  );
}

function ExtendForm({ run, onDone }: { run: Schemas["StageRun"]; onDone: (d: Detail) => void }) {
  const [days, setDays] = useState("2");
  const [note, setNote] = useState("");
  const uid = useId();
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/application/stage-runs/{run_id}/extend", { params: { path: { run_id: run.id } }, body: { days: Number(days), note } })),
    onSuccess: onDone,
  });
  const valid = Number(days) >= 1 && Number(days) <= 14;
  return (
    <form
      className="flex flex-col gap-3"
      aria-label="Give more time"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save.mutate();
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor={`${uid}-days`}>Extra days (1 to 14)</FieldLabel>
          <Input id={`${uid}-days`} type="number" min={1} max={14} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className="w-28" />
          <FieldDescription>
            Counted from now{run.status === "invited" ? ", or from the current deadline if that's later" : ""}. Each candidate can get one extension.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${uid}-why`}>Note (optional)</FieldLabel>
          <Textarea id={`${uid}-why`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <FieldDescription>Kept in the history. The candidate is told the new deadline, not the note.</FieldDescription>
        </Field>
      </FieldGroup>
      {save.error ? <Note tone="danger" title={errorMessage(save.error)} /> : null}
      <div>
        <Button type="submit" size="sm" disabled={!valid || save.isPending}>
          <CalendarPlus aria-hidden /> Extend the deadline
        </Button>
      </div>
    </form>
  );
}

/** One candidate: resume score card with quoted evidence, the redacted resume, their answers and the history. */
export function CandidateSheet({ applicationId, listingId, onClose }: { applicationId?: string; listingId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [highlight, setHighlight] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const detail = useQuery({
    queryKey: ["application", applicationId],
    enabled: !!applicationId,
    queryFn: () => unwrap(api.GET("/v1/application/applications/{application_id}", { params: { path: { application_id: applicationId! } } })),
  });
  const report = useQuery({
    queryKey: ["report", applicationId],
    enabled: !!applicationId,
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/screening/reports/{application_id}", { params: { path: { application_id: applicationId! } } })),
    refetchInterval: (q) => (q.state.data?.status === "running" ? 3000 : false),
  });
  const d = detail.data;
  const r = report.data;
  const resumeRun = d?.stages.find((s) => s.node_type === "resume_analysis");
  const oaRun = d?.stages.find((s) => s.node_type === "online_assessment");
  const [editingOa, setEditingOa] = useState(false);
  const thRun = d?.stages.find((s) => s.node_type === "take_home");
  const [thForm, setThForm] = useState<"score" | "extend" | null>(null);
  const th = useQuery({
    queryKey: ["takehome-report", applicationId],
    enabled: !!applicationId && !!thRun,
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/assessment/takehomes/reports/{application_id}", { params: { path: { application_id: applicationId! } } })),
    // Reviewing, or an extension the assessment service hasn't recorded yet (it hears by event): look again.
    refetchInterval: (q) =>
      q.state.data?.status === "submitted" || (q.state.data && thRun && q.state.data.extensions !== thRun.extensions) ? 3000 : false,
  });
  const refresh = (next: Detail) => {
    queryClient.setQueryData(["application", applicationId], next);
    void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
    void queryClient.invalidateQueries({ queryKey: ["takehome-report", applicationId] });
    setThForm(null);
  };
  const ivRun = d?.stages.find((s) => s.node_type === "ai_interview");
  const [editingIv, setEditingIv] = useState(false);
  const iv = useQuery({
    queryKey: ["interview-report", applicationId],
    enabled: !!applicationId && !!ivRun,
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/interview/reports/{application_id}", { params: { path: { application_id: applicationId! } } })),
    refetchInterval: (q) => (q.state.data && ["in_progress", "submitted"].includes(q.state.data.status) ? 5000 : false),
  });
  const oa = useQuery({
    queryKey: ["oa-report", applicationId],
    enabled: !!applicationId && !!oaRun,
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/assessment/reports/{application_id}", { params: { path: { application_id: applicationId! } } })),
    refetchInterval: (q) => (q.state.data && ["in_progress", "submitted"].includes(q.state.data.status) ? 5000 : false),
  });

  const select = (criterionId: string) => {
    const line = r?.criteria.find((c) => c.criterion_id === criterionId)?.line_no ?? null;
    setHighlight(line);
    if (line) document.getElementById(`resume-line-${line}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  return (
    <Sheet open={!!applicationId} onOpenChange={(o) => (o ? null : onClose())}>
      <SheetContent className="w-full gap-0 sm:max-w-2xl">
        <SheetHeader className="border-b">
          <SheetTitle>{d?.candidate_name ?? "Candidate"}</SheetTitle>
          <SheetDescription>{d ? `${d.candidate_email} · applied ${dateTime(d.applied_at)}` : " "}</SheetDescription>
          {d?.current ? (
            <div className="flex flex-wrap gap-2 pt-1">
              <StageBadge type={d.current.node_type} />
              <StageStatusBadge status={d.status === "withdrawn" ? "withdrawn" : d.current.status} />
            </div>
          ) : null}
        </SheetHeader>
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-6 p-4">
            {detail.isPending ? <Skeleton className="h-64" /> : null}
            {detail.error ? <Note tone="danger" title={errorMessage(detail.error)} /> : null}

            {r && r.status === "running" ? <Note tone="ai" title="Resume analysis is running">This updates by itself.</Note> : null}
            {r && r.status === "needs_review" ? (
              <Note tone="warning" title="The AI couldn't score this resume">
                {r.reason ?? "Read it and give it a score yourself."}
              </Note>
            ) : null}
            {report.error && !(report.error instanceof ApiError && report.error.status === 404) ? (
              <Note tone="danger" title={errorMessage(report.error)} />
            ) : null}

            {iv.data && ivRun ? (
              <InterviewReport
                score={iv.data.status === "scored" || ivRun.overridden_at ? ivRun.score : null}
                status={iv.data.status}
                reason={iv.data.reason}
                threshold={ivRun.threshold}
                recommendation={ivRun.recommendation}
                override={ivRun.overridden_at ? { aiScore: ivRun.ai_score, note: ivRun.override_note ?? "" } : null}
                mode={iv.data.mode}
                durationMinutes={iv.data.duration_minutes}
                minutesUsed={iv.data.minutes_used}
                endedReason={iv.data.ended_reason}
                rejoins={iv.data.rejoins}
                disconnects={iv.data.disconnects}
                modeSwitches={iv.data.mode_switches}
                themes={iv.data.themes.map((t) => ({ ...t, description: t.description ?? "" }))}
                transcript={iv.data.transcript}
                injectionFlags={iv.data.injection_flags.map((f) => ({
                  answer: Number(f.answer),
                  kind: String(f.kind ?? ""),
                  excerpt: String(f.excerpt ?? ""),
                }))}
                flags={iv.data.flags}
                footer={
                  ["scored", "failed"].includes(ivRun.status) && d?.status === "active" ? (
                    <Button variant="outline" size="sm" onClick={() => setEditingIv((e) => !e)}>
                      <PencilLine aria-hidden /> {editingIv ? "Cancel" : "Change score"}
                    </Button>
                  ) : null
                }
              />
            ) : null}
            {editingIv && ivRun ? (
              <OverrideForm
                run={ivRun}
                onDone={(next) => {
                  queryClient.setQueryData(["application", applicationId], next);
                  void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
                  setEditingIv(false);
                }}
              />
            ) : null}

            {th.data && thRun ? (
              <TakeHomeReport
                score={th.data.status === "reviewed" || thRun.overridden_at ? thRun.score : null}
                status={th.data.status}
                reason={th.data.reason}
                threshold={thRun.threshold}
                recommendation={thRun.recommendation}
                override={thRun.overridden_at ? { aiScore: thRun.ai_score, note: thRun.override_note ?? "" } : null}
                deadline={th.data.deadline_at}
                extensions={th.data.extensions}
                submission={
                  th.data.submission
                    ? {
                        kind: th.data.submission.kind,
                        url: th.data.submission.url,
                        repoFullName: th.data.submission.repo_full_name,
                        commitSha: th.data.submission.commit_sha,
                        filename: th.data.submission.filename,
                        submittedAt: th.data.submission.submitted_at,
                      }
                    : null
                }
                rejections={th.data.rejections}
                items={th.data.items}
                filesRead={th.data.files_read}
                skipped={th.data.skipped}
                partial={th.data.partial}
                injectionFlags={th.data.injection_flags.map((f) => ({ path: f.path, lineNo: f.line_no, excerpt: f.excerpt }))}
                flags={th.data.flags}
                formatDate={dateTime}
                footer={
                  d?.status === "active" ? (
                    <>
                      {["scored", "failed"].includes(thRun.status) ? (
                        <Button variant="outline" size="sm" onClick={() => setThForm((f) => (f === "score" ? null : "score"))}>
                          <PencilLine aria-hidden /> {thForm === "score" ? "Cancel" : "Change score"}
                        </Button>
                      ) : null}
                      {thRun.extendable ? (
                        <Button variant={thRun.status === "missed" ? "default" : "outline"} size="sm" onClick={() => setThForm((f) => (f === "extend" ? null : "extend"))}>
                          <CalendarPlus aria-hidden /> {thForm === "extend" ? "Cancel" : "Give more time"}
                        </Button>
                      ) : null}
                    </>
                  ) : null
                }
              />
            ) : null}
            {thForm === "score" && thRun ? <OverrideForm run={thRun} onDone={refresh} /> : null}
            {thForm === "extend" && thRun ? <ExtendForm run={thRun} onDone={refresh} /> : null}

            {oa.data && oaRun ? (
              <AssessmentReport
                score={oa.data.status === "graded" || oaRun.overridden_at ? oaRun.score : null}
                status={oa.data.status}
                threshold={oaRun.threshold}
                recommendation={oaRun.recommendation}
                override={oaRun.overridden_at ? { aiScore: oaRun.ai_score, note: oaRun.override_note ?? "" } : null}
                timeLimitMinutes={oa.data.time_limit_minutes}
                timeUsedSeconds={oa.data.time_used_seconds}
                submittedBy={oa.data.submitted_by}
                resumes={oa.data.resumes}
                answered={oa.data.answered}
                total={oa.data.total}
                mcq={oa.data.mcq_total ? { correct: oa.data.mcq_correct ?? 0, total: oa.data.mcq_total } : null}
                open={oa.data.open_max ? { points: oa.data.open_points ?? 0, max: oa.data.open_max } : null}
                skills={oa.data.skills}
                flags={oa.data.flags}
                questions={oa.data.results.map((q) => ({
                  number: q.number,
                  kind: q.kind,
                  prompt: q.prompt,
                  skill: q.skill,
                  difficulty: q.difficulty,
                  answered: q.answered,
                  value: q.value,
                  options: q.options,
                  answerIndex: q.answer_index,
                  choice: q.choice,
                  text: q.text,
                  points: q.points,
                  feedback: q.feedback,
                  flagged: (q.injection_flags ?? []).length > 0,
                }))}
                footer={
                  ["scored", "failed"].includes(oaRun.status) && d?.status === "active" ? (
                    <Button variant="outline" size="sm" onClick={() => setEditingOa((e) => !e)}>
                      <PencilLine aria-hidden /> {editingOa ? "Cancel" : "Change score"}
                    </Button>
                  ) : null
                }
              />
            ) : null}
            {editingOa && oaRun ? (
              <OverrideForm
                run={oaRun}
                onDone={(next) => {
                  queryClient.setQueryData(["application", applicationId], next);
                  void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
                  setEditingOa(false);
                }}
              />
            ) : null}

            {r && resumeRun && r.status !== "running" ? (
              <ScoreCard
                title="Resume"
                score={resumeRun.score}
                threshold={resumeRun.threshold}
                recommendation={resumeRun.recommendation}
                flags={r.flags.map(flagLabel)}
                override={resumeRun.overridden_at ? { aiScore: resumeRun.ai_score, note: resumeRun.override_note ?? "" } : null}
                criteria={r.criteria.map((c) => ({
                  id: c.criterion_id,
                  name: c.name,
                  score: c.score,
                  max: 4,
                  mustHave: c.must_have,
                  rationale: c.rationale,
                  quote: c.verified ? c.quote : "",
                  where: c.line_no ? `Line ${c.line_no}` : undefined,
                }))}
                onSelectCriterion={select}
                footer={
                  ["scored", "failed"].includes(resumeRun.status) && d?.status === "active" ? (
                    <Button variant="outline" size="sm" onClick={() => setEditing((e) => !e)}>
                      <PencilLine aria-hidden /> {editing ? "Cancel" : "Change score"}
                    </Button>
                  ) : null
                }
              />
            ) : null}

            {editing && resumeRun ? (
              <OverrideForm
                run={resumeRun}
                onDone={(next) => {
                  queryClient.setQueryData(["application", applicationId], next);
                  void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
                  setEditing(false);
                }}
              />
            ) : null}

            {r && r.injection_flags.length ? (
              <Note tone="warning" title="Instructions found in the resume">
                The resume contains text aimed at the AI. It was treated as resume content and not followed.
                <ul className="mt-1 list-disc pl-4">
                  {r.injection_flags.map((f, i) => (
                    <li key={i}>
                      {f.line_no ? `Line ${f.line_no}: ` : ""}
                      <q>{f.excerpt}</q>
                    </li>
                  ))}
                </ul>
              </Note>
            ) : null}

            {r && r.redacted_lines.length ? (
              <section className="flex flex-col gap-2" aria-labelledby="resume-heading">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id="resume-heading" className="font-medium">
                    Resume as the AI saw it
                  </h3>
                  {Object.entries(r.redaction_counts)
                    .filter(([, v]) => v > 0)
                    .map(([k, v]) => (
                      <Badge key={k} variant="outline">
                        <ShieldAlert aria-hidden /> {v} {k.replace(/_/g, " ")} hidden
                      </Badge>
                    ))}
                </div>
                <ResumeText report={r} highlight={highlight} />
                <p className="text-xs text-muted-foreground">
                  Names, contact details, photos and other personal details are removed before scoring.
                  {r.model_id ? ` Scored by ${r.model_id}${r.prompt_version ? `, prompt ${r.prompt_version}` : ""}.` : ""}
                </p>
              </section>
            ) : null}

            {d ? (
              <>
                <Separator />
                <section className="flex flex-col gap-2" aria-labelledby="answers-heading">
                  <h3 id="answers-heading" className="font-medium">
                    Their answers
                  </h3>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                    <dt className="text-muted-foreground">Current CTC</dt>
                    <dd>{lpa(d.fields.current_ctc_lpa)} LPA</dd>
                    <dt className="text-muted-foreground">Expected CTC</dt>
                    <dd>{lpa(d.fields.expected_ctc_lpa)} LPA</dd>
                    <dt className="text-muted-foreground">Notice period</dt>
                    <dd>{NOTICE(d.fields.notice_period_days)}</dd>
                    <dt className="text-muted-foreground">Current city</dt>
                    <dd>{d.fields.current_city || "–"}</dd>
                    <dt className="text-muted-foreground">Open to relocating</dt>
                    <dd>{d.fields.willing_to_relocate == null ? "–" : d.fields.willing_to_relocate ? "Yes" : "No"}</dd>
                  </dl>
                </section>
                <Separator />
                <section className="flex flex-col gap-2" aria-labelledby="history-heading">
                  <h3 id="history-heading" className="font-medium">
                    History
                  </h3>
                  <ol className="flex flex-col gap-2 text-sm">
                    {[...d.history].reverse().map((h, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-2">
                        <span className="w-32 shrink-0 text-muted-foreground">{dateTime(h.at)}</span>
                        <StageBadge type={h.node_type} short />
                        <span>
                          {h.to_status.replace(/_/g, " ")} by {h.actor === "manager" ? "your team" : h.actor === "auto" ? "auto-advance" : "Hirevine"}
                        </span>
                        {h.note ? <span className="basis-full sm:pl-34 text-muted-foreground">{h.note}</span> : null}
                      </li>
                    ))}
                  </ol>
                </section>
              </>
            ) : null}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
