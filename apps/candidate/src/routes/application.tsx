import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Ban, CalendarClock, CircleCheck, CircleDashed, CircleDot, FileCode, Hourglass, LogOut, MessagesSquare, Play, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { OutcomeLetter } from "@hirevine/ui/blocks/outcome";
import { STAGES, StageBadge } from "@hirevine/ui/blocks/stage-badge";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage } from "@hirevine/web-core";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { date, dateTime } from "../lib/format";
import { unwrap } from "../lib/http";
import { CandidateShell } from "./shell";

type CandidateStage = components["schemas"]["CandidateStage"];
type StageState = CandidateStage["state"];

const STATE: Record<StageState, { variant: "info" | "success" | "warning" | "secondary" | "outline"; icon: LucideIcon }> = {
  action: { variant: "info", icon: CircleDot },
  review: { variant: "outline", icon: Hourglass },
  waiting: { variant: "outline", icon: CircleDashed },
  done: { variant: "success", icon: CircleCheck },
  missed: { variant: "warning", icon: TriangleAlert },
  upcoming: { variant: "secondary", icon: CircleDashed },
  withdrawn: { variant: "secondary", icon: LogOut },
};

/** Where the candidate stands on a stage, in their words ("Under review", "Your turn"). Stops are never
 *  shown here: the service reports them as "Under review" until feedback is released. */
export function StateBadge({ state, text }: { state: StageState; text: string }) {
  const s = STATE[state];
  return (
    <Badge variant={s.variant}>
      <s.icon aria-hidden />
      {text}
    </Badge>
  );
}

function Step({ stage, last }: { stage: CandidateStage; last: boolean }) {
  const meta = STAGES[stage.node_type];
  const upcoming = stage.state === "upcoming";
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last ? <span aria-hidden className="absolute top-9 left-[17px] h-[calc(100%-2.25rem)] w-px bg-border" /> : null}
      <span
        aria-hidden
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full border bg-background",
          upcoming && "text-muted-foreground",
        )}
      >
        <meta.icon className="size-4" />
      </span>
      <div className={cn("flex flex-col gap-1.5 pt-1.5", upcoming && "text-muted-foreground")}>
        <span className="font-medium">{stage.label}</span>
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={stage.state} text={stage.status_text} />
          {stage.deadline && stage.state === "action" ? (
            <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
              <CalendarClock className="size-4" aria-hidden />
              Due {dateTime(stage.deadline)}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** The released decision and feedback. It exists only once the hiring team releases outcomes for the listing,
 *  to everyone at once; there is no score or rank in it. */
function Outcome({ applicationId }: { applicationId: string }) {
  const q = useQuery({
    queryKey: ["outcome", applicationId],
    queryFn: () => unwrap(api.GET("/v1/outcome/applications/{application_id}/mine", { params: { path: { application_id: applicationId } } })),
  });
  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) return <Note tone="danger" title="Couldn't load your decision">{errorMessage(q.error)}</Note>;
  const o = q.data;
  return (
    <OutcomeLetter
      title={o.listing_title}
      company={o.company}
      decision={o.decision}
      body={o.message}
      steps={o.steps}
      footer={<p className="text-sm text-muted-foreground">Sent {dateTime(o.released_at)}</p>}
    />
  );
}

/** One application: every step in order, what's happening now, and withdraw. */
export function ApplicationPage({ applicationId }: { applicationId: string }) {
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const app = useQuery({
    queryKey: ["applications", applicationId],
    queryFn: () => unwrap(api.GET("/v1/application/applications/mine/{application_id}", { params: { path: { application_id: applicationId } } })),
  });
  const withdraw = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/application/applications/mine/{application_id}/withdraw", { params: { path: { application_id: applicationId } } })),
    onSuccess: (data) => {
      queryClient.setQueryData(["applications", applicationId], data);
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      setConfirm(false);
    },
  });
  const a = app.data;
  // Once the decision is out there's nothing left to withdraw from.
  const released = a?.stages.some((s) => s.node_type === "outcome" && s.state === "done") ?? false;
  return (
    <CandidateShell title={a?.listing_title ?? "Application"}>
      <div className="flex flex-col gap-6">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
          <ArrowLeft className="size-4" aria-hidden />
          My applications
        </Link>
        {app.isPending ? (
          <Skeleton className="h-72" />
        ) : app.isError ? (
          <Note tone="danger" title="Couldn't load this application">
            {errorMessage(app.error)}
          </Note>
        ) : a ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h2 className="font-heading text-3xl font-semibold tracking-tight">{a.listing_title}</h2>
                <p className="text-muted-foreground">
                  {a.company ? `${a.company} · ` : ""}Applied {date(a.applied_at)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link to="/jobs/$listingId" params={{ listingId: a.listing_id }}>
                    View job
                  </Link>
                </Button>
                {a.status === "active" && !released ? (
                  <Button variant="outline" size="sm" onClick={() => setConfirm(true)}>
                    <LogOut aria-hidden />
                    Withdraw
                  </Button>
                ) : null}
              </div>
            </div>
            {a.existing ? <Note tone="info" title="You'd already applied to this job, so here's that application." /> : null}
            {a.status === "withdrawn" ? (
              <Note tone="info" title="You withdrew this application">
                Nothing more will happen on it.
              </Note>
            ) : a.outcome_released ? (
              <Outcome applicationId={applicationId} />
            ) : a.current_stage ? (
              <Card>
                <CardHeader>
                  <CardDescription>Now</CardDescription>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <StageBadge type={a.current_stage.node_type} />
                    <StateBadge state={a.current_stage.state} text={a.current_stage.status_text} />
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
                  {a.current_stage.state === "action" && a.current_stage.node_type === "online_assessment" ? (
                    <>
                      <p>
                        {a.current_stage.status_text === "In progress"
                          ? "Your assessment is running. Go back to it before the time is up: your saved answers are waiting."
                          : "A timed assessment. Read how it works first; the clock starts only when you press Start."}
                      </p>
                      <Button asChild>
                        <Link to="/applications/$applicationId/assessment" params={{ applicationId }}>
                          <Play aria-hidden />
                          {a.current_stage.status_text === "In progress" ? "Resume the assessment" : "Open the assessment"}
                        </Link>
                      </Button>
                    </>
                  ) : a.current_stage.node_type === "take_home" && ["action", "missed", "review"].includes(a.current_stage.state) ? (
                    <>
                      <p>
                        {a.current_stage.state === "action"
                          ? "Read the brief, do the work in your own time, then hand in a public GitHub repository or a document before the deadline."
                          : a.current_stage.state === "missed"
                            ? "The deadline passed. The hiring team can give you more time; you'll be notified here if they do."
                            : "You've handed it in. You'll get a notification here when there's news."}
                      </p>
                      <Button asChild variant={a.current_stage.state === "action" ? "default" : "outline"}>
                        <Link to="/applications/$applicationId/take-home" params={{ applicationId }}>
                          <FileCode aria-hidden />
                          {a.current_stage.state === "action" ? "Open the take-home" : "View the take-home"}
                        </Link>
                      </Button>
                    </>
                  ) : a.current_stage.node_type === "ai_interview" && a.current_stage.state === "action" ? (
                    <>
                      <p>
                        {a.current_stage.status_text === "In progress"
                          ? "Your interview is running. Go back to it before the time is up: it picks up where you left off."
                          : "A short interview with an AI interviewer, by voice. Check your microphone first; the clock starts only when you press Start."}
                      </p>
                      <Button asChild>
                        <Link to="/applications/$applicationId/interview" params={{ applicationId }}>
                          <MessagesSquare aria-hidden />
                          {a.current_stage.status_text === "In progress" ? "Rejoin the interview" : "Open the interview"}
                        </Link>
                      </Button>
                    </>
                  ) : a.current_stage.state === "action" ? (
                    "This step is waiting for you. Its page opens in a later release; you'll be notified here."
                  ) : (
                    "Nothing to do right now. You'll get a notification here as soon as something changes."
                  )}
                </CardContent>
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Your steps</CardTitle>
                <CardDescription>Every step this job uses, in order.</CardDescription>
              </CardHeader>
              <CardContent>
                <ol aria-label="Application steps">
                  {a.stages.map((s, i) => (
                    <Step key={s.node_type} stage={s} last={i === a.stages.length - 1} />
                  ))}
                </ol>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw this application?</DialogTitle>
            <DialogDescription>
              Every open step closes and the hiring team sees that you withdrew. You can't undo this or apply to this job again.
            </DialogDescription>
          </DialogHeader>
          {withdraw.error ? <Note tone="danger" title={errorMessage(withdraw.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Keep it</Button>
            </DialogClose>
            <Button variant="destructive" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
              <Ban aria-hidden />
              Withdraw
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CandidateShell>
  );
}
