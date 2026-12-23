import { useInfiniteQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, ExternalLink, PencilLine, Plus, Users } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Note } from "@hirevine/ui/blocks/note";
import { RowAction, RowActions } from "@hirevine/ui/blocks/row-actions";
import { errorMessage } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { unwrap } from "../lib/http";
import { ManagerShell } from "./shell";

const STATUS: Record<Schemas["ListingSummary"]["status"], { label: string; variant: "outline" | "success" | "secondary" }> = {
  draft: { label: "Draft", variant: "outline" },
  published: { label: "Published", variant: "success" },
  closed: { label: "Closed", variant: "secondary" },
};

const when = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

export function NewListingButton() {
  return (
    <Button asChild size="sm">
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
  const user = state.status === "signed-in" ? state.user : null;

  return (
    <ManagerShell title="Listings" actions={items.length ? <NewListingButton /> : null}>
      <div className="flex flex-col gap-6">
        <div>
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Welcome, {user?.display_name}</h2>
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
        {items.length ? (
          <div className="flex flex-col gap-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Location</TableHead>
                  <TableHead className="hidden md:table-cell">Pipeline version</TableHead>
                  <TableHead className="hidden sm:table-cell">Last change</TableHead>
                  <TableHead className="w-24 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((l) => (
                  <TableRow
                    key={l.id}
                    className="cursor-pointer"
                    onClick={() => void navigate({ to: "/listings/$listingId", params: { listingId: l.id } })}
                  >
                    <TableCell className="font-medium">
                      {/* The whole row opens the listing; this link is the keyboard and screen-reader way in. */}
                      <Link
                        to="/listings/$listingId"
                        params={{ listingId: l.id }}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        {l.title || "Untitled listing"}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {l.hidden ? <Badge variant="warning">Hidden by Hirevine</Badge> : <Badge variant={STATUS[l.status].variant}>{STATUS[l.status].label}</Badge>}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{l.location || "Not set"}</TableCell>
                    <TableCell className="hidden md:table-cell">v{l.current_version}</TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">{when(l.updated_at)}</TableCell>
                    <TableCell>
                      <RowActions>
                        {l.status !== "draft" ? (
                          <RowAction label="Candidates" icon={Users}>
                            {(icon) => (
                              <Link to="/listings/$listingId/candidates" params={{ listingId: l.id }}>
                                {icon}
                              </Link>
                            )}
                          </RowAction>
                        ) : null}
                        <RowAction label={l.status === "draft" ? "Edit listing" : "Listing details"} icon={l.status === "draft" ? PencilLine : ExternalLink}>
                          {(icon) => (
                            <Link to="/listings/$listingId" params={{ listingId: l.id }}>
                              {icon}
                            </Link>
                          )}
                        </RowAction>
                      </RowActions>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {listings.hasNextPage ? (
              <div>
                <Button variant="outline" size="sm" onClick={() => void listings.fetchNextPage()} disabled={listings.isFetchingNextPage}>
                  Show more
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </ManagerShell>
  );
}
