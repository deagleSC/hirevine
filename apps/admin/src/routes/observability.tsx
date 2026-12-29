import { CircleX, Plug, Rocket, Server, Workflow } from "lucide-react";

import { Section } from "@hirevine/ui/blocks/section";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";

import { Attention, type AttentionItem } from "../components/attention";
import { AppLink } from "../components/link";
import { attentionItem, ObservabilityShell, useServices } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { VendorGrid } from "../components/vendor-grid";
import { inTrouble } from "../lib/integrations";

export function ObservabilityPage() {
  const page = useObservability();
  const services = useServices();
  const data = page.data;
  const down = services.data?.filter((s) => s.state === "down") ?? [];
  const failures = services.data?.reduce((n, s) => n + s.failures, 0) ?? 0;
  const latest = data?.deployments.find((d) => d.production);
  const items: AttentionItem[] = [
    ...down.map((s) => ({ id: s.service, icon: CircleX, title: `${s.service.charAt(0).toUpperCase()}${s.service.slice(1)} service`, detail: "It did not respond to the last check", action: "View services", href: "/observability/services", severe: true })),
    ...(data?.attention ?? []).map(attentionItem),
    ...(failures ? [{ id: "jobs", icon: Workflow, title: `${failures} failed ${failures === 1 ? "job" : "jobs"}`, detail: "Background work that stopped after its automatic retries", action: "Review and retry", href: "/observability/services" }] : []),
  ];
  return (
    <ObservabilityShell intro="Platform health across integrations, services and releases.">
      <QueryState isPending={page.isPending} error={data ? null : page.error} label="platform health" />
      {data ? (
        <>
          <Attention items={items} clear={services.data ? "All monitored systems are operating normally." : "No integration or release issues. Services are still being checked."} />
          <FigureStrip>
            <StatCard label="Integrations" icon={Plug} value={`${data.vendors.filter((v) => !inTrouble(v)).length} of ${data.vendors.length}`} hint="Without a known issue" />
            <StatCard label="Services" icon={Server} value={services.data ? `${services.data.length - down.length} of ${services.data.length}` : services.error ? "–" : "Checking"} hint="Responding to requests" />
            <StatCard label="Failed jobs" icon={Workflow} value={services.data ? failures : "–"} hint={services.data ? `${services.data.reduce((n, s) => n + s.outbox_unsent, 0)} events waiting to send` : "Waiting for the services"} />
            <StatCard label="Latest release" icon={Rocket} value={latest ? <TimeAgo at={latest.at} /> : "–"} hint={latest ? latest.project : "Vercel is not connected"} />
          </FigureStrip>
          <Section title="Integrations" action={<Button asChild variant="outline" size="sm"><AppLink href="/observability/integrations">View all details</AppLink></Button>}>
            <VendorGrid vendors={data.vendors} />
          </Section>
        </>
      ) : null}
    </ObservabilityShell>
  );
}
