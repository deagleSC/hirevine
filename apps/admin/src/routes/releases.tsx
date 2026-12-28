import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

import { ObservabilityShell } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { Out, runStatus, StatusBadge } from "../components/status";

type Page = Schemas["AdminObservability"];

function Deployments({ page }: { page: Page }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Deployments</CardTitle>
        <CardDescription>The 20 most recent, from Vercel.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {page.deployments_error ? <Note tone="warning" title="Vercel couldn't be reached, so newer deployments may be missing">{page.deployments_error}.</Note> : null}
        {!page.deployments_connected ? (
          <p className="text-sm text-muted-foreground">
            Vercel is not connected. To show deployments, set <code className="font-mono text-xs">ADMIN_VENDOR_VERCEL_TOKEN</code> on the admin service.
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
                  <TableCell><StatusBadge status={d.state} /></TableCell>
                  <TableCell className="hidden max-w-xs truncate sm:table-cell" title={d.message}>{d.message || "–"}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground"><TimeAgo at={d.at} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : <p className="text-sm text-muted-foreground">Nothing to show yet.</p>}
      </CardContent>
    </Card>
  );
}

function Workflows({ page }: { page: Page }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Checks and workflows</CardTitle>
        <CardDescription>The latest run of each GitHub workflow on the main branch.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {page.workflows_error ? <Note tone="warning" title="GitHub couldn't be reached, so newer runs may be missing">{page.workflows_error}.</Note> : null}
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
                  <TableCell><StatusBadge status={runStatus(w)} /></TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground"><TimeAgo at={w.at} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : page.workflows_error ? null : <p className="text-sm text-muted-foreground">Nothing to show yet.</p>}
      </CardContent>
    </Card>
  );
}

export function ReleasesPage() {
  const page = useObservability();
  return (
    <ObservabilityShell intro="Production deployments and the automated checks behind them.">
      <QueryState isPending={page.isPending} error={page.data ? null : page.error} label="releases" />
      {page.data ? (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Deployments page={page.data} />
          <Workflows page={page.data} />
        </div>
      ) : null}
    </ObservabilityShell>
  );
}
