import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";

type Listing = Schemas["AdminListing"];

const STATUS = { draft: "Draft", published: "Published", closed: "Closed" } as const;

export function ListingStatus({ listing }: { listing: Listing }) {
  if (listing.hidden) return <Badge variant="warning">Hidden</Badge>;
  return <Badge variant={listing.status === "published" ? "success" : "outline"}>{STATUS[listing.status]}</Badge>;
}

/** Hide a listing from the job board (applications stop) or put it back. Both ask why. */
export function ModerateButton({ listing }: { listing: Listing }) {
  const queryClient = useQueryClient();
  const act = useMutation({
    mutationFn: (reason: string) =>
      listing.hidden
        ? unwrap(api.POST("/v1/admin/listings/{listing_id}/restore", { params: { path: { listing_id: listing.id } }, body: { reason } }))
        : unwrap(api.POST("/v1/admin/listings/{listing_id}/hide", { params: { path: { listing_id: listing.id } }, body: { reason } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
      void queryClient.invalidateQueries({ queryKey: ["workspace", listing.workspace_id] });
    },
  });
  const name = listing.title || "this listing";
  return listing.hidden ? (
    <ReasonDialog
      trigger={<Button variant="ghost" size="sm">Restore</Button>}
      title={`Restore ${name}?`}
      description="The listing returns to the job board and candidates can apply. The hiring team is notified."
      confirmLabel="Restore listing"
      onConfirm={(reason) => act.mutateAsync(reason)}
    />
  ) : (
    <ReasonDialog
      trigger={<Button variant="ghost" size="sm">Hide</Button>}
      title={`Hide ${name}?`}
      description="The listing is removed from the job board and stops accepting applications. Existing applications are not affected. The hiring team is notified, including your reason."
      confirmLabel="Hide listing"
      destructive
      onConfirm={(reason) => act.mutateAsync(reason)}
    />
  );
}
