import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Ban, ChevronsRight, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { StageBadge, StageStatusBadge, STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { AssessmentStage, DetailsStage, InterviewStage, ResumeStage, TakeHomeStage, type Detail } from "../components/candidate-report";
import { DecisionDialog, type Decision } from "../components/decision-dialog";
import { dateTime } from "../lib/format";
import { decidable } from "../lib/decisions";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

/** The stages that have a report, in pipeline order. */
const REPORTS: { type: StageType; Stage: (p: { d: Detail; listingId: string }) => React.ReactNode }[] = [
  { type: "resume_analysis", Stage: ResumeStage },
  { type: "take_home", Stage: TakeHomeStage },
  { type: "online_assessment", Stage: AssessmentStage },
  { type: "ai_interview", Stage: InterviewStage },
];

export type CandidateTab = StageType | "details";

/** One candidate's page: a tab per stage report (resume, take-home, assessment, interview) and their answers
 *  and history, opening on the stage they're at. Advance or stop them from the header once that stage is scored. */
export function CandidatePage({ listingId, applicationId, tab }: { listingId: string; applicationId: string; tab?: CandidateTab }) {
  const navigate = useNavigate();
  const [decision, setDecision] = useState<Decision | null>(null);
  const detail = useQuery({
    queryKey: ["application", applicationId],
    queryFn: () => unwrap(api.GET("/v1/application/applications/{application_id}", { params: { path: { application_id: applicationId } } })),
  });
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
  const can = d ? decidable(d) : { advance: false, stop: false };

  return (
    <ManagerShell
      title={d?.candidate_name ?? "Candidate"}
      assistant={listingId}
      pinActions
      actions={
        can.stop ? (
          <>
            <Button size="sm" variant="outline" onClick={() => setDecision({ action: "stop", all: false, ids: [applicationId] })}>
              <Ban aria-hidden /> Stop
            </Button>
            {can.advance ? (
              <Button size="sm" onClick={() => setDecision({ action: "advance", all: false, ids: [applicationId] })}>
                <ChevronsRight aria-hidden /> Advance
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Link to="/listings/$listingId/candidates" params={{ listingId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
            <ArrowLeft className="size-4" aria-hidden />
            {d?.listing_title ? `Candidates for ${d.listing_title}` : "Candidates"}
          </Link>
          {detail.isPending ? <Skeleton className="h-16 w-80" /> : null}
          {detail.error ? <Note tone="danger" title={errorMessage(detail.error)} /> : null}
          {d ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground" aria-hidden>
                <UserRound className="size-6" />
              </span>
              <div className="flex min-w-0 flex-col">
                <h2 className="font-heading text-3xl font-semibold tracking-tight">{d.candidate_name}</h2>
                <p className="text-muted-foreground">
                  {d.candidate_email} · applied {dateTime(d.applied_at)}
                </p>
              </div>
              {d.current ? (
                <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <StageBadge type={d.current.node_type} />
                  <StageStatusBadge status={d.status === "withdrawn" ? "withdrawn" : d.current.status} />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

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
      </div>
      <DecisionDialog
        listingId={listingId}
        decision={decision}
        count={decision ? 1 : 0}
        onClose={() => setDecision(null)}
        onDone={() => {
          setDecision(null);
          void detail.refetch();
        }}
      />
    </ManagerShell>
  );
}
