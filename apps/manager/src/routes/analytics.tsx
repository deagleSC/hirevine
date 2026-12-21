import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Clock, Handshake, Inbox, Users } from "lucide-react";
import { useState } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import {
  AgreementRadial,
  ChartCard,
  duration,
  FairnessTable,
  FunnelChart,
  pct,
  ScoreHistogram,
  StageTimeChart,
  Toggle,
  VolumeChart,
} from "@hirevine/ui/blocks/analytics";
import { Note } from "@hirevine/ui/blocks/note";
import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { shortDate } from "../lib/format";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

// Manager analytics (Phase 8): across listings at /analytics and per listing at /listings/:id/analytics. The numbers
// come from the analytics service's read models; titles and applicant caps from the listing and plan services the
// app already reads.

// A stage label inside a sentence: "Take-home" becomes "take-home", "AI interview" keeps its acronym.
const inSentence = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1));

function useListingTitles() {
  const listings = useInfiniteQuery({
    queryKey: ["listings"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/listing/listings", { params: { query: { limit: 25, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  return Object.fromEntries((listings.data?.pages.flatMap((p) => p.items) ?? []).map((l) => [l.id, l.title || "Untitled listing"]));
}

function Loading({ label }: { label: string }) {
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4" role="status" aria-label={label}>
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
      <Skeleton className="h-72 md:col-span-2" />
      <Skeleton className="h-72 md:col-span-2" />
    </div>
  );
}

function status(t: { published_at?: string | null; closed_at?: string | null; released_at?: string | null }) {
  if (t.released_at) return <Badge variant="secondary">Released {shortDate(t.released_at)}</Badge>;
  if (t.closed_at) return <Badge variant="outline">Closed {shortDate(t.closed_at)}</Badge>;
  if (t.published_at) return <Badge variant="success">Live since {shortDate(t.published_at)}</Badge>;
  return <Badge variant="outline">Draft</Badge>;
}

export function AnalyticsPage() {
  const navigate = useNavigate();
  const [days, setDays] = useState(30);
  const overview = useQuery({
    queryKey: ["analytics", "overview", days],
    queryFn: () => unwrap(api.GET("/v1/analytics/overview", { params: { query: { days } } })),
  });
  const titles = useListingTitles();
  const o = overview.data;

  return (
    <ManagerShell title="Analytics">
      <div className="flex flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-heading text-3xl font-semibold tracking-tight">Analytics</h2>
            <p className="mt-1 text-muted-foreground">How candidates move through your listings, and how often you agree with the AI.</p>
          </div>
          <Toggle label="Period" value={String(days) as "7" | "30" | "90"} onChange={(v) => setDays(Number(v))}
            options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />
        </div>
        {overview.error ? <Note tone="danger" title={errorMessage(overview.error)} /> : null}
        {overview.isPending ? <Loading label="Loading analytics" /> : null}
        {o && o.listings === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No analytics yet</EmptyTitle>
              <EmptyDescription>Publish a listing. Numbers appear here as candidates apply and move through it.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {o && o.listings > 0 ? (
          <>
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Applicants" icon={Users} value={o.applicants} hint={`${o.applicants_in_period} in the last ${o.days} days`} />
              <StatCard label="In your pipelines" icon={Inbox} value={o.in_pipeline} hint={`${o.released} have their outcome`} />
              <StatCard label="AI agreement" icon={Handshake} value={pct(o.agreement.rate)}
                hint={o.agreement.team_decisions ? `${o.agreement.agreed} of ${o.agreement.team_decisions} of your decisions` : "No decisions yet"} />
              <StatCard label="Publish to release" icon={Clock}
                value={o.median_days_to_release == null ? "–" : `${o.median_days_to_release} days`}
                hint={`Median over ${o.listings} listing${o.listings === 1 ? "" : "s"}, ${o.live} live`} />
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <ChartCard title="Applications" description={`Across every listing, last ${o.days} days (IST).`}>
                <VolumeChart days={o.applications_per_day} />
              </ChartCard>
              <ChartCard title="Funnel" description="Every listing together, stages in the usual order.">
                <FunnelChart steps={o.funnel} />
              </ChartCard>
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Listings</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Listing</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Applicants</TableHead>
                      <TableHead>Furthest stage</TableHead>
                      <TableHead className="text-right">Completion</TableHead>
                      <TableHead className="text-right">AI agreement</TableHead>
                      <TableHead className="text-right">Shortlisted</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {o.rows.map((r) => (
                      <TableRow key={r.listing_id} className="cursor-pointer"
                        onClick={() => void navigate({ to: "/listings/$listingId/analytics", params: { listingId: r.listing_id } })}>
                        <TableCell className="font-medium">
                          <Link to="/listings/$listingId/analytics" params={{ listingId: r.listing_id }} className="hover:underline"
                            onClick={(e) => e.stopPropagation()}>
                            {titles[r.listing_id] ?? "Listing"}
                          </Link>
                        </TableCell>
                        <TableCell>{status(r.times)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.applicants}
                          {r.withdrawn ? <span className="text-muted-foreground"> ({r.withdrawn} withdrew)</span> : null}
                        </TableCell>
                        <TableCell>{r.furthest_node ? `${r.furthest_node} (${r.furthest_node_reached})` : "–"}</TableCell>
                        <TableCell className="text-right tabular-nums">{pct(r.completion_rate)}</TableCell>
                        <TableCell className="text-right tabular-nums">{pct(r.agreement_rate)}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.shortlisted ?? "–"}</TableCell>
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

export function ListingAnalyticsPage({ listingId }: { listingId: string }) {
  const report = useQuery({
    queryKey: ["analytics", "listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/analytics/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const listing = useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const plan = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) });
  const cap = plan.data?.listings.find((l) => l.listing_id === listingId)?.cap ?? plan.data?.applicant_cap;
  const r = report.data;
  const title = listing.data?.title || "Listing";

  return (
    <ManagerShell title={title}>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <Link to="/listings/$listingId/candidates" params={{ listingId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
            <ArrowLeft className="size-4" aria-hidden />
            Candidates
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-heading text-3xl font-semibold tracking-tight">Analytics</h2>
            {r ? status(r.times) : null}
          </div>
          <p className="text-muted-foreground">Where candidates drop off, how long each stage takes, and how scores spread.</p>
        </div>
        {report.error ? <Note tone="danger" title={errorMessage(report.error)} /> : null}
        {report.isPending ? <Loading label="Loading analytics" /> : null}
        {r && r.applicants === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Nobody has applied yet</EmptyTitle>
              <EmptyDescription>Share the listing. The funnel, stage times and score spread fill in as people apply.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {r && r.applicants > 0 ? (
          <>
            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Applicants" icon={Users} value={r.applicants}
                meter={cap ? { used: r.applicants, limit: cap, unit: "applicants", label: "Applicants against the cap" } : undefined}
                hint={r.withdrawn ? `${r.withdrawn} withdrew` : undefined} />
              <StatCard label="Completed every stage" icon={Inbox}
                value={r.nodes.length ? r.nodes[r.nodes.length - 1]!.completed : 0}
                hint={r.nodes.length ? `Finished ${inSentence(r.nodes[r.nodes.length - 1]!.label)}` : undefined} />
              <StatCard label="Shortlisted" icon={Handshake} value={r.outcome ? r.outcome.shortlisted : "–"}
                hint={r.outcome ? `${r.outcome.not_selected} not selected${r.outcome.released ? ", released" : ", not released yet"}` : "After you close the listing"} />
              <StatCard label="Time to decide" icon={Clock} value={duration(r.nodes[0]?.median_hours_in_node)}
                hint="Median from applying to your resume decision" />
            </div>
            <div className="grid gap-6 xl:grid-cols-3">
              <ChartCard title="Funnel" className="xl:col-span-2" description="Applied, then reached and completed each stage, then shortlisted.">
                <FunnelChart steps={r.funnel} />
              </ChartCard>
              <ChartCard title="AI agreement" description="Your decisions against the AI's recommendation. Auto-advances aren't counted.">
                <AgreementRadial rate={r.agreement.rate} agreed={r.agreement.agreed} decisions={r.agreement.team_decisions} />
              </ChartCard>
            </div>
            <div className="grid gap-6 xl:grid-cols-2">
              <ChartCard title="Applications" description="Per day since publishing (IST).">
                <VolumeChart days={r.applications_per_day} />
              </ChartCard>
              <ChartCard title="Time in each stage" description="Median days from invitation to your decision, and to the candidate's hand-in.">
                <StageTimeChart nodes={r.nodes} />
              </ChartCard>
            </div>
            <section aria-labelledby="scores" className="flex flex-col gap-4">
              <h3 id="scores" className="font-heading text-xl font-semibold">Score distributions</h3>
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {r.nodes.map((n) => (
                  <ChartCard key={n.node_type} title={n.label}
                    description={n.scored ? `${n.scored} scored, median ${n.median_score}; ${n.at_or_above_threshold} at or above the pass mark` : "No scores yet"}>
                    <ScoreHistogram bins={n.histogram} threshold={n.threshold} label={`${n.label} score`} />
                  </ChartCard>
                ))}
                {r.outcome ? (
                  <ChartCard title="Final score" description={`Weighted over the stages each candidate completed; median ${r.outcome.median_absolute ?? "–"}.`}>
                    <ScoreHistogram bins={r.outcome.histogram} label="Final score" />
                  </ChartCard>
                ) : null}
              </div>
            </section>
            <ChartCard title="Pass rates by stage"
              description="A stage that passes far fewer people than the others is marked. No protected data is collected: this is a prompt to review the stage's settings, not a demographic report.">
              <FairnessTable nodes={r.nodes} />
            </ChartCard>
          </>
        ) : null}
      </div>
    </ManagerShell>
  );
}
