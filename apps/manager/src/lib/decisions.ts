import type { Schemas } from "@hirevine/api-client";

type Row = Pick<Schemas["BoardRow"], "status" | "current">;

/** What a manager can do with a candidate now. The same rules the application service enforces: a scored
 *  stage can be advanced; a scored, failed or missed one can be stopped. While the candidate still has the
 *  stage to do, or once they've reached the outcome, there is nothing to decide. */
export function decidable({ status, current }: Row): { advance: boolean; stop: boolean } {
  if (status !== "active" || !current || current.node_type === "outcome") return { advance: false, stop: false };
  return {
    advance: current.status === "scored",
    stop: ["scored", "failed", "missed"].includes(current.status),
  };
}

/** Shortest note the audit trail takes (the service's own minimum). */
export const MIN_NOTE = 5;
