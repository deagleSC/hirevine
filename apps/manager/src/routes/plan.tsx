import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, Users } from "lucide-react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { StatCard, UsageMeter } from "@hirevine/ui/blocks/stat-card";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { APP_URLS } from "../env";
import { dateTime } from "../lib/format";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

const SOURCE = { free_plan: "Free plan", admin: "Added by Hirevine", invite_link: "Invite link", purchase: "Purchase" } as const;

type HistoryRow = { at: string; what: string; source: string; admin: boolean; reason: string };

export function PlanPage() {
  const navigate = useNavigate();
  const usage = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) });
  // Titles for the per-listing table come from the listings the manager already sees.
  const listings = useInfiniteQuery({
    queryKey: ["listings"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/listing/listings", { params: { query: { limit: 25, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const titles = Object.fromEntries((listings.data?.pages.flatMap((p) => p.items) ?? []).map((l) => [l.id, l.title || "Untitled listing"]));
  const u = usage.data;
  const left = u ? Math.max(0, u.listings_quota - u.listings_used) : 0;
  const history: HistoryRow[] = u
    ? [
        ...u.grants.map((g) => ({
          at: g.created_at,
          what: g.listings > 0 ? `+${g.listings} listing${g.listings === 1 ? "" : "s"}` : `${g.listings} listing${g.listings === -1 ? "" : "s"}`,
          source: SOURCE[g.source],
          admin: g.source === "admin",
          reason: g.source === "free_plan" ? "Included with every workspace" : g.reason,
        })),
        ...u.cap_changes.map((c) => ({ at: c.created_at, what: `Up to ${c.applicant_cap} applicants a listing`, source: SOURCE.admin, admin: true, reason: c.reason })),
      ].sort((a, b) => b.at.localeCompare(a.at))
    : [];

  return (
    <ManagerShell title="Plan">
      <div className="flex flex-col gap-8">
        <div>
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Your plan</h2>
          <p className="mt-1 text-muted-foreground">What your workspace can publish, and how many people can apply to each listing.</p>
        </div>
        {usage.error ? <Note tone="danger" title={errorMessage(usage.error)} /> : null}
        {usage.isPending ? (
          <div className="grid gap-6 md:grid-cols-2" role="status" aria-label="Loading your plan">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : null}
        {u ? (
          <>
            <div className="grid gap-6 md:grid-cols-2">
              <StatCard
                label="Listings"
                icon={BriefcaseBusiness}
                value={`${u.listings_used} of ${u.listings_quota}`}
                action={<Badge variant="outline">{u.plan_name} plan</Badge>}
                meter={{ used: u.listings_used, limit: u.listings_quota, unit: "listings" }}
                hint={left ? `You can publish ${left} more.` : "Every listing is in use. Closing one doesn't free it up."}
              />
              <StatCard
                label="Applicants per listing"
                icon={Users}
                value={u.applicant_cap}
                hint={
                  u.applicant_cap !== u.plan_applicant_cap
                    ? `Raised from the plan's ${u.plan_applicant_cap} by Hirevine.`
                    : "A listing stops taking applications when it reaches this."
                }
              />
            </div>
            {!left ? (
              <Note tone="info" title="Need more listings?">
                <p>
                  Hirevine can add listings to your workspace.{" "}
                  <a className="font-medium underline underline-offset-2" href={`${APP_URLS.marketing}/about`} target="_blank" rel="noreferrer">
                    Contact us
                  </a>
                </p>
              </Note>
            ) : null}
            {u.listings.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Applicants by listing</CardTitle>
                  <CardDescription>Published listings and how close each is to its cap.</CardDescription>
                </CardHeader>
                <CardContent>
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
                            {l.cap_reached ? <div className="text-xs font-normal text-muted-foreground">Full: not taking applications</div> : null}
                          </TableCell>
                          <TableCell>
                            <UsageMeter meter={{ used: l.applicants, limit: l.cap, unit: "applicants" }} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>History</CardTitle>
                <CardDescription>Everything that makes up your plan, including changes Hirevine made for you.</CardDescription>
              </CardHeader>
              <CardContent>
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
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>
    </ManagerShell>
  );
}
