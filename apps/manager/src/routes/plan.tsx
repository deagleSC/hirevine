import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, Users } from "lucide-react";

import { Badge } from "@hirevine/ui/components/badge";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { Section } from "@hirevine/ui/blocks/section";
import { FigureStrip, StatCard, UsageMeter } from "@hirevine/ui/blocks/stat-card";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { dateTime } from "../lib/format";
import { useListingTitles } from "../lib/titles";
import { ManagerShell } from "./shell";

const SOURCE = { free_plan: "Free plan", admin: "Added by Hirevine", invite_link: "Invitation", purchase: "Purchase" } as const;

type HistoryRow = { at: string; what: string; source: string; admin: boolean; reason: string };

export function PlanPage() {
  const navigate = useNavigate();
  const usage = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) });
  const u = usage.data;
  const titles = useListingTitles(u?.listings.map((l) => l.listing_id));
  const left = u ? Math.max(0, u.listings_quota - u.listings_used) : 0;
  const history: HistoryRow[] = u
    ? [
        ...u.grants.map((g) => ({
          at: g.created_at,
          what: g.listings > 0 ? `+${g.listings} listing${g.listings === 1 ? "" : "s"}` : `${g.listings} listing${g.listings === -1 ? "" : "s"}`,
          source: SOURCE[g.source],
          admin: g.source === "admin",
          reason: g.source === "free_plan" ? "Included with every organisation" : g.reason,
        })),
        ...u.cap_changes.map((c) => ({ at: c.created_at, what: `Up to ${c.applicant_cap} applicants a listing`, source: SOURCE.admin, admin: true, reason: c.reason })),
      ].sort((a, b) => b.at.localeCompare(a.at))
    : [];

  return (
    <ManagerShell title="Plan">
      <div className="flex flex-col gap-8">
        <div>
          <p className="text-muted-foreground">Your organisation's listing quota and applicant limits.</p>
        </div>
        {usage.error ? <Note tone="destructive" title={errorMessage(usage.error)} /> : null}
        {usage.isPending ? (
          <div className="grid gap-6 md:grid-cols-2" role="status" aria-label="Loading your plan">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : null}
        {u ? (
          <>
            <FigureStrip>
              <StatCard
                label="Listings"
                icon={BriefcaseBusiness}
                value={`${u.listings_used} of ${u.listings_quota}`}
                action={<Badge variant="outline">{u.plan_name} plan</Badge>}
                meter={{ used: u.listings_used, limit: u.listings_quota, unit: "listings" }}
                hint={left ? `You can publish ${left} more.` : "All listings have been used. Closing a listing does not restore the quota."}
              />
              <StatCard
                label="Applicants per listing"
                icon={Users}
                value={u.applicant_cap}
                hint={
                  u.applicant_cap !== u.plan_applicant_cap
                    ? `Increased by Hirevine from the plan default of ${u.plan_applicant_cap}.`
                    : "Listings stop accepting applications when they reach this limit."
                }
              />
            </FigureStrip>
            {!left ? (
              <Note tone="info" title="Need additional listings?">
                <p>
                  Contact Hirevine to increase your listing quota.{" "}
                  <Link to="/support" search={{ topic: "listings" }} className="font-medium text-link hover:opacity-80">
                    Contact us
                  </Link>
                </p>
              </Note>
            ) : null}
            {u.listings.length ? (
              <Section title="Applicants by listing" description="Applicant usage for each published listing.">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Role</TableHead>
                      <TableHead className="w-64">Applicants</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {u.listings.map((l) => (
                      <TableRow
                        key={l.listing_id}
                        className="cursor-pointer"
                        onClick={() => void navigate({ to: "/listings/$listingId/candidates", params: { listingId: l.listing_id } })}
                      >
                        <TableCell className="font-medium">
                          <Link
                            to="/listings/$listingId/candidates"
                            params={{ listingId: l.listing_id }}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                          >
                            {titles[l.listing_id] ?? "Listing"}
                          </Link>
                          {l.cap_reached ? <div className="text-xs font-normal text-muted-foreground">Limit reached: not accepting applications</div> : null}
                        </TableCell>
                        <TableCell>
                          <UsageMeter meter={{ used: l.applicants, limit: l.cap, unit: "applicants" }} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Section>
            ) : null}
            <Section title="History" description="All changes to your plan, including adjustments made by Hirevine.">
              <Table data-testid="plan-history">
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Change</TableHead>
                    <TableHead className="hidden sm:table-cell">From</TableHead>
                    <TableHead className="hidden md:table-cell">Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((h) => (
                    <TableRow key={`${h.at}-${h.what}`}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(h.at)}</TableCell>
                      <TableCell className="font-medium tabular-nums">{h.what}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant={h.admin ? "info" : "outline"}>{h.source}</Badge>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{h.reason}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Section>
          </>
        ) : null}
      </div>
    </ManagerShell>
  );
}
