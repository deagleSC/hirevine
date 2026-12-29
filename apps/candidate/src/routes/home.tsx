import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleCheck, Search } from "lucide-react";
import { useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { STAGES } from "@hirevine/ui/blocks/stage-badge";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { StepBar } from "@hirevine/ui/blocks/task";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyArt, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { dateTime, duration, timeLeft } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrapAll } from "@hirevine/web-core";
import { usePageParam } from "@hirevine/web-core/pages";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { date } from "../lib/format";
import { finished, running, shortExpect, TASKS, yourTurn, type Application } from "../lib/next";
import { StateBadge } from "./application";
import { CandidateShell } from "./shell";

/** One application: where it stands, how far along it is, and when to expect news. */
function Row({ a }: { a: Application }) {
  const s = a.current_stage;
  const done = finished(a);
  const at = Math.max(0, a.stages.findIndex((x) => x.node_type === s?.node_type));
  const when = done ? null : s?.state === "review" || s?.state === "waiting" ? shortExpect(a) : null;
  return (
    <li>
      <Link
        to="/applications/$applicationId"
        params={{ applicationId: a.id }}
        className="flex h-full flex-col gap-3 panel p-5 transition-colors outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex items-start justify-between gap-4">
          <span className="min-w-0">
            <span className="block type-section">{a.listing_title}</span>
            <span className="block text-sm text-muted-foreground">
              {[a.company, done ? `Applied ${date(a.applied_at)}` : s ? STAGES[s.node_type].label : null, when].filter(Boolean).join(" · ")}
            </span>
          </span>
          {a.status === "withdrawn" ? (
            <Badge variant="muted">Withdrawn</Badge>
          ) : a.outcome_released ? (
            <Badge variant="info">
              <CircleCheck aria-hidden /> Decision available
            </Badge>
          ) : s ? (
            <StateBadge state={s.state} text={s.status_text} />
          ) : null}
        </span>
        {!done && s ? <StepBar done={at} total={a.stages.length} className="mt-auto" /> : null}
      </Link>
    </li>
  );
}

/** A task that waits on the candidate, by when, and the way to it. It is yellow only inside its last three days. */
function Todo({ a }: { a: Application }) {
  const s = a.current_stage!;
  const task = TASKS[s.node_type]!;
  const now = running(s);
  const soon = now || (s.deadline != null && new Date(s.deadline).getTime() - Date.now() < 3 * 86_400_000);
  return (
    <Note
      tone={soon ? "warning" : "info"}
      title={now ? `${task.title} in progress` : s.deadline ? `${task.title}: ${task.verb.toLowerCase()} ${dateTime(s.deadline)}` : task.title}
      action={
        <Button asChild size="sm" variant="outline">
          <Link to={task.to} params={{ applicationId: a.id }}>
            {now ? "Resume" : "Open"}<span className="sr-only">: {task.title}, {a.listing_title}</span>
          </Link>
        </Button>
      }
    >
      {[a.listing_title, a.company, !now && s.deadline ? timeLeft(s.deadline) : null, !now && s.minutes ? (task.work === "timed" ? `${duration(s.minutes)}, timed` : `about ${duration(s.minutes)} of work`) : null].filter(Boolean).join(" · ")}
    </Note>
  );
}

const SIZE = 10;

/** Applications: what waits on the candidate and by when, then every application, open ones first. */
export function HomePage() {
  const state = useAuth();
  // All of them, not a page: a deadline on an older application must not be missed.
  const apps = useQuery({
    queryKey: ["applications"],
    queryFn: () => unwrapAll((query) => api.GET("/v1/application/applications/mine", { params: { query } })),
  });
  const name = state.status === "signed-in" ? state.user.display_name.split(" ")[0] : "";
  const all = apps.data ?? [];
  const todo = yourTurn(all);
  const active = all.filter((a) => !finished(a));
  const closed = all.filter(finished);
  const [picked, setShow] = useState<"active" | "closed" | null>(null);
  const show = picked ?? (active.length || !closed.length ? "active" : "closed");
  const [at, go] = usePageParam(show);
  const shown = show === "active" ? active : closed;
  const page = Math.min(at, Math.max(1, Math.ceil(shown.length / SIZE)));
  const rows = shown.slice((page - 1) * SIZE, page * SIZE);
  return (
    <CandidateShell
      title="Applications"
      head={{
        title: `Hi ${name}`,
        description: !apps.data ? null : !all.length ? "Your applications and their next steps appear here." : todo.length === 0 ? "There is nothing for you to do right now." : todo.length === 1 ? "One thing needs you." : `${todo.length} things need you.`,
      }}
    >
      {apps.isPending ? (
        <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading your applications">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : apps.isError ? (
        <Note tone="destructive" title="Unable to load your applications">
          {errorMessage(apps.error)}
        </Note>
      ) : all.length === 0 ? (
        <Empty>
          <EmptyArt kind="grow" />
          <EmptyHeader>
            <EmptyTitle>No applications yet</EmptyTitle>
            <EmptyDescription>When you apply for a job, its stages and deadlines appear here.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild>
              <Link to="/jobs">
                <Search aria-hidden /> Find jobs
              </Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          {todo.length ? (
            <section aria-label="Needs you" className="flex flex-col gap-3">
              {todo.map((a) => <Todo key={a.id} a={a} />)}
            </section>
          ) : null}
          <section aria-labelledby="applications" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
              <h2 id="applications" className="type-section">Applications</h2>
              <Toggle label="Show" value={show} onChange={setShow} options={[{ value: "active", label: "Active", count: active.length }, { value: "closed", label: "Closed", count: closed.length }]} />
            </div>
            {rows.length ? (
              <ul className={cn("motion-list grid gap-4", rows.length > 1 && "md:grid-cols-2")}>
                {rows.map((a) => <Row key={a.id} a={a} />)}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{show === "active" ? "No active applications." : "No closed applications."}</p>
            )}
            <TablePager page={page} pageSize={SIZE} total={shown.length} onPage={go} label="Pages of applications"> applications</TablePager>
          </section>
        </>
      )}
    </CandidateShell>
  );
}
