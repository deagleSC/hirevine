import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Ban, CircleCheck, CircleDashed, CircleDot, FileCode, Hourglass, LogOut, Play, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { OutcomeLetter } from "@hirevine/ui/blocks/outcome";
import { STAGES, StageBadge } from "@hirevine/ui/blocks/stage-badge";
import { TaskTime } from "@hirevine/ui/blocks/task";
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
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { duration } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { date, dateTime } from "../lib/format";
import { running, TASKS, whatNow, type Application, type Stage } from "../lib/next";
import { CandidateShell } from "./shell";

type StageState = Stage["state"];

const STATE: Record<StageState, { variant: "info" | "success" | "warning" | "secondary" | "outline"; icon: LucideIcon }> = {
  action: { variant: "warning", icon: CircleDot },
  review: { variant: "outline", icon: Hourglass },
  waiting: { variant: "outline", icon: CircleDashed },
  done: { variant: "success", icon: CircleCheck },
  missed: { variant: "warning", icon: TriangleAlert },
  upcoming: { variant: "secondary", icon: CircleDashed },
  withdrawn: { variant: "secondary", icon: LogOut },
};

/** Where the candidate stands on a stage, in their words ("Under review", "Action required"). Stops are never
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

function Step({ stage, last }: { stage: Stage; last: boolean }) {
  const meta = STAGES[stage.node_type];
  const upcoming = stage.state === "upcoming";
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last ? <span aria-hidden className="absolute top-9 left-[17px] h-[calc(100%-2.25rem)] w-px bg-border" /> : null}
      <span
        aria-hidden
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full",
          upcoming ? "bg-muted text-muted-foreground shadow-well" : stage.state === "action" ? "bg-attention text-attention-foreground shadow-raised-sm" : "bg-card shadow-raised-sm",
        )}
      >
        <meta.icon className="size-4" />
      </span>
      <div className={cn("flex flex-col gap-1.5 pt-1.5", upcoming && "text-muted-foreground")}>
        <span className="font-medium">{stage.label}</span>
        <div className="flex flex-wrap items-center gap-2">
          <StateBadge state={stage.state} text={stage.status_text} />
          {upcoming && stage.minutes ? <span className="text-sm">About {duration(stage.minutes)}</span> : null}
        </div>
      </div>
    </li>
  );
}

/** What to do now, by when, or whose turn it is and when to expect news. */
function WhatNow({ a }: { a: Application }) {
  const s = a.current_stage!;
  const task = TASKS[s.node_type];
  const { title, body } = whatNow(a);
  const act = s.state === "action" && task;
  const look = !act && s.node_type === "take_home" && ["missed", "review"].includes(s.state);
  return (
    <Card className={act ? "surface-attention" : undefined}>
      <CardHeader>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <StageBadge type={s.node_type} />
          {act ? <span className="font-medium">{s.status_text}</span> : <StateBadge state={s.state} text={s.status_text} />}
        </CardDescription>
        <CardTitle className="font-heading text-xl">
          <h3>{title}</h3>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4 text-sm">
        {act && !running(s) ? <TaskTime deadline={s.deadline} minutes={s.minutes} verb={task.verb} work={task.work} /> : null}
        <div className="flex max-w-prose flex-col gap-2 text-muted-foreground">
          {body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        {act ? (
          <Button asChild variant="attention" size="lg" className="max-sm:w-full">
            <Link to={task.to} params={{ applicationId: a.id }}>
              {running(s) ? <Play aria-hidden /> : null}
              {running(s) ? task.resume : task.open}
            </Link>
          </Button>
        ) : look ? (
          <Button asChild variant="outline">
            <Link to="/applications/$applicationId/take-home" params={{ applicationId: a.id }}>
              <FileCode aria-hidden /> View assignment
            </Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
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
  if (q.isError) return <Note tone="danger" title="Unable to load your decision">{errorMessage(q.error)}</Note>;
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
    <CandidateShell title="Application" tabTitle={a?.listing_title} crumbs={[{ title: "My applications", href: "/" }]}>
      <div className="flex flex-col gap-6">
        {app.isPending ? (
          <Skeleton className="h-72" />
        ) : app.isError ? (
          <Note tone="danger" title="Unable to load this application">
            {errorMessage(app.error)}
          </Note>
        ) : a ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">{a.listing_title}</h2>
                <p className="text-muted-foreground">
                  {a.company ? `${a.company} · ` : ""}Applied {date(a.applied_at)}
                </p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/jobs/$listingId" params={{ listingId: a.listing_id }}>
                  View job
                </Link>
              </Button>
            </div>
            {a.existing ? <Note tone="info" title="You have already applied for this job. Your existing application is shown below." /> : null}
            {a.status === "withdrawn" ? (
              <Note tone="info" title="You withdrew this application">
                No further action will be taken.
              </Note>
            ) : a.outcome_released ? (
              <Outcome applicationId={applicationId} />
            ) : a.current_stage ? (
              <WhatNow a={a} />
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Application progress</CardTitle>
                <CardDescription>All stages of the hiring process for this role.</CardDescription>
              </CardHeader>
              <CardContent>
                <ol aria-label="Application steps">
                  {a.stages.map((s, i) => (
                    <Step key={s.node_type} stage={s} last={i === a.stages.length - 1} />
                  ))}
                </ol>
              </CardContent>
            </Card>
            {a.status === "active" && !released ? (
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                <p>Withdrawing your application also withdraws your consent to AI processing.</p>
                <Button variant="outline" size="sm" onClick={() => setConfirm(true)}>
                  <LogOut aria-hidden />
                  Withdraw
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Withdraw this application?</DialogTitle>
            <DialogDescription>
              All open steps will close and the hiring team will be informed. This cannot be undone, and you will not be able to apply for this job again.
            </DialogDescription>
          </DialogHeader>
          {withdraw.error ? <Note tone="danger" title={errorMessage(withdraw.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Keep application</Button>
            </DialogClose>
            <HoldButton icon={<Ban aria-hidden />} action="Withdraw" busy={withdraw.isPending} onConfirm={() => withdraw.mutate()} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CandidateShell>
  );
}
