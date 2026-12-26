import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlert, Inbox, ScrollText, Server, Sparkles } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Note } from "@hirevine/ui/blocks/note";
import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AuditTable } from "../components/audit-table";
import { AdminShell, PageIntro, useSupportWaiting } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { inr } from "../lib/format";

export function HomePage() {
  const overview = useQuery({ queryKey: ["overview"], queryFn: () => unwrap(api.GET("/v1/admin/overview")), refetchInterval: 30_000 });
  const waiting = useSupportWaiting();
  const o = overview.data;
  return (
    <AdminShell title="Admin overview">
      <div className="flex flex-col gap-8">
        <PageIntro>Today's AI spend, failed jobs and the latest admin actions.</PageIntro>
        <QueryState isPending={overview.isPending} error={overview.error} label="overview" />
        {o ? (
          <>
            {o.services_down.length ? (
              <Note tone="danger" title={`Not reachable: ${o.services_down.join(", ")}`}>
                Their jobs are missing from the counts below until they answer again.
              </Note>
            ) : null}
            {!o.ai_today.allowed && o.ai_today.scope === "platform" ? (
              <Note tone="warning" title="Hirevine's AI budget for today is spent">
                New AI work waits until midnight IST. Raise the limit on the AI usage page if it should carry on.
              </Note>
            ) : null}
            {waiting ? (
              <Note tone="info" title={waiting === 1 ? "1 support request waits for a reply" : `${waiting} support requests wait for a reply`}>
                <p>
                  <Link to="/support" className="font-medium text-link hover:opacity-80">
                    Open the support inbox
                  </Link>
                </p>
              </Note>
            ) : null}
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
                hint={o.open_failures ? <Link to="/jobs" className="text-link hover:opacity-80">Review and retry</Link> : "Nothing waiting"}
              />
              <StatCard label="Events not yet sent" icon={Inbox} value={o.outbox_unsent} hint="Across every service's outbox" />
              <StatCard
                label="Services reachable"
                icon={Server}
                value={o.services_down.length ? `${o.services_down.length} down` : "All"}
                hint={o.services_down.length ? o.services_down.join(", ") : "Every service answered"}
              />
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Latest admin actions</CardTitle>
                <CardAction>
                  <Button asChild variant="outline" size="sm">
                    <Link to="/audit">Audit log</Link>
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
