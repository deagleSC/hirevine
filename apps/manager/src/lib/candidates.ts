import { useQuery } from "@tanstack/react-query";

import { unwrap, unwrapAll, unwrapNumbered } from "@hirevine/web-core";

import { api } from "../api";
import type { Filter, Sort } from "./queue";

// Everything here is under ["board", listingId], so a decision refreshes all of it at once.
const at = (listingId: string) => ({ path: { listing_id: listingId } });
const CANDIDATES = "/v1/application/listings/{listing_id}/candidates";
/** The most people one request can name. */
const NAMED = 100;

/** How many people are at each stage and wait on the manager, how the listing is closing, and the reply date. */
export function useSummary(listingId: string) {
  return useQuery({
    queryKey: ["board", listingId, "summary"],
    queryFn: () => unwrap(api.GET("/v1/application/listings/{listing_id}/candidates/summary", { params: at(listingId) })),
  });
}

/** One page of the candidates table. The page before stays on screen while the next one loads. */
export function useCandidates(listingId: string, query: { show: Filter; q: string; sort: Sort; page: number }) {
  return useQuery({
    queryKey: ["board", listingId, "table", query],
    queryFn: () => unwrap(api.GET(CANDIDATES, { params: { ...at(listingId), query } })),
    placeholderData: (before, from) => (from?.queryKey[1] === listingId ? before : undefined),
  });
}

/** Everyone waiting on the manager, in the order to review them, narrowed as the table is. */
export const loadQueue = (listingId: string, narrow: { show?: Filter; q?: string } = {}) =>
  unwrapAll((query) =>
    api.GET("/v1/application/listings/{listing_id}/candidates/queue", { params: { ...at(listingId), query: { ...narrow, ...query } } }),
  );

export function useQueue(listingId: string, { enabled = true } = {}) {
  return useQuery({ queryKey: ["board", listingId, "queue"], enabled, queryFn: () => loadQueue(listingId) });
}

/** Everyone with a stage to do or being scored, whoever applied first on top. */
export function useInStage(listingId: string) {
  return useQuery({
    queryKey: ["board", listingId, "in-stage"],
    queryFn: () =>
      unwrapNumbered((query) => api.GET(CANDIDATES, { params: { ...at(listingId), query: { ...query, show: "in_progress", sort: "oldest" } } })),
  });
}

/** The people an answer names, as the table shows them. */
export function usePeople(listingId: string, ids: string[]) {
  return useQuery({
    queryKey: ["board", listingId, "people", ids],
    enabled: ids.length > 0,
    placeholderData: (before, from) => (from?.queryKey[1] === listingId ? before : undefined),
    queryFn: async () => {
      const some = Array.from({ length: Math.ceil(ids.length / NAMED) }, (_, i) =>
        unwrap(api.GET(CANDIDATES, { params: { ...at(listingId), query: { ids: ids.slice(i * NAMED, (i + 1) * NAMED), page_size: NAMED } } })));
      return (await Promise.all(some)).flatMap((page) => page.items);
    },
  });
}
