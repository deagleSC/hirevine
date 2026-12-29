import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Activity, CircleAlert, Inbox, LifeBuoy, Plug, Server, Sparkles } from "lucide-react";

import { Section } from "@hirevine/ui/blocks/section";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { Button } from "@hirevine/ui/components/button";
import { Table } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { Attention, type AttentionItem } from "../components/attention";
import { AuditRows } from "../components/audit-table";
import { AdminShell, useNewEnquiries, useObservability, useSupportWaiting } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { inr } from "../lib/format";
import { inTrouble } from "../lib/integrations";

export function HomePage() {
  const overview = useQuery({ queryKey: ["overview"], queryFn: () => unwrap(api.GET("/v1/admin/overview")), refetchInterval: 30_000 });
  const waiting = useSupportWaiting();
  const enquiries = useNewEnquiries();
  const health = useObservability().data;
  const o = overview.data;
  const items: AttentionItem[] = [];
  if (o?.services_down.length) {
    items.push({ id: "services", icon: Server, title: `Services not responding: ${o.services_down.join(", ")}`, detail: "Their failed jobs are not counted below until they respond", action: "View services", href: "/observability/services", severe: true });
  }
  if (o && !o.ai_today.allowed && o.ai_today.scope === "platform") {
    items.push({ id: "budget", icon: Sparkles, title: "Today's platform AI budget has been used", detail: "New AI work resumes at midnight IST, or when you raise the budget", action: "Review budget", href: "/ai-usage", severe: true });
  }
  if (waiting) items.push({ id: "support", icon: LifeBuoy, title: `${waiting} support ${waiting === 1 ? "request" : "requests"} awaiting a reply`, detail: "From candidates, hiring teams and visitors", action: "Open inbox", href: "/support" });
  if (enquiries) items.push({ id: "enquiries", icon: Inbox, title: `${enquiries} new ${enquiries === 1 ? "enquiry" : "enquiries"} to follow up`, detail: "From organisations interested in Hirevine", action: "View enquiries", href: "/enquiries" });
  if (o?.open_failures) items.push({ id: "jobs", icon: CircleAlert, title: `${o.open_failures} failed ${o.open_failures === 1 ? "job" : "jobs"}`, detail: "Background work that stopped after its automatic retries", action: "Review and retry", href: "/observability/services" });
  if (health?.attention.length) items.push({ id: "platform", icon: Activity, title: `${health.attention.length} platform ${health.attention.length === 1 ? "alert" : "alerts"}`, detail: [...new Set(health.attention.map((a) => a.title))].join(", "), action: "View observability", href: "/observability", severe: health.attention.some((a) => a.severe) });
  return (
    <AdminShell title="Overview" head={{ title: "Admin overview", description: "Platform status, spend and recent admin activity." }}>
        <QueryState isPending={overview.isPending} error={overview.error} label="overview" />
        {o ? (
          <>
            <Attention items={items} clear="No action is required. New requests and platform alerts will appear here." />
            <FigureStrip>
              <StatCard
                label="AI spend today"
                icon={Sparkles}
                value={inr(o.ai_today.platform_spent_inr)}
                meter={{ used: o.ai_today.platform_spent_inr, limit: o.ai_today.platform_limit_inr, unit: "rupees", format: inr }}
                hint={<Link to="/ai-usage" className="text-link hover:opacity-80">View usage by task</Link>}
              />
              <StatCard
                label="Failed jobs"
                icon={CircleAlert}
                value={o.open_failures}
                hint={o.open_failures ? <Link to="/observability/services" className="text-link hover:opacity-80">Review and retry</Link> : "None outstanding"}
              />
              <StatCard
                label="Integrations"
                icon={Plug}
                value={health ? `${health.vendors.filter((v) => !inTrouble(v)).length} of ${health.vendors.length}` : "–"}
                hint={<Link to="/observability/integrations" className="text-link hover:opacity-80">View integrations</Link>}
              />
              <StatCard
                label="Services"
                icon={Server}
                value={o.services_down.length ? `${o.services_down.length} down` : "Operational"}
                hint={o.services_down.length ? o.services_down.join(", ") : "All services are responding"}
              />
            </FigureStrip>
            <Section
              title="Recent admin activity"
              action={
                <Button asChild variant="outline" size="sm">
                  <Link to="/audit">View audit log</Link>
                </Button>
              }
            >
              {o.recent.length ? (
                <TableCard className="flex-none"><Table fill><AuditRows items={o.recent} compact /></Table></TableCard>
              ) : (
                <Nothing title="No admin activity yet" description="Quota and limit changes, suspensions and moderation appear here." />
              )}
            </Section>
          </>
        ) : null}
    </AdminShell>
  );
}
