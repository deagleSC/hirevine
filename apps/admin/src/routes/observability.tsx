import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleCheck, CircleHelp, CircleX, ExternalLink, RotateCw, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { AdminShell, PageIntro, useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { VendorFigure } from "../components/vendor-figure";
import { unwrap } from "../lib/http";

type Page = Schemas["AdminObservability"];
type Vendor = Schemas["AdminVendor"];
type Tone = "success" | "warning" | "destructive" | "secondary";

function State({ tone, icon: Icon, children }: { tone: Tone; icon: LucideIcon; children: ReactNode }) {
  return (
    <Badge variant={tone}>
      <Icon aria-hidden /> {children}
    </Badge>
  );
}

const HEALTH: Record<Vendor["health"], ReactNode> = {
  ok: <State tone="success" icon={CircleCheck}>Working</State>,
  degraded: <State tone="warning" icon={TriangleAlert}>Degraded</State>,
  down: <State tone="destructive" icon={CircleX}>Down</State>,
  unknown: <State tone="secondary" icon={CircleHelp}>Unknown</State>,
};

const SERVICE: Record<Schemas["AdminServiceHealth"]["state"], ReactNode> = {
  ok: <State tone="success" icon={CircleCheck}>Working</State>,
  slow: <State tone="warning" icon={TriangleAlert}>Slow</State>,
  down: <State tone="destructive" icon={CircleX}>Down</State>,
};

const BUILD: Record<Schemas["AdminDeployment"]["state"], ReactNode> = {
  live: <State tone="success" icon={CircleCheck}>Live</State>,
  failed: <State tone="destructive" icon={CircleX}>Failed</State>,
  cancelled: <State tone="secondary" icon={CircleHelp}>Cancelled</State>,
  building: <State tone="secondary" icon={RotateCw}>Building</State>,
};

function runState(result: string) {
  if (result === "success") return <State tone="success" icon={CircleCheck}>Passed</State>;
  if (["failure", "timed_out", "startup_failure"].includes(result)) return <State tone="destructive" icon={CircleX}>Failed</State>;
  if (result === "running") return <State tone="secondary" icon={RotateCw}>Running</State>;
  return <State tone="secondary" icon={CircleHelp}>{result === "skipped" ? "Skipped" : "Cancelled"}</State>;
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link hover:opacity-80">
      {children} <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function VendorRow({ vendor: v }: { vendor: Vendor }) {
  return (
    <li className="grid gap-4 border-b p-4 last:border-b-0 md:p-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8">
      <div className="flex flex-col items-start gap-2">
        <h3 className="font-semibold">{v.name}</h3>
        <p className="text-sm text-muted-foreground">{v.purpose}</p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {HEALTH[v.health]}
          <span className="text-muted-foreground">{v.health_text}</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Out href={v.dashboard_url}>Dashboard<span className="sr-only"> of {v.name}</span></Out>
          <Out href={v.status_url}>Status page<span className="sr-only"> of {v.name}</span></Out>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {v.figures.length ? (
          <ul aria-label={`Limits of ${v.name}`} className="flex flex-col gap-4">
            {v.figures.map((f) => <VendorFigure key={f.key} vendor={v} figure={f} />)}
          </ul>
        ) : null}
        {v.note ? <p className="text-sm text-muted-foreground">{v.note}.</p> : null}
        {v.missing_setting ? (
          <p className="text-xs text-muted-foreground">
            Typed in by hand until the admin service has <code className="font-mono">{v.missing_setting}</code>.
          </p>
        ) : null}
      </div>
    </li>
  );
}

function Deployments({ page }: { page: Page }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recent deployments</CardTitle>
        <CardDescription>From Vercel, newest first.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {page.deployments_error ? <Note tone="warning" title="Vercel didn't tell us about newer ones">{page.deployments_error}.</Note> : null}
        {!page.deployments_connected ? (
          <p className="text-sm text-muted-foreground">
            They show here once the admin service has <code className="font-mono text-xs">ADMIN_VENDOR_VERCEL_TOKEN</code>. Until then, a failed one shows as a failed deploy-production run.
          </p>
        ) : page.deployments.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="hidden sm:table-cell">Change</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.deployments.map((d) => (
                <TableRow key={`${d.project} ${d.at}`}>
                  <TableCell>
                    {d.url ? <Out href={d.url}>{d.project}</Out> : d.project}
                    {d.production ? null : <span className="text-muted-foreground"> (preview)</span>}
                  </TableCell>
                  <TableCell>{BUILD[d.state]}</TableCell>
                  <TableCell className="hidden max-w-xs truncate sm:table-cell" title={d.message}>{d.message || "–"}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground"><TimeAgo at={d.at} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : <p className="text-sm text-muted-foreground">None to show.</p>}
      </CardContent>
    </Card>
  );
}

function Workflows({ page }: { page: Page }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Checks and releases</CardTitle>
        <CardDescription>The latest run of each GitHub workflow on main.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {page.workflows_error ? <Note tone="warning" title="GitHub didn't tell us about newer runs">{page.workflows_error}.</Note> : null}
        {page.workflows.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Workflow</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.workflows.map((w) => (
                <TableRow key={w.name}>
                  <TableCell><Out href={w.url}>{w.name}</Out></TableCell>
                  <TableCell>{runState(w.result)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground"><TimeAgo at={w.at} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : page.workflows_error ? null : <p className="text-sm text-muted-foreground">None to show.</p>}
      </CardContent>
    </Card>
  );
}

const seconds = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function Services() {
  const services = useQuery({ queryKey: ["observability", "services"], queryFn: () => unwrap(api.GET("/v1/admin/observability/services")), staleTime: 60_000 });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Our services</CardTitle>
        <CardDescription>
          How long each took to answer just now, with its database. One nobody has used for a while takes a few seconds to wake.
        </CardDescription>
        <CardAction>
          <Link to="/jobs" className="text-sm text-link hover:opacity-80">Failed jobs</Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        <QueryState isPending={services.isPending} error={services.data ? null : services.error} label="services" />
        {services.data ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Answered in</TableHead>
                <TableHead className="text-right">Failed jobs</TableHead>
                <TableHead className="text-right">Events waiting</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.data.map((s) => (
                <TableRow key={s.service}>
                  <TableCell className="capitalize">{s.service}</TableCell>
                  <TableCell>{SERVICE[s.state]}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.ms === null ? "–" : seconds(s.ms)}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.state === "down" ? "–" : s.failures}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.state === "down" ? "–" : s.outbox_unsent}
                    {s.outbox_oldest ? <span className="text-muted-foreground"> since <TimeAgo at={s.outbox_oldest} /></span> : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** What the page can't vouch for, so a quiet page isn't taken for a clean one. */
function Unseen({ vendors }: { vendors: Vendor[] }) {
  const health = vendors.filter((v) => v.health === "unknown").map((v) => v.name);
  const figures = vendors.flatMap((v) => v.figures).filter((f) => f.value === null || f.old).length;
  if (!health.length && !figures) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {health.length ? `We don't know how these are doing: ${health.join(", ")}. ` : null}
      {figures ? `${figures} ${figures === 1 ? "figure is" : "figures are"} missing or out of date.` : null}
    </p>
  );
}

export function ObservabilityPage() {
  const queryClient = useQueryClient();
  const page = useObservability();
  const again = useMutation({
    mutationFn: () => unwrap(api.GET("/v1/admin/observability", { params: { query: { again: true } } })),
    onSuccess: (data) => {
      queryClient.setQueryData(["observability"], data);
      void queryClient.invalidateQueries({ queryKey: ["observability", "services"] });
    },
  });
  const data = page.data;
  return (
    <AdminShell
      title="Observability"
      actions={
        <Button variant="outline" size="sm" disabled={again.isPending || page.isPending} onClick={() => again.mutate()}>
          <RotateCw aria-hidden className={again.isPending ? "animate-spin" : undefined} /> Check again
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <PageIntro aside={data?.checked_at ? <span className="text-sm text-muted-foreground">Checked <TimeAgo at={data.checked_at} /></span> : null}>
          The vendors we run on, what we have used of their limits, and how our own releases and services are doing.
        </PageIntro>
        {again.error ? <Note tone="danger" title={errorMessage(again.error)} /> : null}
        <QueryState isPending={page.isPending} error={data ? null : page.error} label="vendors" />
        {data ? (
          <>
            {data.problems.length ? (
              <Note tone="warning" title={data.problems.length === 1 ? "One thing needs a look" : `${data.problems.length} things need a look`}>
                <ul className="list-disc pl-4">
                  {data.problems.map((p) => <li key={p}>{p}</li>)}
                </ul>
              </Note>
            ) : (
              <Note tone="success" title="Nothing we can see needs a look" />
            )}
            <Unseen vendors={data.vendors} />
            <section aria-labelledby="vendors" className="flex flex-col gap-3">
              <h2 id="vendors" className="text-lg font-semibold">Vendors</h2>
              <ul className="rounded-xl border bg-card text-card-foreground">
                {data.vendors.map((v) => <VendorRow key={v.key} vendor={v} />)}
              </ul>
            </section>
            <div className="grid items-start gap-6 xl:grid-cols-2">
              <Deployments page={data} />
              <Workflows page={data} />
            </div>
          </>
        ) : null}
        <Services />
      </div>
    </AdminShell>
  );
}
