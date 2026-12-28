import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Flag, Lock, RefreshCw, Save, Send, Sparkles, ThumbsUp, UserRound } from "lucide-react";
import { useEffect, useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import {
  DecisionBadge,
  LetterBody,
  MessageStatusBadge,
  OutcomeRank,
  OutcomeScore,
  relativeText,
  type OutcomeDecision,
} from "@hirevine/ui/blocks/outcome";
import { Note } from "@hirevine/ui/blocks/note";
import { PeopleList } from "@hirevine/ui/blocks/people-list";
import { QueueNav } from "@hirevine/ui/blocks/queue-nav";
import { StageBadge, StageStatusBadge, type StageStatus, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { toast } from "@hirevine/ui/components/sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage, unwrap, unwrapNumbered } from "@hirevine/web-core";

import { api } from "../api";
import { CloseListingButton, StopWaitingButton } from "../components/close-listing";
import { ListingShell } from "../components/listing-shell";
import { dateTime } from "../lib/format";
import { useListing } from "../lib/listing";
import { ManagerShell, NoteLink } from "./shell";

type Row = Schemas["CandidateRow"];
type Report = Schemas["OutcomeSummary"];

const rel = (r: Row["relative"]) =>
  r ? { rank: r.rank, poolSize: r.pool_size, percentile: r.percentile ?? null, poolLabel: r.pool_label } : null;

function flagText(f: string) {
  if (f === "template_used") return "The AI draft didn't pass the checks, so this is the neutral template";
  if (f === "no_cited_points") return "No evidence to cite: the message states the decision only";
  if (f.startsWith("draft_")) return `The draft ${f.slice(6)}`;
  return f.replace(/_/g, " ");
}

function useReport(listingId: string, closed: boolean) {
  return useQuery({
    queryKey: ["outcome", listingId, "summary"],
    queryFn: () => unwrap(api.GET("/v1/outcome/listings/{listing_id}/summary", { params: { path: { listing_id: listingId } } })),
    // Freezing and drafting run in the background once the listing closes: check every few seconds until done.
    refetchInterval: (q) => (q.state.data?.status === "drafting" || (closed && q.state.data?.status === "live") ? 4000 : false),
  });
}

const loadCandidates = (listingId: string, query: { page: number; page_size?: number }) =>
  api.GET("/v1/outcome/listings/{listing_id}/candidates", { params: { path: { listing_id: listingId }, query } });

/** One page of the ranked table. The page before stays on screen while the next one loads. */
function useCandidates(listingId: string, page: number, closed: boolean) {
  return useQuery({
    queryKey: ["outcome", listingId, "candidates", page],
    queryFn: () => unwrap(loadCandidates(listingId, { page })),
    placeholderData: (before, from) => (from?.queryKey[1] === listingId ? before : undefined),
    // Until everyone on it has a decision (the scores froze) and a message (it's drafted), as the report does.
    refetchInterval: (q) =>
      closed && q.state.data?.items.some((c) => c.status === "active" && (!c.decision || c.message_status === "pending")) ? 4000 : false,
  });
}

function StatusNote({ report, listing }: { report: Report; listing?: Schemas["Listing"] }) {
  if (report.status === "live") {
    if (listing?.status === "closed") {
      return (
        <Note tone="info" title="Closed: waiting for the last stages to end">
          {listing.close_mode === "wait" && listing.close_cutoff_at
            ? `Candidates can finish a stage they're in until ${dateTime(listing.close_cutoff_at)}. `
            : "Stages already under way are finishing. "}
          Scores freeze when every stage has ended, and then the messages are drafted.
        </Note>
      );
    }
    return (
      <Note tone="info" title="Live scores">
        These move with every new result while the listing is open. They freeze when you close it.
      </Note>
    );
  }
  if (report.status === "drafting") {
    return (
      <Note tone="info" title={`Drafting messages: ${report.pending} to go`}>
        Scores froze {report.frozen_at ? dateTime(report.frozen_at) : ""}. Each message is drafted from the evidence of the
        steps that candidate completed. You can read and edit the ones that are done.
      </Note>
    );
  }
  if (report.status === "ready") {
    return (
      <Note tone="success" title="Ready to release">
        Read each message and change any you want. Nobody sees anything until you release, and then everyone gets their
        decision at the same time. Candidates never see a score or a rank.
      </Note>
    );
  }
  if (report.status === "released") {
    return (
      <Note tone="success" title={`Released ${report.released_at ? dateTime(report.released_at) : ""}`}>
        Every candidate has their decision and feedback.
      </Note>
    );
  }
  return <Note tone="info" title="Nobody applied">This listing closed with no outcomes to send.</Note>;
}

function ReleaseDialog({ report }: { report: Report }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const release = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/outcome/listings/{listing_id}/release", { params: { path: { listing_id: report.listing_id } }, body: { confirm_title: typed } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["outcome", report.listing_id] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast.success("Outcomes released", { description: `${shortlist + rest} candidate${shortlist + rest === 1 ? " has" : "s have"} their decision and message.` });
      setOpen(false);
    },
  });
  const shortlist = report.counts?.shortlist ?? 0;
  const rest = report.counts?.not_selected ?? 0;
  const everyone = useQuery({
    queryKey: ["outcome", report.listing_id, "everyone"],
    enabled: open,
    queryFn: () => unwrapNumbered((query) => loadCandidates(report.listing_id, query)),
  });
  const told = everyone.data?.filter((c) => c.decision && c.status !== "withdrawn");
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          setTyped("");
          release.reset();
        }
      }}
    >
      <Button size="sm" onClick={() => setOpen(true)} disabled={report.status !== "ready"}>
        <Send aria-hidden /> Release outcomes
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Release every outcome?</DialogTitle>
          <DialogDescription>
            {shortlist} shortlisted and {rest} not selected get their decision and message now, all at once. This can't be
            undone.
          </DialogDescription>
        </DialogHeader>
        {told ? (
          <PeopleList
            label="Who gets a decision"
            people={told.map((c) => ({ id: c.application_id, name: c.candidate_name, detail: <DecisionBadge decision={c.decision ?? null} /> }))}
          />
        ) : everyone.error ? (
          <Note tone="danger" title={errorMessage(everyone.error)} />
        ) : (
          <Skeleton className="h-24" />
        )}
        <Field>
          <FieldLabel htmlFor={`${id}-title`}>Type the listing's title to confirm</FieldLabel>
          <Input id={`${id}-title`} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={report.listing_title} autoComplete="off" />
          <FieldDescription>{report.listing_title}</FieldDescription>
        </Field>
        {release.error ? <Note tone="danger" title={errorMessage(release.error)} /> : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button disabled={release.isPending || typed.trim() !== report.listing_title.trim()} onClick={() => release.mutate()}>
            <Send aria-hidden /> Release to {shortlist + rest}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A listing's outcomes: every candidate with an absolute score (and how much of the pipeline it covers), their
 *  rank among people who completed the same steps, the decision and the message. Live while the listing is open;
 *  frozen at close; released to everyone at once. */
export function OutcomePage({ listingId }: { listingId: string }) {
  const navigate = useNavigate();
  const listing = useListing(listingId);
  const report = useReport(listingId, listing.data?.status === "closed");
  const [page, setPage] = useState(1);
  const table = useCandidates(listingId, page, listing.data?.status === "closed");
  const r = report.data;
  const t = table.data;
  const l = listing.data;
  const frozen = r && r.status !== "live";
  const open = (id: string) =>
    frozen
      ? void navigate({ to: "/listings/$listingId/outcome/$applicationId", params: { listingId, applicationId: id } })
      : void navigate({ to: "/listings/$listingId/candidates/$applicationId", params: { listingId, applicationId: id } });

  return (
    <ListingShell
      listingId={listingId}
      tab="outcome"
      actions={
        <>
          {l?.status === "published" ? <CloseListingButton listingId={listingId} title={l.title} /> : null}
          {l?.status === "closed" && l.close_mode === "wait" && r?.status === "live" ? <StopWaitingButton listingId={listingId} /> : null}
          {r && ["ready", "drafting"].includes(r.status) ? <ReleaseDialog report={r} /> : null}
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          {r ? (
            <p className="text-muted-foreground">
              The score is a weighted mean of the steps each candidate completed (
              {r.nodes.map((n) => `${n.label} ${n.weight}`).join(", ")}). Rank compares people who completed the same steps.
            </p>
          ) : null}
        </div>
        {report.error ?? table.error ? <Note tone="danger" title={errorMessage(report.error ?? table.error)} /> : null}
        {r ? <StatusNote report={r} listing={l} /> : null}
        {report.isPending || table.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading outcomes">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : r && t?.items.length ? (
          <div className="flex flex-col gap-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Candidate</TableHead>
                <TableHead className="text-right">Score</TableHead>
                <TableHead>Rank</TableHead>
                <TableHead>{frozen ? "Decision" : "Suggested"}</TableHead>
                {frozen ? <TableHead>Message</TableHead> : null}
                <TableHead className="w-10">
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {t.items.map((c) => (
                <TableRow key={c.application_id} className="cursor-pointer" onClick={() => open(c.application_id)}>
                  <TableCell>
                    <Link
                      to={frozen ? "/listings/$listingId/outcome/$applicationId" : "/listings/$listingId/candidates/$applicationId"}
                      params={{ listingId, applicationId: c.application_id }}
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col items-start rounded-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      {c.candidate_name}
                      {c.status === "withdrawn" ? <span className="text-xs font-normal text-muted-foreground">Withdrew</span> : null}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">
                    <OutcomeScore absolute={c.absolute ?? null} done={c.coverage_done} total={c.coverage_total} />
                  </TableCell>
                  <TableCell>
                    <OutcomeRank relative={rel(c.relative)} />
                  </TableCell>
                  <TableCell>
                    {frozen ? (
                      c.status === "withdrawn" ? <span className="text-muted-foreground">–</span> : <DecisionBadge decision={c.decision ?? null} />
                    ) : (
                      <DecisionBadge decision={c.suggested ?? null} suggested />
                    )}
                  </TableCell>
                  {frozen ? (
                    <TableCell>
                      <MessageStatusBadge status={c.message_status ?? null} />
                    </TableCell>
                  ) : null}
                  <TableCell className="text-muted-foreground">
                    <ChevronRight className="size-4" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <TablePager page={t.page} pages={Math.ceil(t.total / t.page_size)} onPage={setPage}>
            {(t.page - 1) * t.page_size + 1} to {(t.page - 1) * t.page_size + t.items.length} of {t.total}
          </TablePager>
          </div>
        ) : r && t ? (
          <p className="text-sm text-muted-foreground">No candidates.</p>
        ) : null}
      </div>
    </ListingShell>
  );
}

const STRENGTH: Record<string, "success" | "outline" | "warning" | "secondary"> = {
  strong: "success",
  adequate: "outline",
  weak: "warning",
  none: "secondary",
};

/** One candidate's outcome: the frozen scores, the message they'll get (edit it, switch the decision or draft it
 *  again) and the evidence every point in it cites. */
export function OutcomeCandidatePage({ listingId, applicationId }: { listingId: string; applicationId: string }) {
  const id = useId();
  const queryClient = useQueryClient();
  const key = ["outcome", listingId, applicationId];
  const q = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET("/v1/outcome/listings/{listing_id}/candidates/{application_id}", {
          params: { path: { listing_id: listingId, application_id: applicationId } },
        }),
      ),
    refetchInterval: (s) => (s.state.data?.message?.status === "pending" ? 3000 : false),
  });
  const d = q.data;
  const m = d?.message;
  const [body, setBody] = useState("");
  useEffect(() => setBody(m?.body ?? ""), [m?.body]);
  const onDone = (data: Schemas["CandidateOutcome"]) => {
    queryClient.setQueryData(key, data);
    // Everything about the listing's outcomes but this candidate's, which just arrived.
    void queryClient.invalidateQueries({ queryKey: ["outcome", listingId], predicate: (x) => x.queryKey[2] !== applicationId });
  };
  const edit = useMutation({
    mutationFn: (b: { decision?: OutcomeDecision; body?: string }) =>
      unwrap(
        api.PATCH("/v1/outcome/listings/{listing_id}/candidates/{application_id}", {
          params: { path: { listing_id: listingId, application_id: applicationId } },
          body: b,
        }),
      ),
    onSuccess: onDone,
  });
  const redraft = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/v1/outcome/listings/{listing_id}/candidates/{application_id}/redraft", {
          params: { path: { listing_id: listingId, application_id: applicationId } },
        }),
      ),
    onSuccess: onDone,
  });
  const released = !!m?.released_at;
  const editable = !!m && !released && m.status !== "pending";
  const c = d?.candidate;
  const relative = c ? rel(c.relative) : null;
  const cited = new Set(m?.citations.map((x) => x.ref));
  // The messages before and after this one, in the outcome table's order.
  const queue = d?.queue;
  const stop = (x: Schemas["QueueStop"] | null | undefined) => (x ? { name: x.candidate_name, href: `/listings/${listingId}/outcome/${x.application_id}` } : undefined);

  return (
    <ManagerShell
      title={c?.candidate_name ?? "Outcome"}
      tabTitle={c ? `${c.candidate_name}: Outcome` : undefined}
      crumbs={[
        { title: "Listings", href: "/" },
        { title: d?.listing_title || "Listing", href: `/listings/${listingId}` },
        { title: "Outcome", href: `/listings/${listingId}/outcome` },
      ]}
      subheader={
        queue ? (
          <QueueNav previous={stop(queue.previous)} next={stop(queue.next)} Link={NoteLink}>
            {queue.place} of {queue.total} messages
          </QueueNav>
        ) : null
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          {q.isPending ? <Skeleton className="h-16 w-80" /> : null}
          {q.error ? <Note tone="danger" title={errorMessage(q.error)} /> : null}
          {c ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden>
                <UserRound className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col">
                <p className="text-muted-foreground">
                  <Link to="/listings/$listingId/candidates/$applicationId" params={{ listingId, applicationId }} className="text-link">
                    Stage reports
                  </Link>
                </p>
              </div>
              <div className="flex flex-wrap gap-2 sm:ml-auto">
                <DecisionBadge decision={c.decision ?? null} />
                <MessageStatusBadge status={c.message_status ?? null} />
              </div>
            </div>
          ) : null}
        </div>

        {c ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div className="flex flex-col gap-6">
              <Card>
                <CardHeader>
                  <CardDescription>Score</CardDescription>
                  <CardTitle className="flex items-baseline gap-2">
                    <span className="font-heading text-3xl tabular-nums">{c.absolute == null ? "–" : Math.round(c.absolute)}</span>
                    <span className="text-sm font-normal text-muted-foreground">
                      from {c.coverage_done} of {c.coverage_total} steps
                    </span>
                  </CardTitle>
                  <CardAction>
                    <Badge variant="outline">
                      <Lock aria-hidden /> Frozen
                    </Badge>
                  </CardAction>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="text-sm">
                    <p className="font-medium">Rank</p>
                    <p className="text-muted-foreground">
                      {relative ? `${relativeText(relative)} among people who ${relative.poolLabel.toLowerCase()}` : "Not ranked"}. For your team
                      only: candidates never see it.
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2" aria-label="Steps">
                    {c.stages.map((s) => (
                      <li key={s.node_type} className="flex items-center gap-2 text-sm">
                        <StageBadge type={s.node_type as StageType} short />
                        {s.status === "not_reached" ? (
                          <span className="text-muted-foreground">Not reached</span>
                        ) : (
                          <StageStatusBadge status={s.status as StageStatus} />
                        )}
                        <span className="ml-auto tabular-nums">
                          {s.score == null ? "–" : Math.round(s.score)}
                          <span className="text-muted-foreground"> · weight {s.weight}{s.counted ? "" : ", not counted"}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Evidence</CardTitle>
                  <CardDescription>What the stage reports found. The message may cite only these.</CardDescription>
                </CardHeader>
                <CardContent>
                  {d.evidence.length ? (
                    <ul className="flex flex-col gap-3">
                      {d.evidence.map((e) => (
                        <li key={e.ref} className="flex flex-col gap-1 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <StageBadge type={e.node_type as StageType} short />
                            <span className="font-medium">{e.name}</span>
                            <Badge variant={STRENGTH[e.strength] ?? "outline"}>{e.level}</Badge>
                            {cited.has(e.ref) ? <Badge variant="outline">Cited</Badge> : null}
                          </div>
                          {e.note ? <p className="text-muted-foreground">{e.note}</p> : null}
                          {e.quotes.slice(0, 1).map((qt) => (
                            <blockquote key={qt} className="border-l-2 pl-3 text-muted-foreground italic">
                              {qt}
                            </blockquote>
                          ))}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">No evidence: the message states the decision only.</p>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Message</CardTitle>
                <CardDescription>
                  {released
                    ? `Released ${dateTime(m!.released_at!)}.`
                    : "What the candidate gets when you release. No scores or ranks: the checks remove them."}
                </CardDescription>
                {m && m.status === "drafted" ? (
                  <CardAction>
                    <Badge variant="violet">
                      <Sparkles aria-hidden /> AI draft
                    </Badge>
                  </CardAction>
                ) : null}
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {c.status === "withdrawn" ? (
                  <Note tone="info" title="Withdrew before the end">Candidates who withdraw get no message.</Note>
                ) : !m || m.status === "pending" ? (
                  <div role="status" className="flex flex-col gap-2">
                    <p className="text-sm text-muted-foreground">Drafting from the evidence…</p>
                    <Skeleton className="h-40" />
                  </div>
                ) : (
                  <>
                    {m.flags.length ? (
                      <Note tone="warning" title="Check this one">
                        <ul className="list-disc pl-4">
                          {m.flags.map((f) => (
                            <li key={f}>{flagText(f)}</li>
                          ))}
                        </ul>
                      </Note>
                    ) : null}
                    {editable ? (
                      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Decision">
                        <span className="text-sm font-medium">Decision</span>
                        <Button
                          size="sm"
                          variant={m.decision === "shortlist" ? "selected" : "ghost"}
                          aria-pressed={m.decision === "shortlist"}
                          disabled={edit.isPending}
                          onClick={() => m.decision !== "shortlist" && edit.mutate({ decision: "shortlist" })}
                        >
                          <ThumbsUp aria-hidden /> Shortlist
                        </Button>
                        <Button
                          size="sm"
                          variant={m.decision === "not_selected" ? "selected" : "ghost"}
                          aria-pressed={m.decision === "not_selected"}
                          disabled={edit.isPending}
                          onClick={() => m.decision !== "not_selected" && edit.mutate({ decision: "not_selected" })}
                        >
                          <Flag aria-hidden /> Not selected
                        </Button>
                      </div>
                    ) : null}
                    {editable ? (
                      <Field>
                        <FieldLabel htmlFor={`${id}-body`}>Message to {c.candidate_name.split(" ")[0]}</FieldLabel>
                        <Textarea id={`${id}-body`} value={body} onChange={(e) => setBody(e.target.value)} rows={16} maxLength={4000} />
                        <FieldDescription>Plain text. Lines starting with "- " show as a list.</FieldDescription>
                      </Field>
                    ) : (
                      <LetterBody body={m.body} className="rounded-md border p-4" />
                    )}
                    {edit.error || redraft.error ? <Note tone="danger" title={errorMessage(edit.error ?? redraft.error)} /> : null}
                    {editable ? (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={edit.isPending || body.trim() === m.body.trim() || !body.trim()} onClick={() => edit.mutate({ body })}>
                          <Save aria-hidden /> Save message
                        </Button>
                        <Button size="sm" variant="outline" disabled={redraft.isPending} onClick={() => redraft.mutate()}>
                          <RefreshCw aria-hidden /> Draft again
                        </Button>
                      </div>
                    ) : null}
                    {m.citations.length ? (
                      <div className="flex flex-col gap-2 text-sm">
                        <p className="font-medium">What each point rests on</p>
                        <ul className="flex flex-col gap-1.5">
                          {m.citations.map((x, i) => (
                            <li key={`${x.ref}-${i}`} className="flex flex-wrap items-center gap-2">
                              <StageBadge type={x.node_type as StageType} short />
                              <span>{x.name}</span>
                              <span className="text-muted-foreground">({x.used_in === "strengths" ? "strength" : "to develop"})</span>
                            </li>
                          ))}
                        </ul>
                        {m.status === "edited" ? (
                          <p className="text-xs text-muted-foreground">These were cited by the AI draft; check they still match your edits.</p>
                        ) : null}
                      </div>
                    ) : null}
                    {m.model_id ? (
                      <p className="text-xs text-muted-foreground">
                        Drafted by {m.model_id} ({m.prompt_version}).
                      </p>
                    ) : null}
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        ) : null}
      </div>
    </ManagerShell>
  );
}
