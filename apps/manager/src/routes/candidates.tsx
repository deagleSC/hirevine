import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Ban, ChevronRight, ChevronsRight, Download, Search, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { PersonAvatar } from "@hirevine/ui/blocks/person-avatar";
import { StageBadge, StageStatusBadge, STAGES } from "@hirevine/ui/blocks/stage-badge";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Empty, EmptyArt, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap, unwrapNumbered } from "@hirevine/web-core";
import { useDebounced, usePageParam } from "@hirevine/web-core/pages";

import { api } from "../api";
import { StopWaitingButton } from "../components/close-listing";
import { DecisionDialog, type Decision, type DecisionResult } from "../components/decision-dialog";
import { ExportDialog, ExportReady, type ExportScope } from "../components/export-dialog";
import { ListingShell } from "../components/listing-shell";
import { ReplyDate } from "../components/reply-date";
import { loadQueue, useCandidates, useSummary } from "../lib/candidates";
import { useListing } from "../lib/listing";
import { useOverview } from "../lib/overview";
import { dateTime, lpa, NOTICE, shortDate } from "../lib/format";
import { byStanding, SORTS, STAGE_ORDER, waiting, type Filter, type Person, type Row, type Sort } from "../lib/queue";

function Recommendation({ row }: { row: Row }) {
  const r = row.current;
  if (!r || r.status !== "scored" || !r.recommendation) return <span className="text-muted-foreground">–</span>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <Badge variant={r.recommendation === "advance" ? "success" : "warning"}>
        <Sparkles aria-hidden /> {r.recommendation === "advance" ? "Advance" : "Do not advance"}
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
  return <span className="tabular-nums"><span className="font-medium">{Math.round(row.resume_score)}</span><span className="text-muted-foreground"> / 100</span></span>;
}

export type CandidatesSearch = { q?: string; show?: Filter; sort?: Sort };

const people = (n: number) => `${n} candidate${n === 1 ? "" : "s"}`;

/** What can be done with the people picked: a bar over the table, or at the foot of a phone's screen. */
function SelectionBar({ picked, advanceable, onClear, onDecide, foot }: {
  picked: Person[];
  advanceable: Person[];
  onClear: () => void;
  onDecide: (d: Decision) => void;
  foot?: boolean;
}) {
  const recommended = picked.filter((p) => p.current?.recommendation === "advance").length;
  return (
    <div role="toolbar" aria-label="Selected candidates"
      className={cn("flex shrink-0 flex-wrap items-center gap-2 bg-secondary text-secondary-foreground", foot ? "border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" : "rounded-lg px-3 py-2")}>
      <span className="text-sm font-semibold tabular-nums">{picked.length} selected</span>
      {recommended && !foot ? (
        <span className="text-sm opacity-80">{recommended === picked.length ? (recommended === 1 ? "Recommended to advance." : `All ${recommended} are recommended to advance.`) : `${recommended} recommended to advance.`}</span>
      ) : null}
      <Button size="sm" variant="ghost" className={cn(foot && "ml-auto")} onClick={onClear}>Clear</Button>
      <div className={cn("flex gap-2", foot ? "w-full *:h-11 *:flex-1" : "ml-auto")}>
        <Button size="sm" variant="outline" onClick={() => onDecide({ action: "stop", people: picked })}>
          <Ban aria-hidden /> Stop
        </Button>
        {advanceable.length ? (
          <Button size="sm" onClick={() => onDecide({ action: "advance", people: advanceable })}>
            <ChevronsRight aria-hidden /> Advance {advanceable.length}{advanceable.length < picked.length ? " scored" : ""}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** The candidate board for one listing: everyone who applied, where they are, their resume score and the
 *  AI's recommendation, whoever waits on the manager first. Managers advance or stop people here; the AI never
 *  stops anyone on its own. The search, filter and order are in the address, so going back keeps them. */
export function CandidatesPage({ listingId, select, exported, q = "", show = "all", sort = "waiting" }: CandidatesSearch & {
  listingId: string;
  /** People to start with selected: the assistant's "Select these in the table". */
  select?: string;
  /** A finished export to download: where its notification leads. */
  exported?: string;
}) {
  const phone = useIsMobile();
  const navigate = useNavigate();
  const summary = useSummary(listingId);
  // `look` leaves the page out of the address, so a new search or filter starts at the first.
  const [page, setPage] = usePageParam();
  const search = useDebounced(q.trim());
  const table = useCandidates(listingId, { show, q: search, sort, page });
  // Who is picked, by ID. It holds across searches and pages; the dialog names everyone in it.
  const [picks, setPicks] = useState<Map<string, Person>>(new Map());
  // The filter and search "select all" was last used on: its box stays ticked while that is what's shown.
  const [allOf, setAllOf] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const [result, setResult] = useState<(DecisionResult & { people: Person[] }) | null>(null);

  const listing = useListing(listingId).data;
  const usage = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) }).data;
  const cap = usage?.listings.find((l) => l.listing_id === listingId)?.cap ?? usage?.applicant_cap;
  const report = useQuery({
    queryKey: ["analytics", "listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/analytics/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  }).data;
  const resume = report?.nodes.find((n) => n.node_type === "resume_analysis");
  const interview = report?.nodes.find((n) => n.node_type === "ai_interview");
  const total = summary.data?.total ?? 0;
  const closure = summary.data?.closure ?? null;
  const closed = !!closure;
  const mine = useOverview().data?.find((l) => l.listing_id === listingId);
  const released = !!mine && !!closure?.settled_at && mine.to_release === 0;
  const t = table.data;
  const shown = t?.items ?? [];
  // Only people waiting on a decision can be picked: nobody mid-stage, at the outcome or withdrawn.
  const here = shown.filter((r) => waiting(r, closed));
  const selectable = closed ? 0 : t?.waiting ?? 0;
  const waitingCount = summary.data?.waiting ?? 0;
  // Someone moved meanwhile, by a teammate or in another tab, is no longer picked.
  const moved = new Set(shown.filter((r) => !waiting(r, closed)).map((r) => r.application_id));
  const picked = closed ? [] : [...picks.values()].filter((p) => !moved.has(p.application_id)).sort(byStanding);
  const advanceable = picked.filter((p) => p.current?.status === "scored");
  const recommended = summary.data?.recommended ?? 0;
  const view = `${show} ${search}`;
  const allOn = here.every((r) => picks.has(r.application_id)) && selectable > 0 && (here.length === selectable || allOf === view);

  const pick = useMutation({
    mutationFn: async ({ only, ...narrow }: { show?: Filter; q?: string; only?: string[] }) => {
      const queue = await loadQueue(listingId, narrow);
      return only ? queue.filter((p) => only.includes(p.application_id)) : queue;
    },
    onSuccess: (people, { only, show, q }) => {
      setPicks((s) => new Map([...s, ...people.map((p) => [p.application_id, p] as const)]));
      if (!only) setAllOf(`${show} ${q}`);
    },
  });
  const advanceRecommended = useMutation({
    mutationFn: () => loadQueue(listingId),
    onSuccess: (queue) => {
      const people = queue.filter((p) => p.current.status === "scored" && p.current.recommendation === "advance");
      if (people.length) setDecision({ action: "advance", people });
    },
  });
  const clear = () => {
    setPicks(new Map());
    setAllOf(null);
  };

  const look = (change: CandidatesSearch) => {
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
  const toggle = (row: Row, on: boolean) => {
    if (!on) setAllOf(null);
    setPicks((s) => {
      const n = new Map(s);
      if (on) n.set(row.application_id, row);
      else n.delete(row.application_id);
      return n;
    });
  };
  const { mutate: pickPeople } = pick;
  useEffect(() => {
    if (!select) return;
    pickPeople({ only: select.split(",") });
    // Taken: a reload or the back button shouldn't bring the selection back.
    void navigate({ to: "/listings/$listingId/candidates", params: { listingId }, search: {}, replace: true });
  }, [select, listingId, navigate, pickPeople]);

  const error = summary.error ?? table.error ?? pick.error ?? advanceRecommended.error;
  const counts = summary.data?.counts ?? {};
  const filters = [
    { value: "all" as Filter, label: "All", count: total },
    ...(waitingCount || show === "waiting" ? [{ value: "waiting" as Filter, label: "Awaiting your decision", count: waitingCount }] : []),
    ...STAGE_ORDER.filter((t) => counts[t] || show === t).map((t) => ({ value: t as Filter, label: STAGES[t].short, count: counts[t] ?? 0 })),
  ];
  const startExport = () => {
    const group = show === "all" ? "" : ` in ${filters.find((f) => f.value === show)?.label}`;
    const narrowed = show !== "all" || !!search;
    setExporting(picked.length
      ? { about: `${picked.length} selected.`, count: picked.length, ids: async () => picked.map((p) => p.application_id) }
      : {
          about: narrowed ? `${people(t?.total ?? 0)}${group}${search ? ` matching "${search}"` : ""}.` : `Everyone who applied: ${people(total)}. Select people in the table to export only them.`,
          count: narrowed ? t?.total ?? 0 : total,
          ids: async () =>
            (await unwrapNumbered((query) => api.GET("/v1/application/listings/{listing_id}/candidates", { params: { path: { listing_id: listingId }, query: { ...query, show, q: search } } })))
              .map((r) => r.application_id),
        });
  };
  const bar = picked.length ? { picked, advanceable, onClear: clear, onDecide: setDecision } : null;

  return (
    <ListingShell
      listingId={listingId}
      tab="candidates"
      assistant={listingId}
      full="tall"
      about={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span>{[listing?.location, cap ? `${total} of ${cap} applicants` : people(total)].filter(Boolean).join(" · ")}</span>
          {total && !released ? <ReplyDate listingId={listingId} replyBy={summary.data?.reply_by ?? null} /> : null}
        </div>
      }
      headActions={
        closure && closure.mode === "wait" && !closure.settled_at ? (
          <StopWaitingButton listingId={listingId} />
        ) : recommended && !picked.length ? (
          <Button disabled={advanceRecommended.isPending} onClick={() => advanceRecommended.mutate()}>
            <ChevronsRight aria-hidden />
            Advance {recommended} recommended
          </Button>
        ) : null
      }
      foot={phone && bar ? <SelectionBar foot {...bar} /> : null}
    >
      {exported ? <ExportReady exportId={exported} onDismiss={() => look({})} /> : null}
      {total ? (
        <FigureStrip compact>
          <StatCard label="Waiting for you" value={waitingCount} hint={recommended ? `Recommended to advance: ${recommended}` : waitingCount ? "None recommended to advance" : "No pending decisions"} />
          <StatCard label="Median resume score" value={resume?.median_score == null ? "–" : Math.round(resume.median_score)} hint={resume ? `Across ${people(resume.scored)} scored` : "No scores yet"} />
          <StatCard label="Stages in progress" value={mine?.in_progress ?? "–"} hint="Candidates with a stage to complete" />
          <StatCard label="Interviews completed" value={interview?.completed ?? 0} hint={interview?.reached ? `Invited: ${interview.reached}` : "Nobody invited yet"} />
        </FigureStrip>
      ) : null}

      {closure ? (
        <Note tone="info" title={`Closed ${dateTime(closure.closed_at)}`}>
          {closure.settled_at ? (
            <>
              All stages have ended and scores are final.{" "}
              <Link to="/listings/$listingId/outcome" params={{ listingId }} className="font-medium text-link hover:opacity-80">
                Review the outcome
              </Link>
            </>
          ) : (
            <>
              {closure.open_runs} {closure.open_runs === 1 ? "stage is" : "stages are"} in progress
              {closure.mode === "wait" && closure.cutoff_at ? `; candidates can finish until ${dateTime(closure.cutoff_at)}` : ""}. No candidate moves to a new stage. Scores are finalised when the last stage ends.
            </>
          )}
        </Note>
      ) : null}
      {result?.skipped.length ? (
        <Note tone="warning" title={`${result.skipped.length} not updated`}>
          <ul className="list-disc pl-4">
            {result.skipped.map((s) => {
              const r = result.people.find((x) => x.application_id === s.application_id);
              return (
                <li key={s.application_id}>
                  {r?.candidate_name ?? "A candidate"}: {s.reason}
                </li>
              );
            })}
          </ul>
        </Note>
      ) : null}
      {error ? <Note tone="destructive" title={errorMessage(error)} /> : null}

      {total ? (
        <>
          <Toggle grow label="Filter candidates" value={show} options={filters} onChange={(v) => look({ show: v })} />
          <div className="flex flex-wrap items-center gap-2">
            <InputGroup className="min-w-48 flex-1 sm:max-w-80">
              <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
              <InputGroupInput type="search" aria-label="Search candidates" placeholder="Name, email or city" value={q} onChange={(e) => look({ q: e.target.value })} />
            </InputGroup>
            <Select value={sort} onValueChange={(v) => look({ sort: v as Sort })}>
              <SelectTrigger aria-label="Sort candidates" className="ml-auto max-sm:w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(SORTS).map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button variant="outline" className="max-sm:size-9 max-sm:px-0" onClick={startExport}>
              <Download aria-hidden /> <span className="max-sm:sr-only">Export</span>
            </Button>
          </div>
        </>
      ) : null}
      {!phone && bar ? <SelectionBar {...bar} /> : null}

        {summary.isPending || table.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading candidates">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : summary.data?.total === 0 ? (
          <Empty>
            <EmptyArt kind="candidates" />
            <EmptyHeader>
              <EmptyTitle>No applications yet</EmptyTitle>
              <EmptyDescription>
                Candidates who apply through the job board appear here once their resume has been analysed.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : t && shown.length ? (
          <TableCard className="@container">
          <Table fill>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label={`Select all ${selectable} awaiting your decision`}
                    checked={allOn}
                    disabled={!selectable || pick.isPending}
                    onCheckedChange={(v) => (v ? pick.mutate({ show, q: search }) : clear())}
                  />
                </TableHead>
                <TableHead>Candidate</TableHead>
                <TableHead className="hidden @2xl:table-cell">Stage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Resume score</TableHead>
                <TableHead>AI recommendation</TableHead>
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
                  data-state={picks.has(r.application_id) ? "selected" : undefined}
                  className="cursor-pointer"
                  onClick={() => open(r.application_id)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      aria-label={`Select ${r.candidate_name}`}
                      checked={picks.has(r.application_id)}
                      onCheckedChange={(v) => toggle(r, v === true)}
                      disabled={!waiting(r, closed)}
                    />
                  </TableCell>
                  <TableCell className="@max-2xl:whitespace-normal">
                    {/* The row opens the candidate; this link is the keyboard and screen-reader way in. */}
                    <Link
                      to="/listings/$listingId/candidates/$applicationId"
                      params={{ listingId, applicationId: r.application_id }}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-3 rounded-sm text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      <PersonAvatar name={r.candidate_name} className="@max-xl:hidden" />
                      <span className="flex flex-col items-start">
                        <span className="font-medium">{r.candidate_name}</span>
                        <span className="hidden text-xs text-muted-foreground @2xl:inline">{r.candidate_email}</span>
                        {r.current ? <span className="@2xl:hidden"><StageBadge type={r.current.node_type} short /></span> : null}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden @2xl:table-cell">{r.current ? <StageBadge type={r.current.node_type} short /> : null}</TableCell>
                  <TableCell>
                    {r.status === "withdrawn" ? <StageStatusBadge status="withdrawn" /> : r.current ? <StageStatusBadge status={r.current.status} /> : null}
                    {waiting(r, closed) ? (
                      <span className="mt-0.5 block text-xs font-medium text-warning-foreground">
                        Awaiting your decision{r.current?.scored_at ? <>, <TimeAgo at={r.current.scored_at} /></> : null}
                      </span>
                    ) : null}
                    {r.current?.overridden_at ? (
                      <Badge variant="outline" className="ml-1">
                        Adjusted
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
          </TableCard>
        ) : t ? (
          <Empty>
            <EmptyArt kind="search" />
            <EmptyHeader><EmptyTitle>
              {search ? `No candidates match "${search}"${show === "all" ? "" : " in this group"}.` : show === "waiting" ? "No candidates are awaiting your decision." : "No candidates are at this stage."}
            </EmptyTitle></EmptyHeader>
            <EmptyContent><Button size="sm" variant="outline" onClick={() => look({ q: "", show: "all" })}>Show all candidates</Button></EmptyContent>
          </Empty>
        ) : null}
        {t && shown.length ? <TablePager page={t.page} pageSize={t.page_size} total={t.total} onPage={setPage} label="Pages of candidates">, {SORTS[sort].charAt(0).toLowerCase() + SORTS[sort].slice(1)}</TablePager> : null}

      <ExportDialog listingId={listingId} scope={exporting} onClose={() => setExporting(null)} />

      <DecisionDialog
        listingId={listingId}
        decision={decision}
        onClose={() => setDecision(null)}
        onDone={(res) => {
          setResult({ ...res, people: decision?.people ?? [] });
          clear();
          setDecision(null);
        }}
      />
    </ListingShell>
  );
}
