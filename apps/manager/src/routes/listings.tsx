import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Send, UserCheck } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { pct } from "@hirevine/ui/lib/format";
import { NeedsYou, type NeedsYouItem } from "@hirevine/ui/blocks/needs-you";
import { Note } from "@hirevine/ui/blocks/note";
import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { TableCard, TableCardHead } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyArt, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Progress } from "@hirevine/ui/components/progress";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap } from "@hirevine/web-core";
import { usePages } from "@hirevine/web-core/pages";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { useOverview } from "../lib/overview";
import { useListingTitles } from "../lib/titles";
import { ManagerShell, NoteLink } from "./shell";

const STATUS: Record<Schemas["ListingSummary"]["status"], { label: string; variant: "outline" | "success" | "muted" }> = {
  draft: { label: "Draft", variant: "outline" },
  published: { label: "Published", variant: "success" },
  closed: { label: "Closed", variant: "muted" },
};

const people = (n: number) => `${n} candidate${n === 1 ? "" : "s"}`;

/** Decisions first, longest wait first (the service's order), then finished listings to release. */
function needs(overview: Schemas["ListingOverview"][], titles: Record<string, string>): NeedsYouItem[] {
  const known = overview.filter((o) => titles[o.listing_id]);
  return [
    ...known.filter((o) => o.waiting).map((o) => ({
      id: `${o.listing_id}:decide`,
      icon: UserCheck,
      title: `${people(o.waiting)} awaiting your decision`,
      detail: (
        <>
          {titles[o.listing_id]}
          {o.recommended ? `, ${o.recommended} recommended to advance` : ""}
          {o.waiting_since ? <>. Longest wait: scored <TimeAgo at={o.waiting_since} /></> : null}
        </>
      ),
      action: "Review",
      href: `/listings/${o.listing_id}/candidates`,
    })),
    ...known.filter((o) => o.to_release).map((o) => ({
      id: `${o.listing_id}:release`,
      icon: Send,
      title: `${people(o.to_release)} awaiting an outcome`,
      detail: `${titles[o.listing_id]}. Review the messages, then release all outcomes.`,
      action: "Open outcome",
      href: `/listings/${o.listing_id}/outcome`,
    })),
  ];
}

const NewListingButton = () => (
  <Button asChild>
    <Link to="/listings/new">
      <Plus aria-hidden /> New listing
    </Link>
  </Button>
);

const hour = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" });
function greeting(name: string) {
  const h = Number(hour.format(new Date()));
  return `Good ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}, ${name.split(" ")[0]}`;
}

/** Rows of what waits that fit without crowding; the rest are a page away. */
const WAITING = 8;

function Attention({ items, pending, error, className }: { items: NeedsYouItem[]; pending: boolean; error: unknown; className?: string }) {
  const [at, setAt] = useState(1);
  const page = Math.min(at, Math.max(1, Math.ceil(items.length / WAITING)));
  return (
    <TableCard role="region" aria-labelledby="needs-you" className={className}
      head={<TableCardHead id="needs-you" title="Needs your attention" description="Longest wait first." />}
      foot={items.length > WAITING ? <TablePager label="Pages of what needs your attention" page={page} pageSize={WAITING} total={items.length} onPage={setAt} /> : null}>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
        {pending ? <Skeleton className="h-18" /> : null}
        {error ? <Note tone="destructive" title={errorMessage(error)} /> : null}
        {items.length ? <NeedsYou items={items.slice((page - 1) * WAITING, page * WAITING)} Link={NoteLink} /> : null}
        {!pending && !error && !items.length ? (
          <Empty variant="bare" className="h-full">
            <EmptyArt kind="inbox" />
            <EmptyHeader>
              <EmptyTitle>All caught up</EmptyTitle>
              <EmptyDescription>Candidates who need a decision appear here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
      </div>
    </TableCard>
  );
}

/** Home: what waits on the manager beside every listing, both in the height of the screen. */
export function ListingsPage() {
  const state = useAuth();
  const navigate = useNavigate();
  const { list: listings, rows, pager } = usePages(["listings"], (query) => unwrap(api.GET("/v1/listing/listings", { params: { query } })), { pageSize: 20 });
  const overview = useOverview();
  const plan = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) });
  const analytics = useQuery({ queryKey: ["analytics", "overview", 7], queryFn: () => unwrap(api.GET("/v1/analytics/overview", { params: { query: { days: 7 } } })) });
  const [tab, setTab] = useState<"listings" | "attention">("listings");
  const at = new Map(overview.data?.map((o) => [o.listing_id, o]));
  const titles = useListingTitles(overview.data?.filter((o) => o.waiting || o.to_release).map((o) => o.listing_id));
  const items = needs(overview.data ?? [], titles);
  const user = state.status === "signed-in" ? state.user : null;
  const u = plan.data;
  const a = analytics.data;
  const waiting = overview.data?.reduce((n, o) => n + o.waiting, 0) ?? 0;
  const inListings = overview.data?.filter((o) => o.waiting).length ?? 0;
  const empty = listings.isSuccess && pager.total === 0;
  const used = u && u.listings_used >= u.listings_quota;

  return (
    <ManagerShell
      title="Home"
      full="tall"
      head={{
        title: greeting(user?.display_name ?? ""),
        description: waiting
          ? `${people(waiting)} ${waiting === 1 ? "is" : "are"} waiting for a decision. Nobody moves forward until you confirm it.`
          : empty ? "Create a listing to start hiring." : "Nobody is waiting for a decision.",
        actions: empty ? null : <NewListingButton />,
      }}
    >
      {listings.error ? <Note tone="destructive" title={errorMessage(listings.error)} /> : null}
      {used && !empty ? (
        <Note tone="warning" title={u.listings_quota === 1 ? "You've used your listing" : `You've used all ${u.listings_quota} listings`}
          action={<Button asChild size="sm" variant="outline"><Link to="/support" search={{ topic: "listings" }}>Contact us</Link></Button>}>
          You can draft a new listing now. Contact us when you need to publish it.
        </Note>
      ) : null}
      {empty ? (
        <Empty>
          <EmptyArt kind="grow" />
          <EmptyHeader>
            <EmptyTitle>No listings yet</EmptyTitle>
            <EmptyDescription>
              Describe the role or paste a job description. Hirevine drafts the listing and a hiring pipeline for you to review.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <NewListingButton />
          </EmptyContent>
        </Empty>
      ) : (
        <>
          <FigureStrip compact>
            <StatCard label="Open listings" value={a?.live ?? "–"} hint={u ? `${u.listings_used} of ${u.listings_quota} on the ${u.plan_name.toLowerCase()} plan` : null} />
            <StatCard label="Applicants" value={a?.applicants ?? "–"} hint={a ? `${a.applicants_in_period} in the last 7 days` : null} />
            <StatCard label="Waiting for you" value={overview.data ? waiting : "–"} hint={inListings ? `across ${inListings} listing${inListings === 1 ? "" : "s"}` : "No pending decisions"} />
            <StatCard label="AI agreement" value={pct(a?.agreement.rate)} hint="your decisions compared with AI recommendations" />
          </FigureStrip>
          <Toggle grow label="Show" className="md:hidden" value={tab} onChange={setTab}
            options={[{ value: "listings", label: "Your listings" }, { value: "attention", label: "Needs attention", count: items.length }]} />
          <div className="flex min-h-0 flex-1 flex-col gap-4 xl:flex-row">
            <TableCard role="region" aria-labelledby="your-listings" className={cn("flex-[5]", tab !== "listings" && "max-md:hidden")}
              head={<TableCardHead id="your-listings" title="Your listings" description={u ? `Up to ${u.applicant_cap} applicants for each listing.` : null} />}
              foot={<TablePager {...pager} label="Pages of listings" />}>
              {listings.isPending ? (
                <div className="flex flex-col gap-2 px-4" role="status" aria-label="Loading listings">
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                  <Skeleton className="h-10" />
                </div>
              ) : (
                <Table fill>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Role</TableHead>
                      <TableHead className="max-md:hidden">Status</TableHead>
                      <TableHead>Applicants</TableHead>
                      <TableHead className="hidden md:table-cell">Awaiting your decision</TableHead>
                      <TableHead className="hidden 2xl:table-cell">Last updated</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                {rows?.map((l) => {
                  const o = at.get(l.id);
                  const cap = plan.data?.listings.find((p) => p.listing_id === l.id)?.cap ?? plan.data?.applicant_cap;
                  const to = l.status === "draft" ? "/listings/$listingId" : "/listings/$listingId/candidates";
                  return (
                  <TableRow
                    key={l.id}
                    className="cursor-pointer"
                    onClick={() => void navigate({ to, params: { listingId: l.id } })}
                  >
                    <TableCell className="font-medium whitespace-normal">
                      {/* The whole row opens the listing; this link is the keyboard and screen-reader way in. */}
                      <Link
                        to={to}
                        params={{ listingId: l.id }}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        {l.title || "Untitled listing"}
                      </Link>
                      {l.location ? <span className="block text-xs font-normal text-muted-foreground">{l.location}</span> : null}
                    </TableCell>
                    <TableCell className="max-md:hidden">
                      {l.hidden ? <Badge variant="warning">Hidden by Hirevine</Badge> : <Badge variant={STATUS[l.status].variant}>{STATUS[l.status].label}</Badge>}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {l.status === "draft" ? (
                        <span className="text-muted-foreground">Not published</span>
                      ) : (
                        <div className="flex w-28 flex-col gap-1.5">
                          <span>{o?.applicants ?? 0}{cap && l.status === "published" ? <span className="text-muted-foreground"> of {cap}</span> : null}</span>
                          {cap && l.status === "published" ? (
                            <Progress className="h-1" value={Math.min(100, ((o?.applicants ?? 0) / cap) * 100)} aria-label={`${o?.applicants ?? 0} of ${cap} applicants`} />
                          ) : null}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="hidden tabular-nums md:table-cell">
                      {o?.waiting ? <Badge variant="warning">{o.waiting} awaiting decision</Badge> : o?.to_release ? <Badge variant="warning">Outcomes ready</Badge> : <span className="text-muted-foreground">–</span>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground 2xl:table-cell"><TimeAgo at={l.updated_at} /></TableCell>
                  </TableRow>
                  );
                })}
                  </TableBody>
                </Table>
              )}
            </TableCard>
            <Attention items={items} pending={overview.isPending} error={overview.error} className={cn("flex-[3]", tab !== "attention" && "max-md:hidden")} />
          </div>
        </>
      )}
    </ManagerShell>
  );
}
