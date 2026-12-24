import { useQuery } from "@tanstack/react-query";

import { api } from "../api";
import { unwrap } from "./http";

export function useListing(listingId: string) {
  return useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
}
