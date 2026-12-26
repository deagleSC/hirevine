import { useInfiniteQuery } from "@tanstack/react-query";
import { ScrollText } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AuditTable } from "../components/audit-table";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";

const ACTIONS = [
  ["all", "Every action"],
  ["plan.listings_granted", "Listing grants"],
  ["plan.applicant_cap_set", "Applicant caps"],
  ["plan.ai_budget_set", "AI budgets"],
  ["listing.hidden", "Listings hidden"],
  ["listing.restored", "Listings restored"],
  ["user.suspended", "Suspensions"],
  ["user.reinstated", "Reinstatements"],
  ["user.password_reset_link", "Password reset links"],
  ["invite.created", "Invites made"],
  ["invite.cancelled", "Invites cancelled"],
  ["enquiry.status_changed", "Enquiries moved on"],
  ["enquiry.note_added", "Enquiry notes"],
  ["team.joined", "People who joined a team"],
  ["team.invited", "Team invites made"],
  ["team.invite_cancelled", "Team invites cancelled"],
  ["team.role_changed", "Team roles changed"],
  ["team.removed", "People removed from a team"],
  ["team.password_link", "Team password links"],
  ["team.renamed", "Organisations renamed"],
  ["support.replied", "Support replies"],
  ["support.note_added", "Support notes"],
  ["support.resolved", "Support requests resolved"],
  ["support.reopened", "Support requests opened again"],
  ["job.retried", "Job retries"],
  ["listing.cap_reached", "Applicant caps reached"],
  ["ai.budget_exceeded", "AI budgets spent"],
] as const;

export function AuditPage({ action, onAction }: { action: string; onAction: (a: string) => void }) {
  const log = useInfiniteQuery({
    queryKey: ["audit", action],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/admin/audit", {
          params: { query: { limit: 50, ...(action !== "all" ? { action } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = log.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <AdminShell title="Audit log">
      <div className="flex flex-col gap-6">
        <PageIntro
          aside={
            <Select value={action} onValueChange={onAction}>
              <SelectTrigger className="w-56" aria-label="Show">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACTIONS.map(([v, label]) => (
                  <SelectItem key={v} value={v}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          }
        >
          What admins, organisations' own admins and the system did, newest first. Entries can't be changed or deleted.
        </PageIntro>
        <QueryState isPending={log.isPending} error={log.error} label="audit log" />
        {log.isSuccess && items.length === 0 ? <Nothing icon={ScrollText} title="Nothing logged yet" description="Admin actions show here with who made them and why." /> : null}
        {items.length ? <AuditTable items={items} /> : null}
        {log.hasNextPage ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
              Show older
            </Button>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
