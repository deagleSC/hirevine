import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { EvidenceLine } from "@hirevine/ui/blocks/evidence-line";
import { StageBadge, StageStatusBadge } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";

import { api } from "../api";
import { addsToRow, type Mention } from "../lib/answers";
import { decidable } from "../lib/decisions";
import { unwrap } from "../lib/http";

type Row = Schemas["BoardRow"];
type Step = "ai_interview" | "take_home" | "resume_analysis";
const WHY: Record<Step, string> = {
  ai_interview: "Why this interview score",
  take_home: "Why this take-home score",
  resume_analysis: "Why this resume score",
};
type Reason = { id: string; name: string; score: number; max: number; quote: string; where?: string; why: string };

/** The step whose score a person can be asked about, and where its reasons are. */
function scoredStep(row: Row): Step | null {
  const at = row.current;
  if (at?.score != null && (at.node_type === "take_home" || at.node_type === "ai_interview")) return at.node_type;
  return row.resume_score != null ? "resume_analysis" : null;
}

/** The strongest reason and the two weakest: what lifted the score and what held it back. */
function telling(reasons: Reason[]): Reason[] {
  const ranked = [...reasons].sort((a, b) => b.score / b.max - a.score / a.max);
  return ranked.length <= 3 ? ranked : [ranked[0]!, ...ranked.slice(-2)];
}

function Why({ row, step }: { row: Row; step: Step }) {
  const id = row.application_id;
  const params = { path: { application_id: id } };
  const resume = useQuery({
    queryKey: ["report", id],
    enabled: step === "resume_analysis",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/screening/reports/{application_id}", { params })),
  });
  const takeHome = useQuery({
    queryKey: ["takehome-report", id],
    enabled: step === "take_home",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/assessment/takehomes/reports/{application_id}", { params })),
  });
  const interview = useQuery({
    queryKey: ["interview-report", id],
    enabled: step === "ai_interview",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/interview/reports/{application_id}", { params })),
  });
  if (resume.error || takeHome.error || interview.error) return <p className="text-sm text-muted-foreground">We couldn't load the reasons. Open the candidate to see them.</p>;
  const reasons: Reason[] | undefined =
    step === "resume_analysis"
      ? resume.data?.criteria.map((c) => ({
          id: c.criterion_id, name: c.name, score: c.score, max: 4, quote: c.verified ? c.quote : "",
          where: c.line_no ? `Resume, line ${c.line_no}` : undefined, why: c.rationale,
        }))
      : step === "ai_interview"
        ? interview.data?.themes.map((t) => ({
            id: t.id, name: t.name, score: t.level, max: Math.max(...t.levels, 1), quote: t.evidence[0]?.quote ?? "",
            where: t.evidence[0] ? `Interview, answer ${t.evidence[0].answer}` : undefined, why: t.rationale,
          }))
        : takeHome.data?.items.map((i) => ({
          id: i.id, name: i.name, score: i.level, max: Math.max(...i.levels, 1), quote: i.evidence[0]?.quote ?? "",
          where: i.evidence[0] ? `${i.evidence[0].file}, line ${i.evidence[0].line}` : undefined, why: i.feedback,
        }));
  if (!reasons) return <Skeleton className="h-16" />;
  if (!reasons.length) return <p className="text-sm text-muted-foreground">There are no written reasons for this score.</p>;
  return (
    <ul className="flex flex-col gap-3">
      {telling(reasons).map((r) => (
        <li key={r.id} className="flex flex-col gap-1 text-sm">
          <span className="flex gap-2">
            <span className="min-w-0 flex-1 font-medium">{r.name}</span>
            <span className="text-muted-foreground tabular-nums">{r.score} of {r.max}</span>
          </span>
          {r.quote ? <EvidenceLine source={r.where}>{r.quote}</EvidenceLine> : <span className="text-muted-foreground">{r.why || "No evidence found."}</span>}
        </li>
      ))}
    </ul>
  );
}

function CandidateRow({ listingId, person, row, why }: { listingId: string; person: Mention; row?: Row; why: boolean }) {
  const [open, setOpen] = useState(why);
  const step = row ? scoredStep(row) : null;
  const score = row?.current?.score ?? null;
  const mine = !!row && decidable(row).stop;
  const about = (
    <Link
      to="/listings/$listingId/candidates/$applicationId"
      params={{ listingId, applicationId: person.id }}
      className="min-w-0 flex-1 truncate font-medium text-link hover:opacity-80"
    >
      {person.name}
    </Link>
  );
  return (
    <li className="flex flex-col gap-1.5 p-3" data-testid="candidate-row">
      <div className="flex items-baseline gap-2">
        {about}
        {score != null ? (
          <span className="text-sm tabular-nums">
            {Math.round(score)}
            {row?.current?.threshold != null ? <span className="text-muted-foreground">, threshold {row.current.threshold}</span> : null}
          </span>
        ) : null}
      </div>
      {row ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {row.status === "withdrawn" ? (
            <StageStatusBadge status="withdrawn" />
          ) : row.current ? (
            <>
              <StageBadge type={row.current.node_type} short />
              <StageStatusBadge status={row.current.status} />
              {mine ? <span className="text-xs text-warning-foreground">Waiting on you</span> : null}
            </>
          ) : null}
        </div>
      ) : null}
      {person.note && (!row || addsToRow(person.note)) ? <p className="text-sm text-muted-foreground">{person.note}</p> : null}
      {row && step ? (
        <>
          <Button type="button" variant="ghost" size="sm" className="-ml-2 self-start text-muted-foreground" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {WHY[step]}
            <ChevronDown className={cn("transition-transform", open && "rotate-180")} aria-hidden />
          </Button>
          {open ? <Why row={row} step={step} /> : null}
        </>
      ) : null}
    </li>
  );
}

const FIRST = 5;

/** The people an answer names, as rows with where they stand now, the reasons behind a score, and a way to
 *  pick them all in the candidates table. */
export function CandidateRows({ listingId, people, board, why }: {
  listingId: string;
  people: Mention[];
  board?: Schemas["Board"];
  /** The question asked why: open the reasons straight away. */
  why: boolean;
}) {
  const [all, setAll] = useState(false);
  const rows = new Map(board?.rows.map((r) => [r.application_id, r]));
  const pickable = board?.closure ? [] : people.filter((p) => {
    const row = rows.get(p.id);
    return !!row && decidable(row).stop;
  });
  return (
    <div className="flex w-full flex-col gap-2">
      <ul className="divide-y rounded-lg border bg-card">
        {(all ? people : people.slice(0, FIRST)).map((p) => (
          <CandidateRow key={p.id} listingId={listingId} person={p} row={rows.get(p.id)} why={why && people.length === 1} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {people.length > FIRST && !all ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => setAll(true)}>
            Show all {people.length}
          </Button>
        ) : null}
        {pickable.length > 1 ? (
          <Button asChild size="sm" variant="outline">
            <Link to="/listings/$listingId/candidates" params={{ listingId }} search={{ select: pickable.map((p) => p.id).join(",") }}>
              Select these {pickable.length} in the table
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
