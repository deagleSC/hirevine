import { useQuery } from "@tanstack/react-query";

import { unwrap } from "@hirevine/web-core";

import { api } from "../api";

/** Everyone who applied to a listing and where they are now. */
export function useBoard(listingId: string) {
  return useQuery({
    queryKey: ["board", listingId],
    queryFn: () => unwrap(api.GET("/v1/application/listings/{listing_id}/board", { params: { path: { listing_id: listingId } } })),
  });
}
