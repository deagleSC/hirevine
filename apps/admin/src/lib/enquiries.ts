import type { Schemas } from "@hirevine/api-client";

export type EnquiryStatus = Schemas["AdminEnquiry"]["status"];

/** Where an enquiry from a hiring team stands. */
export const ENQUIRY_STATUS: Record<EnquiryStatus, { label: string; variant: "info" | "warning" | "success" | "secondary" }> = {
  new: { label: "New", variant: "info" },
  contacted: { label: "Contacted", variant: "warning" },
  invited: { label: "Invited", variant: "success" },
  closed: { label: "Closed", variant: "secondary" },
};
