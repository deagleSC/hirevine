import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Ban, ChartColumn, ChevronRight, ChevronsRight, Flag, Sparkles, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { StageBadge, StageStatusBadge, STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { CloseListingButton, StopWaitingButton } from "../components/close-listing";
import { DecisionDialog, type Action } from "../components/decision-dialog";
import { useBoard } from "../lib/board";
import { dateTime, lpa, NOTICE, shortDate } from "../lib/format";
import { decidable } from "../lib/decisions";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

type Row = Schemas["BoardRow"];

const ORDER: StageType[] = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"];

function Recommendation({ row }: { row: Row }) {
  const r = row.current;
  if (!r || r.status !== "scored" || !r.recommendation) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge variant={r.recommendation === "advance" ? "success" : "warning"}>
        <Sparkles aria-hidden /> {r.recommendation === "advance" ? "Advance" : "Don't advance"}
      </Badge>
      {r.score != null && r.threshold != null ? (
        <span className="text-xs tabular-nums text-muted-foreground">
          {Math.round(r.score)}, threshold {r.threshold}
        </span>
      ) : null}
    </span>
  );
}

function Score({ row }: { row: Row }) {
  if (row.resume_score == null) return <span className="text-muted-foreground">–</span>;
  return <span className="tabular-nums">{Math.round(row.resume_score)}</span>;
}

/** The candidate board for one listing: everyone who applied, where they are, their resume score and the
 *  AI's recommendation. Managers advance or stop people here; the AI never stops anyone on its own. */
export function CandidatesPage({ listingId, select }: {
  listingId: string;
  /** People to start with selected: the assistant's "Select these in the table". */
  select?: string;
}) {
  const navigate = useNavigate();
  const listing = useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const board = useBoard(listingId);
  const [stage, setStage] = useState<StageType | "all">("all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(select?.split(",")));
  const [confirm, setConfirm] = useState<{ action: Action; all: boolean } | null>(null);
  const [result, setResult] = useState<Schemas["StageDecisionResult"] | null>(null);

  const rows = useMemo(() => {
    const all = board.data?.rows ?? [];
    return stage === "all" ? all : all.filter((r) => r.status === "active" && r.current?.node_type === stage);
  }, [board.data, stage]);
  const closure = board.data?.closure ?? null;
  // Once the listing closes nobody moves to a new stage: the board is read-only.
  const recommended = closure
    ? []
    : (board.data?.rows ?? []).filter(
        (r) => r.status === "active" && r.current?.status === "scored" && r.current.recommendation === "advance",
      );
  // Only people waiting on a decision can be picked: nobody mid-stage, at the outcome or withdrawn.
  const selectable = closure ? [] : rows.filter((r) => decidable(r).stop);
  const picked = selectable.filter((r) => selected.has(r.application_id));
  const advanceable = picked.filter((r) => decidable(r).advance);

  const open = (id: string) =>
    void navigate({ to: "/listings/$listingId/candidates/$applicationId", params: { listingId, applicationId: id } });

  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  useEffect(() => {
    if (!select) return;
    setStage("all");
    setSelected(new Set(select.split(",")));
    // Taken: a reload or the back button shouldn't bring the selection back.
    void navigate({ to: "/listings/$listingId/candidates", params: { listingId }, search: {}, replace: true });
  }, [select, listingId, navigate]);
  const allOn = selectable.length > 0 && selectable.every((r) => selected.has(r.application_id));

  const targets = confirm?.action === "advance" ? advanceable : picked;

  const counts = board.data?.counts ?? {};
  const title = listing.data?.title || "Candidates";
  const n = confirm?.all ? recommended.length : targets.length;

  return (
    <ManagerShell
      title="Candidates"
      tabTitle={`Candidates: ${title}`}
      crumbs={[{ title: "Listings", href: "/" }, { title, href: `/listings/${listingId}` }]}
      assistant={listingId}
      pinActions
      actions={
        <>
          {board.data?.rows.length ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/listings/$listingId/analytics" params={{ listingId }}>
                <ChartColumn aria-hidden /> Analytics
              </Link>
            </Button>
          ) : null}
          {board.data?.rows.length ? (
            <Button asChild size="sm" variant="outline">
              <Link to="/listings/$listingId/outcome" params={{ listingId }}>
                <Flag aria-hidden /> Outcome
              </Link>
            </Button>
          ) : null}
          {listing.data?.status === "published" ? <CloseListingButton listingId={listingId} title={listing.data.title} /> : null}
          {closure && closure.mode === "wait" && !closure.settled_at ? <StopWaitingButton listingId={listingId} /> : null}
          {recommended.length ? (
            <Button size="sm" onClick={() => setConfirm({ action: "advance", all: true })}>
              <ChevronsRight aria-hidden />
              Advance {recommended.length} recommended
            </Button>
          ) : null}
        </>
      }
    >
      <div className="@container flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground">
            Scores come from the pipeline's rubric. You decide who moves on; nobody is stopped without you.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by stage">
          <Button size="sm" variant={stage === "all" ? "selected" : "ghost"} aria-pressed={stage === "all"} onClick={() => setStage("all")}>
            All <span className="tabular-nums opacity-80">{board.data?.rows.length ?? 0}</span>
          </Button>
          {ORDER.filter((t) => counts[t]).map((t) => {
            const S = STAGES[t];
            return (
              <Button key={t} size="sm" variant={stage === t ? "selected" : "ghost"} aria-pressed={stage === t} onClick={() => setStage(t)}>
                <S.icon aria-hidden />
                {S.short} <span className="tabular-nums opacity-80">{counts[t]}</span>
              </Button>
            );
          })}
        </div>

        {closure ? (
          <Note tone="info" title={`Closed ${dateTime(closure.closed_at)}`}>
            {closure.settled_at ? (
              <>
                Every stage has ended and the scores are frozen.{" "}
                <Link to="/listings/$listingId/outcome" params={{ listingId }} className="font-medium text-link hover:opacity-80">
                  Review the outcome
                </Link>
              </>
            ) : (
              <>
                {closure.open_runs} {closure.open_runs === 1 ? "stage is" : "stages are"} still under way
                {closure.mode === "wait" && closure.cutoff_at ? `; candidates can finish until ${dateTime(closure.cutoff_at)}` : ""}. Nobody
                moves to a new stage. Scores freeze when the last one ends.
              </>
            )}
          </Note>
        ) : null}
        {result?.skipped.length ? (
          <Note tone="warning" title={`${result.skipped.length} not moved`}>
            <ul className="list-disc pl-4">
              {result.skipped.map((s) => {
                const r = board.data?.rows.find((x) => x.application_id === s.application_id);
                return (
                  <li key={s.application_id}>
                    {r?.candidate_name ?? "A candidate"}: {s.reason}
                  </li>
                );
              })}
            </ul>
          </Note>
        ) : null}
        {board.error ? <Note tone="danger" title={errorMessage(board.error)} /> : null}

        {picked.length ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2" role="toolbar" aria-label="Selected candidates">
            <span className="text-sm font-medium">{picked.length} selected</span>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirm({ action: "stop", all: false })}>
                <Ban aria-hidden /> Stop
              </Button>
              {advanceable.length ? (
                <Button size="sm" onClick={() => setConfirm({ action: "advance", all: false })}>
                  <ChevronsRight aria-hidden /> Advance{advanceable.length < picked.length ? ` ${advanceable.length} scored` : ""}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {board.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading candidates">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : board.data && board.data.rows.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Users aria-hidden />
              </EmptyMedia>
              <EmptyTitle>No applications yet</EmptyTitle>
              <EmptyDescription>
                When candidates apply from the job board, they show up here with their resume analysis as soon as it's done.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : rows.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Select all"
                    checked={allOn}
                    disabled={!selectable.length}
                    onCheckedChange={(v) => setSelected(v ? new Set(selectable.map((r) => r.application_id)) : new Set())}
                  />
                </TableHead>
                <TableHead>Candidate</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Resume</TableHead>
                <TableHead>AI recommends</TableHead>
                <TableHead className="hidden @4xl:table-cell">CTC (LPA)</TableHead>
                <TableHead className="hidden @4xl:table-cell">Notice</TableHead>
                <TableHead className="hidden @2xl:table-cell">Applied</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow
                  key={r.application_id}
                  data-state={selected.has(r.application_id) ? "selected" : undefined}
                  className="cursor-pointer"
                  onClick={() => open(r.application_id)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${r.candidate_name}`}
                      checked={selected.has(r.application_id)}
                      onCheckedChange={(v) => toggle(r.application_id, v === true)}
                      disabled={!decidable(r).stop || !!closure}
                    />
                  </TableCell>
                  <TableCell>
                    {/* The row opens the candidate; this link is the keyboard and screen-reader way in. */}
                    <Link
                      to="/listings/$listingId/candidates/$applicationId"
                      params={{ listingId, applicationId: r.application_id }}
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col items-start rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <span className="font-medium">{r.candidate_name}</span>
                      <span className="text-xs text-muted-foreground">{r.candidate_email}</span>
                    </Link>
                  </TableCell>
                  <TableCell>{r.current ? <StageBadge type={r.current.node_type} short /> : null}</TableCell>
                  <TableCell>
                    {r.status === "withdrawn" ? <StageStatusBadge status="withdrawn" /> : r.current ? <StageStatusBadge status={r.current.status} /> : null}
                    {r.current?.overridden_at ? (
                      <Badge variant="outline" className="ml-1">
                        Changed
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right">
                    <Score row={r} />
                  </TableCell>
                  <TableCell>
                    <Recommendation row={r} />
                  </TableCell>
                  <TableCell className="hidden tabular-nums @4xl:table-cell">
                    {lpa(r.fields.current_ctc_lpa)} → {lpa(r.fields.expected_ctc_lpa)}
                  </TableCell>
                  <TableCell className="hidden @4xl:table-cell">{NOTICE(r.fields.notice_period_days)}</TableCell>
                  <TableCell className="hidden text-muted-foreground @2xl:table-cell">{shortDate(r.applied_at)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    <ChevronRight className="size-4" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody is at this stage.</p>
        )}
      </div>

      <DecisionDialog
        listingId={listingId}
        decision={confirm ? { ...confirm, ids: targets.map((r) => r.application_id) } : null}
        count={n}
        onClose={() => setConfirm(null)}
        onDone={(res) => {
          setResult(res);
          setSelected(new Set());
          setConfirm(null);
        }}
      />
    </ManagerShell>
  );
}
