import { CircleCheck, CircleHelp, CircleX, ExternalLink, RotateCw, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";

import type { Vendor } from "../lib/integrations";

type Tone = "success" | "warning" | "destructive" | "muted";
type Look = [tone: Tone, icon: LucideIcon, label: string];

const LOOKS = {
  ok: ["success", CircleCheck, "Operational"],
  degraded: ["warning", TriangleAlert, "Degraded"],
  slow: ["warning", TriangleAlert, "Slow"],
  down: ["destructive", CircleX, "Down"],
  unknown: ["muted", CircleHelp, "Unknown"],
  live: ["success", CircleCheck, "Live"],
  passed: ["success", CircleCheck, "Passed"],
  failed: ["destructive", CircleX, "Failed"],
  building: ["muted", RotateCw, "Building"],
  running: ["muted", RotateCw, "Running"],
  skipped: ["muted", CircleHelp, "Skipped"],
  cancelled: ["muted", CircleHelp, "Cancelled"],
} satisfies Record<string, Look>;

export type Status = keyof typeof LOOKS;

/** How an integration is: what it reports, unless we are close to a limit of our own. */
export function VendorBadge({ vendor: v }: { vendor: Vendor }) {
  const near = v.figures.reduce<string | null>((worst, f) => (f.level === "over" ? "over" : f.level === "warning" && worst !== "over" ? "warning" : worst), null);
  if (v.health !== "ok" || !near) return <StatusBadge status={v.health} />;
  return <Badge variant={near === "over" ? "destructive" : "warning"}><TriangleAlert aria-hidden /> {near === "over" ? "At its limit" : "Near a limit"}</Badge>;
}

/** One word for how something is doing, the same on every page. */
export function StatusBadge({ status }: { status: Status }) {
  const [tone, Icon, label] = LOOKS[status];
  return (
    <Badge variant={tone}>
      <Icon aria-hidden /> {label}
    </Badge>
  );
}

const FAILED = ["failure", "timed_out", "startup_failure"];

/** GitHub's word for how a run ended, in ours. */
export function runStatus({ result }: Schemas["AdminWorkflowRun"]): Status {
  if (result === "success") return "passed";
  if (FAILED.includes(result)) return "failed";
  return result === "running" || result === "skipped" ? result : "cancelled";
}

export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link hover:opacity-80">
      {children} <ExternalLink aria-hidden className="size-3.5" />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
