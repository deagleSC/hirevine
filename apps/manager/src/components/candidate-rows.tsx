import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

import { EvidenceLine } from "@hirevine/ui/blocks/evidence-line";
import { StageBadge, StageStatusBadge } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";
import { useDebounced } from "@hirevine/web-core/pages";

import { addsToRow, type Mention } from "../lib/answers";
import { usePeople } from "../lib/candidates";
import { decidable } from "../lib/decisions";
import type { Row } from "../lib/queue";
import { scoredStep, telling, useReasons, type ReasonStep } from "../lib/reasons";

const WHY: Record<ReasonStep, string> = {
  ai_interview: "View interview score details",
  take_home: "View take-home score details",
  resume_analysis: "View resume score details",
};

function Why({ row, step }: { row: Row; step: ReasonStep }) {
  const { reasons, error } = useReasons(row.application_id, step);
  if (error) return <p className="text-sm text-muted-foreground">Unable to load the score details. Open the candidate to view them.</p>;
  if (!reasons) return <Skeleton className="h-16" />;
  if (!reasons.length) return <p className="text-sm text-muted-foreground">No written rationale is available for this score.</p>;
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
              {mine ? <span className="text-xs font-medium text-warning-foreground">Awaiting your decision</span> : null}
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
export function CandidateRows({ listingId, people, closed, why }: {
  listingId: string;
  people: Mention[];
  /** The listing is closed: nobody can be moved, so there is nobody to pick. */
  closed: boolean;
  /** The question asked why: open the reasons straight away. */
  why: boolean;
}) {
  const [all, setAll] = useState(false);
  // The answer arrives a name at a time: ask once it pauses, not for each one.
  const named = useDebounced(people.map((p) => p.id).join());
  const rows = new Map(usePeople(listingId, named.split(",")).data?.map((r) => [r.application_id, r]));
  const pickable = closed ? [] : people.filter((p) => {
    const row = rows.get(p.id);
    return !!row && decidable(row).stop;
  });
  return (
    <div className="flex w-full flex-col gap-2">
      <ul className="rows">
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
