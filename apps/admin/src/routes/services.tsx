import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCw } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Section } from "@hirevine/ui/blocks/section";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { errorMessage, unwrap, unwrapList } from "@hirevine/web-core";
import { usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { ObservabilityShell, useServices } from "../components/observability-shell";
import { QueryState } from "../components/states";
import { StatusBadge } from "../components/status";
import { dateTime } from "../lib/format";

type Failure = Schemas["AdminFailure"];

const RESULT = {
  resolved: "Completed",
  already_handled: "Already completed",
  failed: "Failed again",
} as const;

function RetryButton({ service, failure }: { service: string; failure: Failure }) {
  const queryClient = useQueryClient();
  const retry = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/admin/jobs/{service}/{failure_id}/retry", { params: { path: { service, failure_id: failure.id } } })),
    onSuccess: (r) => {
      if (r.status === "failed") return;
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      void queryClient.invalidateQueries({ queryKey: ["observability", "services"] });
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
  const { list, rows, pager } = usePages(
    ["jobs", service, failed],
    (query) => unwrap(api.GET("/v1/admin/jobs/{service}/failures", { params: { path: { service }, query } })),
    { pageSize: 10, param: `${service}_page` },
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
      {pager.total > pager.pageSize ? <TablePager {...pager} label={`Pages of failed jobs in ${service}`} /> : null}
    </>
  );
}

/** Work that stopped after its retries, and events a service can't send, for the services that have any. */
function BackgroundJobs() {
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => unwrapList(api.GET("/v1/admin/jobs")), refetchInterval: 30_000 });
  const stuck = jobs.data?.filter((s) => s.failed || s.outbox_last_error) ?? [];
  const unread = jobs.data?.filter((s) => !s.reachable).map((s) => s.service) ?? [];
  return (
    <Section title="Failed jobs" description="Background work that stopped after its automatic retries. Retrying a job that has already completed has no effect.">
      <QueryState isPending={jobs.isPending} error={jobs.data ? null : jobs.error} label="failed jobs" />
      {unread.length ? <Note tone="warning" title={`Not included, because they did not respond: ${unread.join(", ")}`} /> : null}
      {jobs.data && !stuck.length ? (
        <Note tone="success" title="No failed jobs. Background work is completing normally." />
      ) : null}
      {stuck.map((s) => (
        <section key={s.service} aria-label={`Failed jobs in ${s.service}`} className="flex flex-col gap-3 panel p-4 md:p-6">
          <h3 className="font-medium"><span className="capitalize">{s.service}</span> <span className="font-normal text-muted-foreground tabular-nums">{s.failed}</span></h3>
          {s.outbox_last_error ? (
            <Note tone="warning" title="The last event could not be sent">
              <span className="font-mono text-xs">{s.outbox_last_error}</span>
            </Note>
          ) : null}
          {s.failed ? <Failures service={s.service} failed={s.failed} /> : null}
        </section>
      ))}
    </Section>
  );
}

const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function Services() {
  const services = useServices();
  return (
    <Section title="Service health" description="Response times include the database. A service that has been idle takes a few seconds to start.">
      <QueryState isPending={services.isPending} error={services.data ? null : services.error} label="services" />
      {services.data ? (
        <TableCard className="flex-none"><Table fill>
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Response time</TableHead>
              <TableHead className="text-right">Failed jobs</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Events waiting</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.data.map((s) => (
              <TableRow key={s.service} className={s.state === "down" || s.failures ? "bg-note-warning" : undefined}>
                <TableCell className="font-medium capitalize">{s.service}</TableCell>
                <TableCell><StatusBadge status={s.state} /></TableCell>
                <TableCell className="text-right tabular-nums">{s.ms === null ? "–" : seconds(s.ms)}</TableCell>
                <TableCell className="text-right tabular-nums">{s.state === "down" ? "–" : s.failures}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {s.state === "down" ? "–" : s.outbox_unsent}
                  {s.outbox_oldest ? <span className="text-muted-foreground"> since <TimeAgo at={s.outbox_oldest} /></span> : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table></TableCard>
      ) : null}
    </Section>
  );
}

export function ServicesPage() {
  return (
    <ObservabilityShell intro="Hirevine's own services and the background jobs they run.">
      <BackgroundJobs />
      <Services />
    </ObservabilityShell>
  );
}
