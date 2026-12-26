import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BriefcaseBusiness, ChevronRight, CircleCheck, Search } from "lucide-react";

import { NeedsYou } from "@hirevine/ui/blocks/needs-you";
import { Note } from "@hirevine/ui/blocks/note";
import { STAGES } from "@hirevine/ui/blocks/stage-badge";
import { StepBar, TaskTime } from "@hirevine/ui/blocks/task";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { errorMessage, unwrapAll } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { date } from "../lib/format";
import { finished, running, shortExpect, TASKS, yourTurn, type Application } from "../lib/next";
import { StateBadge } from "./application";
import { CandidateShell, Link as ShellLink } from "./shell";

/** One application as a whole-row link: where it stands, how far along it is, and when to expect news. */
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
        className="flex items-center gap-4 p-4 outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <span className="min-w-0">
              <span className="block font-medium">{a.listing_title}</span>
              <span className="block text-sm text-muted-foreground">
                {a.company ? `${a.company} · ` : ""}Applied {date(a.applied_at)}
              </span>
            </span>
            {a.status === "withdrawn" ? (
              <Badge variant="secondary">Withdrawn</Badge>
            ) : a.outcome_released ? (
              <Badge variant="info">
                <CircleCheck aria-hidden /> Decision and feedback ready
              </Badge>
            ) : s ? (
              <StateBadge state={s.state} text={s.status_text} />
            ) : null}
          </span>
          {!done && s ? (
            <>
              <StepBar done={at} total={a.stages.length} className="max-w-sm" />
              <span className="text-sm text-muted-foreground">
                {STAGES[s.node_type].label}
                {when ? `. ${when}.` : ""}
              </span>
            </>
          ) : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

function List({ title, apps }: { title: string; apps: Application[] }) {
  if (!apps.length) return null;
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="type-section">{title}</h2>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {apps.map((a) => (
          <Row key={a.id} a={a} />
        ))}
      </ul>
    </section>
  );
}

/** My applications: what waits on the candidate and by when, then every application, open ones first. */
export function HomePage() {
  const state = useAuth();
  // All of them, not a page: "Your turn" would miss a deadline on an older application.
  const apps = useQuery({
    queryKey: ["applications"],
    queryFn: () => unwrapAll((query) => api.GET("/v1/application/applications/mine", { params: { query } })),
  });
  const name = state.status === "signed-in" ? state.user.display_name.split(" ")[0] : "";
  const todo = yourTurn(apps.data ?? []);
  return (
    <CandidateShell title="My applications">
      <div className="flex flex-col gap-8">
        {apps.isPending ? (
          <div className="motion-list grid gap-4">
            <Skeleton className="h-36" />
            <Skeleton className="h-36" />
          </div>
        ) : apps.isError ? (
          <Note tone="danger" title="Couldn't load your applications">
            {errorMessage(apps.error)}
          </Note>
        ) : apps.data.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BriefcaseBusiness aria-hidden />
              </EmptyMedia>
              <EmptyTitle>No applications yet</EmptyTitle>
              <EmptyDescription>When you apply to a job on Hirevine, every step and its deadline shows up here.</EmptyDescription>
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
            {apps.data.some((a) => !finished(a)) ? (
              <section aria-label="Your turn" className="flex flex-col gap-3">
                <h2 className="type-section">
                  Hi {name}, {todo.length === 0 ? "nothing needs you right now" : todo.length === 1 ? "one thing needs you" : `${todo.length} things need you`}
                </h2>
                <NeedsYou
                  Link={ShellLink}
                  empty="You're up to date. The hiring teams have what they need, and you'll get a notification when a step opens or a decision is out."
                  items={todo.map((a) => {
                    const s = a.current_stage!;
                    const task = TASKS[s.node_type]!;
                    return {
                      id: a.id,
                      icon: STAGES[s.node_type].icon,
                      title: running(s) ? `${task.title} is running` : task.title,
                      detail: (
                        <span className="flex flex-col gap-1">
                          <span>{[a.listing_title, a.company].filter(Boolean).join(" · ")}</span>
                          {running(s) ? null : <TaskTime deadline={s.deadline} minutes={s.minutes} verb={task.verb} work={task.work} />}
                        </span>
                      ),
                      action: running(s) ? "Go back to it" : "Open",
                      href: task.to.replace("$applicationId", a.id),
                    };
                  })}
                />
              </section>
            ) : null}
            <List title="In progress" apps={apps.data.filter((a) => !finished(a))} />
            <List title="Finished" apps={apps.data.filter(finished)} />
          </>
        )}
      </div>
    </CandidateShell>
  );
}
