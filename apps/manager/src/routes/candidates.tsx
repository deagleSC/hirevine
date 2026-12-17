import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Ban, ChevronsRight, Sparkles, Users } from "lucide-react";
import { useMemo, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { StageBadge, StageStatusBadge, STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Field, FieldLabel } from "@hirevine/ui/components/field";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { CandidateSheet } from "../components/candidate-sheet";
import { lpa, NOTICE, shortDate } from "../lib/format";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

type Row = Schemas["BoardRow"];
type Action = "advance" | "stop";

const ORDER: StageType[] = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"];

function Recommendation({ row }: { row: Row }) {
  const r = row.current;
  if (!r || r.status !== "scored" || !r.recommendation) return <span className="text-muted-foreground">–</span>;
  return r.recommendation === "advance" ? (
    <Badge variant="violet">
      <Sparkles aria-hidden /> Advance
    </Badge>
  ) : (
    <Badge variant="outline">
      <Sparkles aria-hidden /> Below threshold
    </Badge>
  );
}

function Score({ row }: { row: Row }) {
  if (row.resume_score == null) return <span className="text-muted-foreground">–</span>;
  return <span className="tabular-nums">{Math.round(row.resume_score)}</span>;
}

function useBoard(listingId: string) {
  return useQuery({
    queryKey: ["board", listingId],
    queryFn: () => unwrap(api.GET("/v1/application/listings/{listing_id}/board", { params: { path: { listing_id: listingId } } })),
  });
}

/** The candidate board for one listing: everyone who applied, where they are, their resume score and the
 *  AI's recommendation. Managers advance or stop people here; the AI never stops anyone on its own. */
export function CandidatesPage({ listingId, applicationId }: { listingId: string; applicationId?: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const listing = useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const board = useBoard(listingId);
  const [stage, setStage] = useState<StageType | "all">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ action: Action; all: boolean } | null>(null);
  const [note, setNote] = useState("");

  const rows = useMemo(() => {
    const all = board.data?.rows ?? [];
    return stage === "all" ? all : all.filter((r) => r.status === "active" && r.current?.node_type === stage);
  }, [board.data, stage]);
  const recommended = (board.data?.rows ?? []).filter(
    (r) => r.status === "active" && r.current?.status === "scored" && r.current.recommendation === "advance",
  );
  const picked = rows.filter((r) => selected.has(r.application_id));

  const decide = useMutation({
    mutationFn: (v: { action: Action; all: boolean }) =>
      unwrap(
        api.POST("/v1/application/listings/{listing_id}/decisions", {
          params: { path: { listing_id: listingId } },
          body: { action: v.action, all_recommended: v.all, application_ids: v.all ? [] : picked.map((r) => r.application_id), note },
        }),
      ),
    onSuccess: () => {
      setSelected(new Set());
      setConfirm(null);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      void queryClient.invalidateQueries({ queryKey: ["application"] });
    },
  });

  const open = (id: string | undefined) =>
    void navigate({ to: "/listings/$listingId/candidates", params: { listingId }, search: id ? { application: id } : {}, replace: true });

  const toggle = (id: string, on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.application_id));

  const counts = board.data?.counts ?? {};
  const title = listing.data?.title || "Candidates";
  const n = confirm?.all ? recommended.length : picked.length;

  return (
    <ManagerShell
      title={title}
      actions={
        recommended.length ? (
          <Button size="sm" onClick={() => setConfirm({ action: "advance", all: true })}>
            <ChevronsRight aria-hidden />
            Advance {recommended.length} recommended
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Link to="/listings/$listingId" params={{ listingId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
            <ArrowLeft className="size-4" aria-hidden />
            Listing and pipeline
          </Link>
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Candidates</h2>
          <p className="text-muted-foreground">
            Scores come from the pipeline's rubric. You decide who moves on; nobody is stopped without you.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by stage">
          <Button size="sm" variant={stage === "all" ? "secondary" : "ghost"} aria-pressed={stage === "all"} onClick={() => setStage("all")}>
            All <span className="tabular-nums text-muted-foreground">{board.data?.rows.length ?? 0}</span>
          </Button>
          {ORDER.filter((t) => counts[t]).map((t) => {
            const S = STAGES[t];
            return (
              <Button key={t} size="sm" variant={stage === t ? "secondary" : "ghost"} aria-pressed={stage === t} onClick={() => setStage(t)}>
                <S.icon aria-hidden />
                {S.short} <span className="tabular-nums text-muted-foreground">{counts[t]}</span>
              </Button>
            );
          })}
        </div>

        {decide.data?.skipped.length ? (
          <Note tone="warning" title={`${decide.data.skipped.length} not moved`}>
            <ul className="list-disc pl-4">
              {decide.data.skipped.map((s) => {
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
              <Button size="sm" onClick={() => setConfirm({ action: "advance", all: false })}>
                <ChevronsRight aria-hidden /> Advance
              </Button>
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
                    onCheckedChange={(v) => setSelected(v ? new Set(rows.map((r) => r.application_id)) : new Set())}
                  />
                </TableHead>
                <TableHead>Candidate</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Resume</TableHead>
                <TableHead>AI suggests</TableHead>
                <TableHead className="hidden lg:table-cell">CTC (LPA)</TableHead>
                <TableHead className="hidden lg:table-cell">Notice</TableHead>
                <TableHead className="hidden md:table-cell">Applied</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.application_id} data-state={selected.has(r.application_id) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${r.candidate_name}`}
                      checked={selected.has(r.application_id)}
                      onCheckedChange={(v) => toggle(r.application_id, v === true)}
                      disabled={r.status !== "active"}
                    />
                  </TableCell>
                  <TableCell>
                    <button
                      type="button"
                      onClick={() => open(r.application_id)}
                      className="flex flex-col items-start text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-sm"
                    >
                      <span className="font-medium text-link">{r.candidate_name}</span>
                      <span className="text-xs text-muted-foreground">{r.candidate_email}</span>
                    </button>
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
                  <TableCell className="hidden tabular-nums lg:table-cell">
                    {lpa(r.fields.current_ctc_lpa)} → {lpa(r.fields.expected_ctc_lpa)}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{NOTICE(r.fields.notice_period_days)}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{shortDate(r.applied_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody is at this stage.</p>
        )}
      </div>

      <CandidateSheet applicationId={applicationId} onClose={() => open(undefined)} listingId={listingId} />

      <Dialog open={confirm !== null} onOpenChange={(o) => (o ? null : setConfirm(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirm?.action === "stop" ? `Stop ${n} candidate${n === 1 ? "" : "s"}?` : `Advance ${n} candidate${n === 1 ? "" : "s"}?`}
            </DialogTitle>
            <DialogDescription>
              {confirm?.action === "stop"
                ? "They stay on this stage and the candidate sees \"Under review\" until you release feedback. You can't undo a stop."
                : "Each one moves to their next step and is notified with its deadline. You can't undo an advance."}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="decision-note">Note for the audit trail (optional)</FieldLabel>
            <Textarea id="decision-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} />
          </Field>
          {decide.error ? <Note tone="danger" title={errorMessage(decide.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant={confirm?.action === "stop" ? "destructive" : "default"}
              disabled={decide.isPending || n === 0}
              onClick={() => confirm && decide.mutate(confirm)}
            >
              {confirm?.action === "stop" ? <Ban aria-hidden /> : <ChevronsRight aria-hidden />}
              {confirm?.action === "stop" ? "Stop" : "Advance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ManagerShell>
  );
}
