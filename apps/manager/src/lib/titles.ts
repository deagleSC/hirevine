import { unwrapList } from "@hirevine/web-core";
import { useTitles } from "@hirevine/web-core/pages";

import { api } from "../api";

/** Titles by ID for the listings a page shows. Undefined until the page knows which. */
export function useListingTitles(ids: string[] | undefined) {
  return useTitles(ids, (some) => unwrapList(api.GET("/v1/listing/listings", { params: { query: { ids: some } } })));
}
