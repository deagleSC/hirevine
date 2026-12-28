import { Plus, Trash2 } from "lucide-react";
import { useId, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Switch } from "@hirevine/ui/components/switch";
import { Textarea } from "@hirevine/ui/components/textarea";

import type { AssessmentNode, InterviewNode, PipelineNode, ResumeNode, TakeHomeNode } from "../lib/pipeline";

type Props<N> = { node: N; onChange: (node: N) => void };

function NumberField({ label, value, min, max, onChange, hint, suffix }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; hint?: string; suffix?: string;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={Number.isNaN(value) ? "" : value}
          onChange={(e) => onChange(e.target.valueAsNumber)}
          className="w-28"
        />
        {suffix ? <span className="text-sm text-muted-foreground">{suffix}</span> : null}
      </div>
      <FieldDescription>{hint ?? `${min} to ${max}`}</FieldDescription>
    </Field>
  );
}

function ScoringFields<N extends { threshold: number; weight: number; auto_advance: boolean }>({ node, onChange }: Props<N>) {
  const id = useId();
  return (
    <FieldSet>
      <FieldLegend variant="label">Scoring</FieldLegend>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label="Threshold" value={node.threshold} min={0} max={100}
          hint="The AI recommends candidates at or above this score." onChange={(threshold) => onChange({ ...node, threshold })} />
        <NumberField label="Weight in the final score" value={node.weight} min={0} max={100} suffix="%"
          onChange={(weight) => onChange({ ...node, weight })} />
      </div>
      <Field orientation="horizontal">
        <Switch id={id} checked={node.auto_advance} onCheckedChange={(auto_advance) => onChange({ ...node, auto_advance })} />
        <FieldLabel htmlFor={id} className="font-normal">Advance candidates automatically when they meet the threshold</FieldLabel>
      </Field>
    </FieldSet>
  );
}

function newId(prefix: string, taken: string[]): string {
  let i = taken.length + 1;
  while (taken.includes(`${prefix}${i}`)) i += 1;
  return `${prefix}${i}`;
}

function ResumeFields({ node, onChange }: Props<ResumeNode>) {
  const update = (i: number, patch: Partial<ResumeNode["criteria"][number]>) =>
    onChange({ ...node, criteria: node.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend variant="label">Criteria</FieldLegend>
        <FieldDescription>Each resume is scored against these criteria. Weight ranges from 1 (desirable) to 5 (critical).</FieldDescription>
        <ul className="flex flex-col gap-2">
          {node.criteria.map((c, i) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <Input aria-label={`Criterion ${i + 1} name`} value={c.name} className="min-w-40 flex-1"
                onChange={(e) => update(i, { name: e.target.value })} />
              <Input aria-label={`Criterion ${i + 1} weight`} type="number" min={1} max={5} value={c.weight}
                className="w-16" onChange={(e) => update(i, { weight: e.target.valueAsNumber })} />
              <label className="flex items-center gap-1.5 text-sm">
                <Checkbox checked={c.must_have} onCheckedChange={(v) => update(i, { must_have: v === true })} />
                Must-have
              </label>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove criterion ${c.name || i + 1}`}
                disabled={node.criteria.length <= 1}
                onClick={() => onChange({ ...node, criteria: node.criteria.filter((_, j) => j !== i) })}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div>
          <Button type="button" variant="outline" size="sm" disabled={node.criteria.length >= 15}
            onClick={() => onChange({ ...node, criteria: [...node.criteria,
              { id: newId("c", node.criteria.map((c) => c.id)), name: "", weight: 3, must_have: false }] })}>
            <Plus aria-hidden /> Add criterion
          </Button>
        </div>
      </FieldSet>
      <ScoringFields node={node} onChange={onChange} />
    </FieldGroup>
  );
}

function TakeHomeFields({ node, onChange }: Props<TakeHomeNode>) {
  const briefId = useId();
  const toggle = (t: "github" | "document", on: boolean) => {
    const set = new Set(node.submission_types);
    if (on) set.add(t);
    else set.delete(t);
    onChange({ ...node, submission_types: [...set] });
  };
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor={briefId}>Brief</FieldLabel>
        <Textarea id={briefId} rows={4} value={node.brief} onChange={(e) => onChange({ ...node, brief: e.target.value })} />
        <FieldDescription>Describe the assignment. The rubric and deadline are added to the brief shown to candidates.</FieldDescription>
      </Field>
      <NumberField label="Deadline" value={node.deadline_days} min={1} max={14} suffix="days"
        onChange={(deadline_days) => onChange({ ...node, deadline_days })} />
      <NumberField label="Expected effort" value={node.effort_hours ?? NaN} min={1} max={40} suffix="hours"
        hint="Optional. Shown to candidates with the deadline."
        onChange={(h) => onChange({ ...node, effort_hours: Number.isNaN(h) ? null : h })} />
      <FieldSet>
        <FieldLegend variant="label">Candidates can submit</FieldLegend>
        <div className="flex gap-4">
          {(["github", "document"] as const).map((t) => (
            <label key={t} className="flex items-center gap-1.5 text-sm">
              <Checkbox checked={node.submission_types.includes(t)} onCheckedChange={(v) => toggle(t, v === true)} />
              {t === "github" ? "A GitHub repository" : "A document"}
            </label>
          ))}
        </div>
      </FieldSet>
      <FieldSet>
        <FieldLegend variant="label">Rubric</FieldLegend>
        <ul className="flex flex-col gap-2">
          {node.rubric.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <Input aria-label={`Rubric item ${i + 1}`} value={r.name} className="min-w-40 flex-1"
                onChange={(e) => onChange({ ...node, rubric: node.rubric.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove rubric item ${r.name || i + 1}`}
                onClick={() => onChange({ ...node, rubric: node.rubric.filter((_, j) => j !== i) })}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div>
          <Button type="button" variant="outline" size="sm" disabled={node.rubric.length >= 10}
            onClick={() => onChange({ ...node, rubric: [...node.rubric,
              { id: newId("r", node.rubric.map((r) => r.id)), name: "", description: "", weight: 3 }] })}>
            <Plus aria-hidden /> Add rubric item
          </Button>
        </div>
      </FieldSet>
      <ScoringFields node={node} onChange={onChange} />
    </FieldGroup>
  );
}

function AssessmentFields({ node, onChange }: Props<AssessmentNode>) {
  const id = useId();
  return (
    <FieldGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField label="Questions" value={node.question_count} min={5} max={50}
          onChange={(question_count) => onChange({ ...node, question_count })} />
        <NumberField label="Time limit" value={node.time_limit_minutes} min={10} max={120} suffix="minutes"
          onChange={(time_limit_minutes) => onChange({ ...node, time_limit_minutes })} />
        <NumberField label="Multiple choice share" value={node.mcq_share} min={0} max={100} suffix="%"
          hint="The remainder are short written answers." onChange={(mcq_share) => onChange({ ...node, mcq_share })} />
        <NumberField label="Days to start" value={node.window_days} min={1} max={14} suffix="days"
          onChange={(window_days) => onChange({ ...node, window_days })} />
      </div>
      <Field>
        <FieldLabel htmlFor={id}>Difficulty</FieldLabel>
        <Select value={node.difficulty} onValueChange={(v) => onChange({ ...node, difficulty: v as AssessmentNode["difficulty"] })}>
          <SelectTrigger id={id} className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="easy">Easy</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="hard">Hard</SelectItem>
            <SelectItem value="mixed">Mixed</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <ScoringFields node={node} onChange={onChange} />
    </FieldGroup>
  );
}

function InterviewFields({ node, onChange }: Props<InterviewNode>) {
  const focusId = useId();
  const contextId = useId();
  return (
    <FieldGroup>
      <NumberField label="Length" value={node.duration_minutes} min={10} max={45} suffix="minutes"
        onChange={(duration_minutes) => onChange({ ...node, duration_minutes })} />
      <Field>
        <FieldLabel htmlFor={focusId}>Focus areas</FieldLabel>
        <Input id={focusId} value={node.focus_areas.join(", ")}
          onChange={(e) => onChange({ ...node, focus_areas: e.target.value.split(",").map((s) => s.trimStart()).filter((s, i, a) => s || i === a.length - 1) })} />
        <FieldDescription>Comma separated, up to 8. The interviewer prioritises these topics.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={contextId}>Context for the interviewer</FieldLabel>
        <Textarea id={contextId} rows={3} maxLength={1000} value={node.context}
          onChange={(e) => onChange({ ...node, context: e.target.value })} />
      </Field>
      <ScoringFields node={node} onChange={onChange} />
    </FieldGroup>
  );
}

/** The form for one stage's settings. */
export function StageFields({ node, onChange }: Props<PipelineNode>): ReactNode {
  switch (node.type) {
    case "resume_analysis":
      return <ResumeFields node={node} onChange={onChange} />;
    case "take_home":
      return <TakeHomeFields node={node} onChange={onChange} />;
    case "online_assessment":
      return <AssessmentFields node={node} onChange={onChange} />;
    case "ai_interview":
      return <InterviewFields node={node} onChange={onChange} />;
    case "outcome":
      return (
        <p className="text-sm text-muted-foreground">
          The outcome combines each stage's score according to its weight. You review the ranked list and release results to all candidates at the same time. This stage has no settings.
        </p>
      );
  }
}

/** Cleans a node before saving: trims names and drops empty focus areas and rubric rows. */
export function tidy(node: PipelineNode): PipelineNode {
  switch (node.type) {
    case "resume_analysis":
      return { ...node, criteria: node.criteria.map((c) => ({ ...c, name: c.name.trim() })) };
    case "take_home":
      return { ...node, rubric: node.rubric.filter((r) => r.name.trim()).map((r) => ({ ...r, name: r.name.trim() })) };
    case "ai_interview":
      return { ...node, focus_areas: node.focus_areas.map((f) => f.trim()).filter(Boolean) };
    default:
      return node;
  }
}
