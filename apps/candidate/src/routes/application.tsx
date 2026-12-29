import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Award, CircleCheck, CircleDashed, CircleDot, FileCode, Hourglass, LogOut, Mail, Play, TriangleAlert, type LucideIcon } from "lucide-react";

import { Note } from "@hirevine/ui/blocks/note";
import { LetterBody } from "@hirevine/ui/blocks/outcome";
import { STAGES, StageBadge } from "@hirevine/ui/blocks/stage-badge";
import { TaskTime } from "@hirevine/ui/blocks/task";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { duration } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { date } from "../lib/format";
import { running, TASKS, whatNow, type Application, type Stage } from "../lib/next";
import { CandidateShell, Link as ShellLink } from "./shell";

type StageState = Stage["state"];

const STATE: Record<StageState, { variant: "info" | "success" | "warning" | "muted" | "outline"; icon: LucideIcon }> = {
  action: { variant: "warning", icon: CircleDot },
  review: { variant: "outline", icon: Hourglass },
  waiting: { variant: "outline", icon: CircleDashed },
  done: { variant: "success", icon: CircleCheck },
  missed: { variant: "warning", icon: TriangleAlert },
  upcoming: { variant: "muted", icon: CircleDashed },
  withdrawn: { variant: "muted", icon: LogOut },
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
          upcoming ? "bg-quiet text-muted-foreground" : stage.state === "action" ? "border-2 border-primary text-link" : "bg-primary text-primary-foreground",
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
    <Card>
      <CardHeader>
        <CardDescription className="flex flex-wrap items-center gap-2">
          <StageBadge type={s.node_type} />
          {act ? <span className="font-medium">{s.status_text}</span> : <StateBadge state={s.state} text={s.status_text} />}
        </CardDescription>
        <CardTitle className="font-heading text-xl">
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4 text-sm">
        {act && !running(s) ? <TaskTime deadline={s.deadline} minutes={s.minutes} verb={task.verb} work={task.work} /> : null}
        <div className="flex max-w-prose flex-col gap-2 text-muted-foreground">
          {body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        {look ? (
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

/** How far the application got: a step per stage, across the page or down it on a phone. */
function Journey({ stages }: { stages: Stage[] }) {
  return (
    <section aria-labelledby="journey" className="flex flex-col gap-3">
      <h2 id="journey" className="type-section">Your journey</h2>
      <ol aria-label="Application steps" className="grid gap-2 md:auto-cols-fr md:grid-flow-col">
        {stages.map((s) => (
          <li key={s.node_type} className={cn("border-l-4 pl-3 text-sm md:border-t-4 md:border-l-0 md:pt-2 md:pl-0", s.state === "done" ? "border-primary" : "border-foreground/15")}>
            <span className="font-medium">{s.label}</span>
            <span className="block text-xs text-muted-foreground">{s.status_text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where a page about a decision leads next. */
const browse = (title: string) => `/jobs?${new URLSearchParams({ q: title.split(/[,(–-]/)[0]!.trim().split(/\s+/).slice(-1)[0] ?? "" })}`;

/** The released decision and feedback. It exists only once the hiring team releases outcomes for the listing,
 *  to everyone at once; there is no score or rank in it. */
function DecisionPage({ a }: { a: Application }) {
  const q = useQuery({
    queryKey: ["outcome", a.id],
    queryFn: () => unwrap(api.GET("/v1/outcome/applications/{application_id}/mine", { params: { path: { application_id: a.id } } })),
  });
  const o = q.data;
  const yes = o?.decision === "shortlisted";
  const team = o?.company || a.company || "the hiring team";
  return (
    <CandidateShell
      title={!o ? a.listing_title : yes ? "You're on the shortlist" : "You were not selected this time"}
      tabTitle={a.listing_title}
      back={{ title: "Applications", href: "/" }}
      head={{
        media: o ? (
          <span aria-hidden className={cn("grid size-12 shrink-0 place-items-center rounded-lg", yes ? "bg-success text-success-foreground" : "bg-quiet text-foreground")}>
            {yes ? <Award className="size-6" /> : <Mail className="size-6" />}
          </span>
        ) : null,
        description: o ? [o.listing_title, o.company, `decided ${date(o.released_at)}`].filter(Boolean).join(" · ") : null,
      }}
      foot={
        <>
          <Button asChild variant="ghost"><Link to="/jobs/$listingId" params={{ listingId: a.listing_id }}>View job</Link></Button>
          <Button asChild variant="outline"><ShellLink href={browse(a.listing_title)}>Browse similar roles</ShellLink></Button>
        </>
      }
    >
      {q.isPending ? <Skeleton className="h-48" /> : null}
      {q.isError ? <Note tone="destructive" title="Unable to load your decision">{errorMessage(q.error)}</Note> : null}
      {o ? (
        <>
          {yes ? <Note tone="success" title="What happens next">{team[0]!.toUpperCase() + team.slice(1)} will contact you by email about the next step. Anything new also shows up here.</Note> : null}
          <section aria-labelledby="feedback" className="flex flex-col gap-3">
            <h2 id="feedback" className="type-section">Feedback from {team}</h2>
            <LetterBody body={o.message} className="max-w-prose border-l-2 pl-4 text-base/relaxed" />
          </section>
          {yes ? <Journey stages={a.stages} /> : null}
        </>
      ) : null}
    </CandidateShell>
  );
}

/** One application: what's happening now and every step in order, or the decision once it is out. */
export function ApplicationPage({ applicationId }: { applicationId: string }) {
  const app = useQuery({
    queryKey: ["applications", applicationId],
    queryFn: () => unwrap(api.GET("/v1/application/applications/mine/{application_id}", { params: { path: { application_id: applicationId } } })),
  });
  const a = app.data;
  if (a?.outcome_released && a.status !== "withdrawn") return <DecisionPage a={a} />;
  const s = a?.current_stage;
  const task = a?.status === "active" && s?.state === "action" ? TASKS[s.node_type] : undefined;
  return (
    <CandidateShell
      title={a?.listing_title ?? "Application"}
      back={{ title: "Applications", href: "/" }}
      head={{ description: a ? [a.company, `applied ${date(a.applied_at)}`].filter(Boolean).join(" · ") : null }}
      foot={
        a ? (
          <>
            <Button asChild variant="ghost">
              <Link to="/jobs/$listingId" params={{ listingId: a.listing_id }}>View job</Link>
            </Button>
            {task ? (
              <Button asChild className="max-sm:flex-1">
                <Link to={task.to} params={{ applicationId }}>
                  {running(s!) ? <Play aria-hidden /> : null}
                  {running(s!) ? task.resume : task.open}
                </Link>
              </Button>
            ) : a.status === "withdrawn" ? (
              <Button asChild variant="outline"><Link to="/jobs">Browse all roles</Link></Button>
            ) : null}
          </>
        ) : null
      }
    >
      {app.isPending ? (
        <Skeleton className="h-72" />
      ) : app.isError ? (
        <Note tone="destructive" title="Unable to load this application">
          {errorMessage(app.error)}
        </Note>
      ) : a ? (
        <>
          {a.existing ? <Note tone="info" title="You have already applied for this job. Your existing application is shown below." /> : null}
          {a.status === "withdrawn" ? (
            <Note tone="info" title="This application is closed">No further action will be taken, and you have nothing left to do.</Note>
          ) : (
            <>
              {a.current_stage ? <WhatNow a={a} /> : null}
              <section aria-labelledby="progress" className="flex flex-col gap-4 panel p-5">
                <div>
                  <h2 id="progress" className="type-section">Application progress</h2>
                  <p className="text-sm text-muted-foreground">All stages of the hiring process for this role.</p>
                </div>
                <ol aria-label="Application steps">
                  {a.stages.map((x, i) => (
                    <Step key={x.node_type} stage={x} last={i === a.stages.length - 1} />
                  ))}
                </ol>
              </section>
            </>
          )}
        </>
      ) : null}
    </CandidateShell>
  );
}
