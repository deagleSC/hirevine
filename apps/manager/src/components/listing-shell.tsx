import { CircleCheck, Lock, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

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
  if (listing.status === "closed") return <Badge variant="muted"><Lock aria-hidden /> Closed</Badge>;
  return <Badge variant="success"><CircleCheck aria-hidden /> Published v{listing.published_version}</Badge>;
}

/** Every page of a listing: its title, the same four tabs and its status, always in the same place. A draft has
 *  only itself, so it has no tabs. */
export function ListingShell({ listingId, tab, about, headActions, ...shell }: {
  listingId: string;
  tab: ListingTab;
  /** Under the listing's title. */
  about?: ReactNode;
  /** The page's main actions, beside the title or at the foot of a phone's screen. */
  headActions?: ReactNode;
} & Pick<ComponentProps<typeof ManagerShell>, "actions" | "fill" | "full" | "assistant" | "foot" | "children">) {
  const listing = useListing(listingId).data;
  const waiting = useOverview().data?.find((l) => l.listing_id === listingId)?.waiting;
  const title = listing?.title || "Listing";
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <ManagerShell
      title={shell.fill ? title : current.title}
      tabTitle={tab === "listing" ? undefined : `${current.title}: ${title}`}
      crumbs={[{ title: "Home", href: "/" }, ...(shell.fill ? [] : [{ title, href: `/listings/${listingId}` }])]}
      head={{ title, badge: listing ? <Status listing={listing} /> : null, description: about, actions: headActions }}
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
            end={shell.fill ? <Status listing={listing} /> : null}
          />
        ) : null
      }
      {...shell}
    />
  );
}
