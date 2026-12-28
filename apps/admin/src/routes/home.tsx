import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Activity, CircleAlert, Inbox, LifeBuoy, Plug, ScrollText, Server, Sparkles } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { Attention, type AttentionItem } from "../components/attention";
import { AuditTable } from "../components/audit-table";
import { AdminShell, PageIntro, useNewEnquiries, useObservability, useSupportWaiting } from "../components/shell";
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
    items.push({ id: "budget", icon: Sparkles, title: "The platform AI budget for today is used up", detail: "New AI work resumes at midnight IST, or when you raise the budget", action: "Review budget", href: "/ai-usage", severe: true });
  }
  if (waiting) items.push({ id: "support", icon: LifeBuoy, title: `${waiting} support ${waiting === 1 ? "request" : "requests"} awaiting a reply`, detail: "From candidates, hiring teams and visitors", action: "Open inbox", href: "/support" });
  if (enquiries) items.push({ id: "enquiries", icon: Inbox, title: `${enquiries} new ${enquiries === 1 ? "enquiry" : "enquiries"} to follow up`, detail: "From organisations interested in Hirevine", action: "View enquiries", href: "/enquiries" });
  if (o?.open_failures) items.push({ id: "jobs", icon: CircleAlert, title: `${o.open_failures} failed ${o.open_failures === 1 ? "job" : "jobs"}`, detail: "Background work that stopped after its automatic retries", action: "Review and retry", href: "/observability/services" });
  if (health?.attention.length) items.push({ id: "platform", icon: Activity, title: `${health.attention.length} platform ${health.attention.length === 1 ? "alert" : "alerts"}`, detail: [...new Set(health.attention.map((a) => a.title))].join(", "), action: "View observability", href: "/observability", severe: health.attention.some((a) => a.severe) });
  return (
    <AdminShell title="Admin overview">
      <div className="flex flex-col gap-8">
        <PageIntro>Platform status, spend and recent admin activity.</PageIntro>
        <QueryState isPending={overview.isPending} error={overview.error} label="overview" />
        {o ? (
          <>
            <Attention items={items} clear="Nothing needs your attention right now." />
            <div className="motion-list grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="AI spend today"
                icon={Sparkles}
                value={inr(o.ai_today.platform_spent_inr)}
                meter={{ used: o.ai_today.platform_spent_inr, limit: o.ai_today.platform_limit_inr, unit: "rupees", format: inr }}
                hint={<Link to="/ai-usage" className="text-link hover:opacity-80">See usage by task</Link>}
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
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Recent admin activity</CardTitle>
                <CardAction>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/audit">View audit log</Link>
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                {o.recent.length ? (
                  <AuditTable items={o.recent} compact />
                ) : (
                  <Nothing icon={ScrollText} title="No admin actions yet" description="Grants, cap changes, suspensions and moderation show here." />
                )}
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </AdminShell>
  );
}
