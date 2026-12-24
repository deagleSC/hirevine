import type { Schemas } from "@hirevine/api-client";

/** Where a support request came from. */
export const SOURCE: Record<Schemas["AdminSupportRequest"]["source"], string> = {
  manager: "Hiring team",
  candidate: "Candidate",
  public: "Visitor",
};
