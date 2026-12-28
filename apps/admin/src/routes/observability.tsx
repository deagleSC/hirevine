import { CircleX, Plug, Rocket, Server, Workflow } from "lucide-react";

import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";

import { Attention, type AttentionItem } from "../components/attention";
import { AppLink } from "../components/link";
import { attentionItem, ObservabilityShell, useServices } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { StatusBadge } from "../components/status";
import { FigureLine } from "../components/vendor-figure";
import { headline, inTrouble, type Vendor } from "../lib/integrations";

/** Each integration in one tile: how it is and the figure closest to its limit. The details are a click away. */
function AtAGlance({ vendors }: { vendors: Vendor[] }) {
  return (
    <section aria-labelledby="integrations" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="integrations" className="text-lg font-semibold">Integrations</h2>
        <AppLink href="/observability/integrations" className="text-sm text-link hover:opacity-80">View all details</AppLink>
      </div>
      <ul className="motion-list grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 xl:grid-cols-3">
        {vendors.map((v) => {
          const figure = headline(v);
          return (
            <li key={v.key} className="bg-card text-card-foreground">
              <AppLink href={`/observability/integrations#${v.key}`} className="flex h-full flex-col gap-3 p-4 outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-medium">{v.name}</span>
                  <StatusBadge status={v.health} />
                </span>
                {figure ? <FigureLine vendor={v} figure={figure} /> : null}
              </AppLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ObservabilityPage() {
  const page = useObservability();
  const services = useServices();
  const data = page.data;
  const down = services.data?.filter((s) => s.state === "down") ?? [];
  const failures = services.data?.reduce((n, s) => n + s.failures, 0) ?? 0;
  const latest = data?.deployments.find((d) => d.production);
  const items: AttentionItem[] = [
    ...down.map((s) => ({ id: s.service, icon: CircleX, title: `${s.service.charAt(0).toUpperCase()}${s.service.slice(1)} service`, detail: "It didn't respond to the last check", action: "View services", href: "/observability/services", severe: true })),
    ...(data?.attention ?? []).map(attentionItem),
    ...(failures ? [{ id: "jobs", icon: Workflow, title: `${failures} failed ${failures === 1 ? "job" : "jobs"}`, detail: "Background work that stopped after its automatic retries", action: "Review and retry", href: "/observability/services" }] : []),
  ];
  return (
    <ObservabilityShell intro="Platform health across integrations, services and releases.">
      <QueryState isPending={page.isPending} error={data ? null : page.error} label="platform health" />
      {data ? (
        <>
          <Attention items={items} clear={services.data ? "All monitored systems are operating normally." : "No integration or release issues. Services are still being checked."} />
          <div className="motion-list grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Integrations" icon={Plug} value={`${data.vendors.filter((v) => !inTrouble(v)).length} of ${data.vendors.length}`} hint="Without a known issue" />
            <StatCard label="Services" icon={Server} value={services.data ? `${services.data.length - down.length} of ${services.data.length}` : services.error ? "–" : "Checking"} hint="Responding to requests" />
            <StatCard label="Failed jobs" icon={Workflow} value={services.data ? failures : "–"} hint={services.data ? `${services.data.reduce((n, s) => n + s.outbox_unsent, 0)} events waiting to send` : "Waiting for the services"} />
            <StatCard label="Latest release" icon={Rocket} value={latest ? <TimeAgo at={latest.at} /> : "–"} hint={latest ? latest.project : "Vercel is not connected"} />
          </div>
          <AtAGlance vendors={data.vendors} />
        </>
      ) : null}
    </ObservabilityShell>
  );
}
