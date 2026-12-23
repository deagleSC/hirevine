import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, Plus, Send, UserCheck } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { NeedsYou, type NeedsYouItem } from "@hirevine/ui/blocks/needs-you";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Progress } from "@hirevine/ui/components/progress";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { errorMessage } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { unwrap } from "../lib/http";
import { useOverview } from "../lib/overview";
import { ManagerShell, NoteLink } from "./shell";

const STATUS: Record<Schemas["ListingSummary"]["status"], { label: string; variant: "outline" | "success" | "secondary" }> = {
  draft: { label: "Draft", variant: "outline" },
  published: { label: "Published", variant: "success" },
  closed: { label: "Closed", variant: "secondary" },
};

const people = (n: number) => `${n} candidate${n === 1 ? "" : "s"}`;

/** Decisions first, longest wait first (the service's order), then finished listings to release. */
function needs(overview: Schemas["ListingOverview"][], titles: Map<string, string>): NeedsYouItem[] {
  const known = overview.filter((o) => titles.has(o.listing_id));
  return [
    ...known.filter((o) => o.waiting).map((o) => ({
      id: `${o.listing_id}:decide`,
      icon: UserCheck,
      title: `${people(o.waiting)} to decide on`,
      detail: (
        <>
          {titles.get(o.listing_id)}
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
      title: `${people(o.to_release)} waiting to hear the outcome`,
      detail: `${titles.get(o.listing_id)}. Read the messages, then release them together.`,
      action: "Open outcome",
      href: `/listings/${o.listing_id}/outcome`,
    })),
  ];
}

/** Quiet once people are waiting: deciding on them comes before hiring for something else. */
export function NewListingButton({ quiet }: { quiet?: boolean }) {
  return (
    <Button asChild size="sm" variant={quiet ? "outline" : "default"}>
      <Link to="/listings/new">
        <Plus aria-hidden /> New listing
      </Link>
    </Button>
  );
}

export function ListingsPage() {
  const state = useAuth();
  const navigate = useNavigate();
  const listings = useInfiniteQuery({
    queryKey: ["listings"],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/listing/listings", { params: { query: { limit: 25, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = listings.data?.pages.flatMap((p) => p.items) ?? [];
  const overview = useOverview();
  const plan = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) });
  const at = new Map(overview.data?.map((o) => [o.listing_id, o]));
  const titles = new Map(items.map((l) => [l.id, l.title || "Untitled listing"]));
  const waiting = needs(overview.data ?? [], titles);
  const live = items.some((l) => l.status !== "draft");
  const user = state.status === "signed-in" ? state.user : null;

  return (
    <ManagerShell title="Listings" actions={items.length ? <NewListingButton quiet={waiting.length > 0} /> : null}>
      <div className="flex flex-col gap-8">
        <div>
          <h2 className="type-section">Welcome, {user?.display_name}</h2>
          <p className="mt-1 text-muted-foreground" data-testid="workspace-name">
            {user?.workspace?.name}
          </p>
        </div>
        {listings.error ? <Note tone="danger" title={errorMessage(listings.error)} /> : null}
        {listings.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading listings">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : null}
        {listings.isSuccess && items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <BriefcaseBusiness aria-hidden />
              </EmptyMedia>
              <EmptyTitle>No listings yet</EmptyTitle>
              <EmptyDescription>
                Paste a job description and Hirevine drafts the listing and a five-step hiring pipeline for you to check and publish.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <NewListingButton />
            </EmptyContent>
          </Empty>
        ) : null}
        {live ? (
          <section aria-labelledby="needs-you" className="flex flex-col gap-3">
            <h2 id="needs-you" className="type-section">Needs you</h2>
            {overview.data ? <NeedsYou items={waiting} Link={NoteLink} /> : null}
            {overview.isPending ? <Skeleton className="h-18" /> : null}
            {overview.error ? <Note tone="danger" title={errorMessage(overview.error)} /> : null}
          </section>
        ) : null}
        {items.length ? (
          <section aria-labelledby="your-listings" className="flex flex-col gap-3">
            <h2 id="your-listings" className="type-section">Your listings</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Applicants</TableHead>
                  <TableHead className="hidden sm:table-cell">Waiting on you</TableHead>
                  <TableHead className="hidden lg:table-cell">Last change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((l) => {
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
                    <TableCell>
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
                    <TableCell className="hidden tabular-nums sm:table-cell">
                      {o?.waiting ? <Badge variant="warning">{o.waiting} to decide on</Badge> : o?.to_release ? <Badge variant="warning">Outcome to release</Badge> : <span className="text-muted-foreground">–</span>}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell"><TimeAgo at={l.updated_at} /></TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {listings.hasNextPage ? (
              <div>
                <Button variant="outline" size="sm" onClick={() => void listings.fetchNextPage()} disabled={listings.isFetchingNextPage}>
                  Show more
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </ManagerShell>
  );
}
