import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { unwrap } from "@hirevine/web-core";
import { usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AuditRows } from "../components/audit-table";
import { AdminShell } from "../components/shell";
import { ListCard, Nothing } from "../components/states";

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
  const log = usePages(["audit", action], (page) =>
    unwrap(api.GET("/v1/admin/audit", { params: { query: { ...(action !== "all" ? { action } : {}), ...page } } })));
  return (
    <AdminShell
      title="Audit log"
      full
      head={{
        description: "Actions taken by Hirevine administrators, organisation administrators and the system, most recent first. Entries cannot be edited or deleted.",
        end: (
          <Select value={action} onValueChange={onAction}>
            <SelectTrigger className="w-56 max-sm:w-full" aria-label="Show">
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
        ),
      }}
    >
      <ListCard {...log} label="audit entries" empty={<Nothing title="No activity recorded" description="Administrative actions are recorded here, including who performed them and the reason given." />}>
        {(rows) => <AuditRows items={rows} />}
      </ListCard>
    </AdminShell>
  );
}
