import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, RotateCw } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { errorMessage, unwrap, unwrapList, unwrapPage } from "@hirevine/web-core";
import { ShowMore, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { dateTime } from "../lib/format";

type Failure = Schemas["AdminFailure"];

const RESULT = {
  resolved: "Handled on retry",
  already_handled: "It had already been handled",
  failed: "It failed again",
} as const;

function RetryButton({ service, failure }: { service: string; failure: Failure }) {
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/admin/jobs/{service}/{failure_id}/retry", { params: { path: { service, failure_id: failure.id } } })),
    onSuccess: (r) => {
      if (r.status !== "failed") void queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
  const outcome = retry.error ? errorMessage(retry.error) : retry.data ? RESULT[retry.data.status] : null;
  return (
    <div className="flex items-center justify-end gap-2">
      {outcome ? (
        <span role="status" className={retry.error || retry.data?.status === "failed" ? "text-xs text-danger-foreground" : "text-xs text-muted-foreground"}>
          {outcome}
        </span>
      ) : null}
      <Button variant="outline" size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
        <RotateCw aria-hidden className={retry.isPending ? "animate-spin" : undefined} /> Retry
      </Button>
    </div>
  );
}

function Failures({ service, failed }: { service: string; failed: number }) {
  // The count is in the key, so a job that fails or clears while the page is open refreshes the rows.
  const { list, rows } = usePages(
    ["jobs", service, failed],
    (query) => unwrapPage(api.GET("/v1/admin/jobs/{service}/failures", { params: { path: { service }, query } })),
    { keepPrevious: true },
  );
  if (!rows) return <QueryState isPending={list.isPending} error={list.error} label="failed jobs" />;
  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Event</TableHead>
            <TableHead className="hidden md:table-cell">Consumer</TableHead>
            <TableHead className="hidden lg:table-cell">Error</TableHead>
            <TableHead className="hidden sm:table-cell">Failed</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((f) => (
            <TableRow key={f.id}>
              <TableCell className="font-mono text-xs">{f.event_type}</TableCell>
              <TableCell className="hidden md:table-cell">{f.consumer}</TableCell>
              <TableCell className="hidden max-w-xs truncate font-mono text-xs lg:table-cell" title={f.error}>
                {f.error}
              </TableCell>
              <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                {dateTime(f.failed_at)}
                {f.attempts > 1 ? ` · ${f.attempts} tries` : ""}
              </TableCell>
              <TableCell className="text-right">
                <RetryButton service={service} failure={f} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ShowMore list={list} />
    </>
  );
}

function ServiceCard({ jobs }: { jobs: Schemas["AdminServiceJobs"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="capitalize">{jobs.service}</CardTitle>
        <CardDescription>
          {jobs.reachable
            ? `${jobs.failed} failed · ${jobs.outbox_unsent} waiting to send${jobs.outbox_oldest ? ` since ${dateTime(jobs.outbox_oldest)}` : ""}`
            : "Not reachable"}
        </CardDescription>
        <CardAction>
          {!jobs.reachable ? (
            <Badge variant="destructive">Down</Badge>
          ) : jobs.failed ? (
            <Badge variant="warning">Needs a look</Badge>
          ) : (
            <Badge variant="success">
              <CircleCheck aria-hidden /> Healthy
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      {jobs.outbox_last_error || jobs.failed ? (
        <CardContent className="flex flex-col gap-4">
          {jobs.outbox_last_error ? (
            <Note tone="warning" title="The outbox couldn't send its last event">
              <span className="font-mono text-xs">{jobs.outbox_last_error}</span>
            </Note>
          ) : null}
          {jobs.failed ? <Failures service={jobs.service} failed={jobs.failed} /> : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

export function JobsPage() {
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => unwrapList(api.GET("/v1/admin/jobs")), refetchInterval: 30_000 });
  const failed = jobs.data?.reduce((n, s) => n + s.failed, 0) ?? 0;
  return (
    <AdminShell title="Jobs and events">
      <div className="flex flex-col gap-6">
        <PageIntro>Events a service couldn't handle after its retries, and events still waiting in an outbox. A retry runs the handler again; one that already succeeded is skipped.</PageIntro>
        <QueryState isPending={jobs.isPending} error={jobs.error} label="jobs" />
        {jobs.data && failed === 0 ? (
          <Nothing icon={CircleCheck} title="No failed jobs" description="Every event was handled. Outbox backlogs show on each service below." />
        ) : null}
        <div className="grid gap-6 lg:grid-cols-2">
          {jobs.data?.map((s) => <ServiceCard key={s.service} jobs={s} />)}
        </div>
      </div>
    </AdminShell>
  );
}
