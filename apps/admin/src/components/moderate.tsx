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
      trigger={<Button variant="outline" size="sm">Restore</Button>}
      title={`Restore ${name}?`}
      description="It shows on the job board again and candidates can apply. The hiring team is told."
      confirmLabel="Restore listing"
      onConfirm={(reason) => act.mutateAsync(reason)}
    />
  ) : (
    <ReasonDialog
      trigger={<Button variant="outline" size="sm">Hide</Button>}
      title={`Hide ${name}?`}
      description="It leaves the job board and its page stops taking applications. Candidates who applied keep their applications. The hiring team is told, with your reason."
      confirmLabel="Hide listing"
      destructive
      onConfirm={(reason) => act.mutateAsync(reason)}
    />
  );
}
