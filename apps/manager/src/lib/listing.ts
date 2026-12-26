import { useQuery } from "@tanstack/react-query";

import { unwrap } from "@hirevine/web-core";

import { api } from "../api";

export function useListing(listingId: string) {
  return useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
}
