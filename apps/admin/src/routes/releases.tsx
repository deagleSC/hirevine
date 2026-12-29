import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Section } from "@hirevine/ui/blocks/section";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

import { ObservabilityShell } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { Out, runStatus, StatusBadge } from "../components/status";

type Page = Schemas["AdminObservability"];

function Deployments({ page }: { page: Page }) {
  return (
    <Section title="Deployments" description="The 20 most recent, from Vercel.">
      {page.deployments_error ? <Note tone="warning" title="Vercel could not be reached, so recent deployments may be missing">{page.deployments_error}.</Note> : null}
      {!page.deployments_connected ? (
        <p className="text-sm text-muted-foreground">
          Vercel is not connected. To view deployments, configure <code className="font-mono text-xs">ADMIN_VENDOR_VERCEL_TOKEN</code> on the admin service.
        </p>
      ) : page.deployments.length ? (
        <TableCard className="flex-none"><Table fill>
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
        </Table></TableCard>
      ) : <Nothing title="No deployments yet" description="Deployments from Vercel appear here." />}
    </Section>
  );
}

function Workflows({ page }: { page: Page }) {
  return (
    <Section title="Checks and workflows" description="The latest run of each GitHub workflow on the main branch.">
      {page.workflows_error ? <Note tone="warning" title="GitHub could not be reached, so recent runs may be missing">{page.workflows_error}.</Note> : null}
      {page.workflows.length ? (
        <TableCard className="flex-none"><Table fill>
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
        </Table></TableCard>
      ) : page.workflows_error ? null : <Nothing title="No workflow runs yet" description="Runs on the main branch appear here." />}
    </Section>
  );
}

export function ReleasesPage() {
  const page = useObservability();
  return (
    <ObservabilityShell intro="Production deployments and the automated checks behind them.">
      <QueryState isPending={page.isPending} error={page.data ? null : page.error} label="releases" />
      {page.data ? (
        <div className="grid items-start gap-8 xl:grid-cols-2">
          <Deployments page={page.data} />
          <Workflows page={page.data} />
        </div>
      ) : null}
    </ObservabilityShell>
  );
}
