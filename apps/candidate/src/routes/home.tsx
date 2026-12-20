import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BriefcaseBusiness, CalendarClock, Search } from "lucide-react";

import { Note } from "@hirevine/ui/blocks/note";
import { StageBadge } from "@hirevine/ui/blocks/stage-badge";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { errorMessage } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { date, dateTime } from "../lib/format";
import { unwrap } from "../lib/http";
import { CandidateShell } from "./shell";
import { StateBadge } from "./application";

/** My applications: one card per application with the current step, its status and any deadline. */
export function HomePage() {
  const state = useAuth();
  const apps = useQuery({ queryKey: ["applications"], queryFn: () => unwrap(api.GET("/v1/application/applications/mine")) });
  const name = state.status === "signed-in" ? state.user.display_name : "";
  return (
    <CandidateShell
      title="My applications"
      actions={
        <Button asChild variant="outline" size="sm">
          <Link to="/jobs">
            <Search aria-hidden />
            Find jobs
          </Link>
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <h2 className="font-heading text-3xl font-semibold tracking-tight">Hi, {name}</h2>
        {apps.isPending ? (
          <div className="grid gap-4">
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
                <Link to="/jobs">Find jobs</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-4">
            {apps.data.map((a) => (
              <Link key={a.id} to="/applications/$applicationId" params={{ applicationId: a.id }} className="group rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                <Card className="h-full transition-[background-color,box-shadow,translate] duration-150 group-hover:-translate-y-0.5 group-hover:bg-accent/40 group-hover:shadow-lg motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
                  <CardHeader>
                    <CardTitle>{a.listing_title}</CardTitle>
                    <CardDescription>
                      {a.company ? `${a.company} · ` : ""}Applied {date(a.applied_at)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    {a.status === "withdrawn" ? (
                      <Badge variant="secondary">Withdrawn</Badge>
                    ) : a.current_stage ? (
                      <>
                        <StageBadge type={a.current_stage.node_type} />
                        <StateBadge state={a.current_stage.state} text={a.current_stage.status_text} />
                        {a.current_stage.deadline && a.current_stage.state === "action" ? (
                          <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                            <CalendarClock className="size-4" aria-hidden />
                            Due {dateTime(a.current_stage.deadline)}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </CandidateShell>
  );
}
