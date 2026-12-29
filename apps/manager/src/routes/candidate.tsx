import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Ban, ChevronsRight, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { PersonAvatar } from "@hirevine/ui/blocks/person-avatar";
import { QueueNav } from "@hirevine/ui/blocks/queue-nav";
import { StageBadge, StageStatusBadge, STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AssessmentStage, DetailsStage, InterviewStage, ResumeStage, TakeHomeStage, type Detail } from "../components/candidate-report";
import { DecisionDialog, type Decision } from "../components/decision-dialog";
import { ExportDialog, type ExportScope } from "../components/export-dialog";
import { dateTime } from "../lib/format";
import { useQueue, useSummary } from "../lib/candidates";
import { decidable } from "../lib/decisions";
import { ManagerShell, NoteLink } from "./shell";

/** The stages that have a report, in pipeline order. */
const REPORTS: { type: StageType; Stage: (p: { d: Detail; listingId: string }) => React.ReactNode }[] = [
  { type: "resume_analysis", Stage: ResumeStage },
  { type: "take_home", Stage: TakeHomeStage },
  { type: "online_assessment", Stage: AssessmentStage },
  { type: "ai_interview", Stage: InterviewStage },
];

const applicationQuery = (id: string) => ({
  queryKey: ["application", id],
  queryFn: () => unwrap(api.GET("/v1/application/applications/{application_id}", { params: { path: { application_id: id } } })),
});

export type CandidateTab = StageType | "details";

/** One candidate's page: a tab per stage report (resume, take-home, assessment, interview) and their answers
 *  and history, opening on the stage they're at. Advance or stop them from the header once that stage is scored. */
export function CandidatePage({ listingId, applicationId, tab }: { listingId: string; applicationId: string; tab?: CandidateTab }) {
  const navigate = useNavigate();
  const [decision, setDecision] = useState<Decision | null>(null);
  const [exporting, setExporting] = useState<ExportScope | null>(null);
  const phone = useIsMobile();
  const detail = useQuery(applicationQuery(applicationId));
  const d = detail.data;
  const reached = new Set(d?.stages.map((s) => s.node_type));
  const tabs = REPORTS.filter((r) => reached.has(r.type));
  const current = d?.current?.node_type;
  const fallback: CandidateTab = current && tabs.some((t) => t.type === current) ? current : tabs.at(-1)?.type ?? "details";
  const active = tab && (tab === "details" || tabs.some((t) => t.type === tab)) ? tab : fallback;
  // On a phone the tabs scroll sideways: keep the open one in view.
  const tabStrip = useRef<HTMLDivElement>(null);
  const loaded = !!d;
  useEffect(() => {
    tabStrip.current?.querySelector('[data-state="active"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [active, loaded]);
  // Everyone waiting on the manager, to go through without returning to the table.
  const summary = useSummary(listingId).data;
  const loadedQueue = useQueue(listingId).data;
  const queue = loadedQueue ?? [];
  const place = queue.findIndex((r) => r.application_id === applicationId);
  const before = place > 0 ? queue[place - 1] : undefined;
  const after = place >= 0 ? queue[place + 1] : queue[0];
  // Ready before they're opened, so moving on is instant.
  useQuery({ ...applicationQuery(after?.application_id ?? ""), enabled: !!after, staleTime: 30_000 });
  const stop = (r: (typeof queue)[number] | undefined) =>
    r ? { name: r.candidate_name, href: `/listings/${listingId}/candidates/${r.application_id}` } : undefined;
  const can = d ? decidable(d) : { advance: false, stop: false };
  const exportButton = d ? (
    <Button variant={phone ? "ghost" : "outline"} size={phone ? "icon" : "default"}
      onClick={() => setExporting({ about: `${d.candidate_name}, ${d.listing_title}`, count: 1, one: true, ids: async () => [applicationId] })}>
      <Download aria-hidden /> <span className="max-md:sr-only">Export</span>
    </Button>
  ) : null;

  return (
    <ManagerShell
      title={d?.candidate_name ?? "Candidate"}
      crumbs={[
        { title: "Home", href: "/" },
        { title: d?.listing_title || "Listing", href: `/listings/${listingId}` },
        { title: "Candidates", href: `/listings/${listingId}/candidates` },
      ]}
      assistant={listingId}
      head={{
        media: d ? <PersonAvatar name={d.candidate_name} className="size-12 max-sm:hidden" /> : null,
        badge: d?.current ? (
          <>
            <StageBadge type={d.current.node_type} />
            <StageStatusBadge status={d.status === "withdrawn" ? "withdrawn" : d.current.status} />
          </>
        ) : null,
        description: d ? `${d.candidate_email} · applied ${dateTime(d.applied_at)}` : null,
        actions: d && can.stop ? (
          <>
            {phone ? null : exportButton}
            <Button variant="outline" onClick={() => setDecision({ action: "stop", people: [d] })}>
              <Ban aria-hidden /> Stop
            </Button>
            {can.advance ? (
              <Button onClick={() => setDecision({ action: "advance", people: [d] })}>
                <ChevronsRight aria-hidden /> Advance
              </Button>
            ) : null}
          </>
        ) : phone ? null : exportButton,
      }}
      actions={phone ? exportButton : null}
      subheader={
        loadedQueue && summary && !summary.closure ? (
          <QueueNav previous={stop(before)} next={stop(after)} Link={NoteLink}>
            {place >= 0 ? `${place + 1} of ${queue.length} awaiting your decision` : queue.length ? `${queue.length} awaiting your decision` : "No pending decisions"}
          </QueueNav>
        ) : null
      }
    >
      {detail.isPending ? <Skeleton className="h-16 w-80" /> : null}
      {detail.error ? <Note tone="destructive" title={errorMessage(detail.error)} /> : null}
        {d ? (
          <Tabs
            value={active}
            onValueChange={(v) =>
              void navigate({
                to: "/listings/$listingId/candidates/$applicationId",
                params: { listingId, applicationId },
                search: { tab: v as CandidateTab },
                replace: true,
              })
            }
            className="flex flex-col gap-6"
          >
            <div ref={tabStrip} className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
              <TabsList aria-label="Reports">
                {tabs.map(({ type }) => {
                  const S = STAGES[type];
                  return (
                    <TabsTrigger key={type} value={type}>
                      <S.icon aria-hidden /> {S.label}
                    </TabsTrigger>
                  );
                })}
                <TabsTrigger value="details">Answers and history</TabsTrigger>
              </TabsList>
            </div>
            {tabs.map(({ type, Stage }) => (
              <TabsContent key={type} value={type}>
                <Stage d={d} listingId={listingId} />
              </TabsContent>
            ))}
            <TabsContent value="details">
              <DetailsStage d={d} />
            </TabsContent>
          </Tabs>
        ) : null}
      <ExportDialog listingId={listingId} scope={exporting} onClose={() => setExporting(null)} />
      <DecisionDialog
        listingId={listingId}
        decision={decision}
        onClose={() => setDecision(null)}
        onDone={(result) => {
          setDecision(null);
          // On to the next person waiting: the one after this, or the first of those passed over.
          const next = after ?? (queue[0]?.application_id === applicationId ? undefined : queue[0]);
          if (result.changed.length && next) {
            void navigate({ to: "/listings/$listingId/candidates/$applicationId", params: { listingId, applicationId: next.application_id } });
          } else void detail.refetch();
        }}
      />
    </ManagerShell>
  );
}
