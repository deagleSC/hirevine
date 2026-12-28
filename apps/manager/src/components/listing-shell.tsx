import { CircleCheck, Lock, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { PageTabs } from "@hirevine/ui/blocks/page-tabs";
import { Badge } from "@hirevine/ui/components/badge";

import { useListing } from "../lib/listing";
import { useOverview } from "../lib/overview";
import { ManagerShell, NoteLink } from "../routes/shell";

export type ListingTab = "listing" | "candidates" | "analytics" | "outcome";
const TABS: { id: ListingTab; title: string; path: string }[] = [
  { id: "listing", title: "Listing", path: "" },
  { id: "candidates", title: "Candidates", path: "/candidates" },
  { id: "analytics", title: "Analytics", path: "/analytics" },
  { id: "outcome", title: "Outcome", path: "/outcome" },
];

function Status({ listing }: { listing: Schemas["Listing"] }) {
  if (listing.hidden) return <Badge variant="warning"><TriangleAlert aria-hidden /> Hidden by Hirevine</Badge>;
  if (listing.status === "closed") return <Badge variant="secondary"><Lock aria-hidden /> Closed</Badge>;
  return <Badge variant="success"><CircleCheck aria-hidden /> Published v{listing.published_version}</Badge>;
}

/** Every page of a listing: its title, the same four tabs and its status, always in the same place. A draft has
 *  only itself, so it has no tabs. */
export function ListingShell({ listingId, tab, actions, fill, assistant, pinActions = true, children }: {
  listingId: string;
  tab: ListingTab;
  actions?: ReactNode;
  fill?: boolean;
  /** The candidate chat, on the left of the page. */
  assistant?: boolean;
  pinActions?: boolean;
  children: ReactNode;
}) {
  const listing = useListing(listingId).data;
  const waiting = useOverview().data?.find((l) => l.listing_id === listingId)?.waiting;
  const title = listing?.title || "Listing";
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <ManagerShell
      title={title}
      tabTitle={tab === "listing" ? undefined : `${current.title}: ${title}`}
      crumbs={[{ title: "Listings", href: "/" }]}
      actions={actions}
      pinActions={pinActions}
      fill={fill}
      assistant={assistant ? listingId : undefined}
      subheader={
        listing && listing.status !== "draft" ? (
          <PageTabs
            label={title}
            Link={NoteLink}
            tabs={TABS.map((t) => ({
              title: t.title,
              href: `/listings/${listingId}${t.path}`,
              active: t.id === tab,
              ...(t.id === "candidates" ? { count: waiting, countLabel: "awaiting your decision" } : {}),
            }))}
            end={<Status listing={listing} />}
          />
        ) : null
      }
    >
      {children}
    </ManagerShell>
  );
}
