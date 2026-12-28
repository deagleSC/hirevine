import { useInfiniteQuery } from "@tanstack/react-query";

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
  ["plan.applicant_cap_set", "Applicant limits"],
  ["plan.ai_budget_set", "AI budgets"],
  ["listing.hidden", "Listings hidden"],
  ["listing.restored", "Listings restored"],
  ["user.suspended", "Suspensions"],
  ["user.reinstated", "Reinstatements"],
  ["user.password_reset_link", "Password reset links"],
  ["invite.created", "Invitations created"],
  ["invite.cancelled", "Invitations cancelled"],
  ["enquiry.status_changed", "Enquiry status changes"],
  ["enquiry.note_added", "Enquiry notes"],
  ["team.joined", "Members joined"],
  ["team.invited", "Team invitations created"],
  ["team.invite_cancelled", "Team invitations cancelled"],
  ["team.role_changed", "Team role changes"],
  ["team.removed", "Members removed"],
  ["team.password_link", "Team password reset links"],
  ["team.renamed", "Organisations renamed"],
  ["support.replied", "Support replies"],
  ["support.note_added", "Support notes"],
  ["support.resolved", "Support requests resolved"],
  ["support.reopened", "Support requests reopened"],
  ["job.retried", "Job retries"],
  ["listing.cap_reached", "Applicant limits reached"],
  ["ai.budget_exceeded", "AI budgets exhausted"],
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
          Actions taken by Hirevine administrators, organisation administrators and the system, most recent first. Entries cannot be edited or deleted.
        </PageIntro>
        <QueryState isPending={log.isPending} error={log.error} label="audit log" />
        {log.isSuccess && items.length === 0 ? <Nothing title="No activity recorded" description="Administrative actions are recorded here, including who performed them and the reason given." /> : null}
        {items.length ? <AuditTable items={items} /> : null}
        {log.hasNextPage ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void log.fetchNextPage()} disabled={log.isFetchingNextPage}>
              Load earlier entries
            </Button>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
