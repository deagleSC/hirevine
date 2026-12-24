import { Link, useNavigate } from "@tanstack/react-router";
import { Ban, ChevronRight, ChevronsRight, Search, Sparkles, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { StageBadge, StageStatusBadge, STAGES } from "@hirevine/ui/blocks/stage-badge";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { errorMessage } from "@hirevine/web-core";

import { StopWaitingButton } from "../components/close-listing";
import { DecisionDialog, type Decision, type DecisionResult } from "../components/decision-dialog";
import { ListingShell } from "../components/listing-shell";
import { ReplyDate } from "../components/reply-date";
import { useBoard } from "../lib/board";
import { useOverview } from "../lib/overview";
import { dateTime, lpa, NOTICE, shortDate } from "../lib/format";
import { decidable } from "../lib/decisions";
import { inFilter, matches, SORTS, sortRows, STAGE_ORDER, waiting, type Filter, type Row, type Sort } from "../lib/queue";

const PAGE = 25;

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

export type CandidatesSearch = { q?: string; show?: Filter; sort?: Sort };

/** The candidate board for one listing: everyone who applied, where they are, their resume score and the
 *  AI's recommendation, whoever waits on the manager first. Managers advance or stop people here; the AI never
 *  stops anyone on its own. The search, filter and order are in the address, so going back keeps them. */
export function CandidatesPage({ listingId, select, q = "", show = "all", sort = "waiting" }: CandidatesSearch & {
  listingId: string;
  /** People to start with selected: the assistant's "Select these in the table". */
  select?: string;
}) {
  const navigate = useNavigate();
  const board = useBoard(listingId);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(select?.split(",")));
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [result, setResult] = useState<DecisionResult | null>(null);

  const all = useMemo(() => board.data?.rows ?? [], [board.data]);
  const closure = board.data?.closure ?? null;
  const closed = !!closure;
  const released = useOverview().data?.some((l) => l.listing_id === listingId && !!closure?.settled_at && l.to_release === 0) ?? false;
  const rows = useMemo(
    () => sortRows(all.filter((r) => inFilter(r, show, closed) && matches(r, q)), sort, closed),
    [all, show, q, sort, closed],
  );
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const at = Math.min(page, pages);
  const shown = rows.slice((at - 1) * PAGE, at * PAGE);
  // Only people waiting on a decision can be picked: nobody mid-stage, at the outcome or withdrawn. The pick
  // holds across searches and pages; the dialog names everyone in it.
  const selectable = rows.filter((r) => waiting(r, closed));
  const waitingCount = all.filter((r) => waiting(r, closed)).length;
  const picked = sortRows(all.filter((r) => selected.has(r.application_id) && waiting(r, closed)), "waiting", closed);
  const advanceable = picked.filter((r) => decidable(r).advance);
  const recommended = sortRows(
    all.filter((r) => waiting(r, closed) && r.current?.status === "scored" && r.current.recommendation === "advance"),
    "waiting", closed,
  );
  const allOn = selectable.length > 0 && selectable.every((r) => selected.has(r.application_id));

  const look = (change: CandidatesSearch) => {
    setPage(1);
    const next = { q, show, sort, ...change };
    void navigate({
      to: "/listings/$listingId/candidates",
      params: { listingId },
      search: {
        ...(next.q ? { q: next.q } : {}),
        ...(next.show !== "all" ? { show: next.show } : {}),
        ...(next.sort !== "waiting" ? { sort: next.sort } : {}),
      },
      replace: true,
    });
  };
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
    setSelected(new Set(select.split(",")));
    // Taken: a reload or the back button shouldn't bring the selection back.
    void navigate({ to: "/listings/$listingId/candidates", params: { listingId }, search: {}, replace: true });
  }, [select, listingId, navigate]);

  const counts = board.data?.counts ?? {};
  const filters: { id: Filter; label: string; n: number; icon?: typeof Users }[] = [
    { id: "all", label: "All", n: all.length },
    ...(waitingCount || show === "waiting" ? [{ id: "waiting" as const, label: "Waiting on you", n: waitingCount }] : []),
    ...STAGE_ORDER.filter((t) => counts[t] || show === t).map((t) => ({ id: t, label: STAGES[t].short, n: counts[t] ?? 0, icon: STAGES[t].icon })),
  ];

  return (
    <ListingShell
      listingId={listingId}
      tab="candidates"
      assistant
      actions={
        closure && closure.mode === "wait" && !closure.settled_at ? (
          <StopWaitingButton listingId={listingId} />
        ) : recommended.length && !picked.length ? (
          <Button size="sm" onClick={() => setDecision({ action: "advance", people: recommended })}>
            <ChevronsRight aria-hidden />
            Advance {recommended.length} recommended
          </Button>
        ) : null
      }
    >
      <div className="@container flex flex-col gap-6">
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground">
            Scores come from the pipeline's rubric. You decide who moves on; nobody is stopped without you.
          </p>
          {all.length && !released ? <ReplyDate listingId={listingId} replyBy={board.data?.reply_by ?? null} /> : null}
        </div>

        {all.length ? (
          <div className="flex flex-col gap-3">
            <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0" role="group" aria-label="Filter candidates">
              {filters.map((f) => (
                <Button key={f.id} size="sm" className="shrink-0" variant={show === f.id ? "selected" : "ghost"} aria-pressed={show === f.id} onClick={() => look({ show: f.id })}>
                  {f.icon ? <f.icon aria-hidden /> : null}
                  {f.label} <span className="tabular-nums opacity-80">{f.n}</span>
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <InputGroup className="w-full sm:max-w-80">
                <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
                <InputGroupInput type="search" aria-label="Search candidates" placeholder="Name, email or city" value={q} onChange={(e) => look({ q: e.target.value })} />
              </InputGroup>
              <Select value={sort} onValueChange={(v) => look({ sort: v as Sort })}>
                <SelectTrigger aria-label="Sort candidates" className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(SORTS).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}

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
                const r = all.find((x) => x.application_id === s.application_id);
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
          <div className="flex flex-wrap items-center gap-2 sticky top-0 z-10 rounded-lg border bg-muted px-3 py-2" role="toolbar" aria-label="Selected candidates">
            <span className="text-sm font-medium tabular-nums">{picked.length} selected</span>
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setDecision({ action: "stop", people: picked })}>
                <Ban aria-hidden /> Stop
              </Button>
              {advanceable.length ? (
                <Button size="sm" onClick={() => setDecision({ action: "advance", people: advanceable })}>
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
          <div className="flex flex-col gap-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={`Select all ${selectable.length} waiting on you`}
                    checked={allOn}
                    disabled={!selectable.length}
                    onCheckedChange={(v) => setSelected(v ? new Set([...selected, ...selectable.map((r) => r.application_id)]) : new Set())}
                  />
                </TableHead>
                <TableHead>Candidate</TableHead>
                <TableHead className="hidden @2xl:table-cell">Stage</TableHead>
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
              {shown.map((r) => (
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
                      disabled={!waiting(r, closed)}
                    />
                  </TableCell>
                  <TableCell className="@max-2xl:whitespace-normal">
                    {/* The row opens the candidate; this link is the keyboard and screen-reader way in. */}
                    <Link
                      to="/listings/$listingId/candidates/$applicationId"
                      params={{ listingId, applicationId: r.application_id }}
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col items-start rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <span className="font-medium">{r.candidate_name}</span>
                      <span className="hidden text-xs text-muted-foreground @2xl:inline">{r.candidate_email}</span>
                      {r.current ? <span className="@2xl:hidden"><StageBadge type={r.current.node_type} short /></span> : null}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden @2xl:table-cell">{r.current ? <StageBadge type={r.current.node_type} short /> : null}</TableCell>
                  <TableCell>
                    {r.status === "withdrawn" ? <StageStatusBadge status="withdrawn" /> : r.current ? <StageStatusBadge status={r.current.status} /> : null}
                    {waiting(r, closed) ? (
                      <span className="mt-0.5 block text-xs text-foreground">
                        Waiting on you{r.current?.scored_at ? <>, <TimeAgo at={r.current.scored_at} /></> : null}
                      </span>
                    ) : null}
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
          <TablePager page={at} pages={pages} onPage={setPage}>
            {(at - 1) * PAGE + 1} to {Math.min(at * PAGE, rows.length)} of {rows.length}
          </TablePager>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">
              {q ? `Nobody matches "${q}"${show === "all" ? "" : " in this group"}.` : show === "waiting" ? "Nobody is waiting on you." : "Nobody is at this stage."}
            </p>
            <Button size="sm" variant="outline" onClick={() => look({ q: "", show: "all" })}>Show everyone</Button>
          </div>
        )}
      </div>

      <DecisionDialog
        listingId={listingId}
        decision={decision}
        onClose={() => setDecision(null)}
        onDone={(res) => {
          setResult(res);
          setSelected(new Set());
          setDecision(null);
        }}
      />
    </ListingShell>
  );
}
