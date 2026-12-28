import type { Schemas } from "@hirevine/api-client";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";

/** The most people one decision request takes. */
const AT_ONCE = 200;

/** Advances or stops people, in as many requests as it takes. Neither can be undone, so when a later request fails, the
 *  answer still says who was moved, and lists everyone it didn't get to as skipped. */
export async function decide(listingId: string, action: "advance" | "stop", ids: string[], note: string) {
  const result: Schemas["StageDecisionResult"] = { changed: [], skipped: [] };
  for (let i = 0; i < ids.length; i += AT_ONCE) {
    try {
      const some = await unwrap(
        api.POST("/v1/application/listings/{listing_id}/decisions", {
          params: { path: { listing_id: listingId } },
          body: { action, all_recommended: false, application_ids: ids.slice(i, i + AT_ONCE), note },
        }),
      );
      result.changed.push(...some.changed);
      result.skipped.push(...some.skipped);
    } catch (e) {
      if (i === 0) throw e;
      result.skipped.push(...ids.slice(i).map((id) => ({ application_id: id, reason: `Not attempted: ${errorMessage(e)}` })));
      break;
    }
  }
  return result;
}
