import { useQuery } from "@tanstack/react-query";

import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import type { Stage } from "./next";

/** The application a task belongs to, and where that task is in the process: "Stage 2 of 5". */
export function useApplication(applicationId: string, node: Stage["node_type"]) {
  const app = useQuery({
    queryKey: ["applications", applicationId],
    queryFn: () => unwrap(api.GET("/v1/application/applications/mine/{application_id}", { params: { path: { application_id: applicationId } } })),
  });
  const at = app.data?.stages.findIndex((s) => s.node_type === node) ?? -1;
  return {
    app: app.data,
    /** "Backend engineer · Acme Labs" */
    role: app.data ? [app.data.listing_title, app.data.company].filter(Boolean).join(" · ") : "",
    stage: app.data && at >= 0 ? `Stage ${at + 1} of ${app.data.stages.length}` : null,
    back: { title: app.data?.listing_title ?? "Application", href: `/applications/${applicationId}` },
  };
}
