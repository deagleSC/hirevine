import { CircleCheck, CircleHelp, CircleX, ExternalLink, RotateCw, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";

type Tone = "success" | "warning" | "destructive" | "secondary";
type Look = [tone: Tone, icon: LucideIcon, label: string];

const LOOKS = {
  ok: ["success", CircleCheck, "Operational"],
  degraded: ["warning", TriangleAlert, "Degraded"],
  slow: ["warning", TriangleAlert, "Slow"],
  down: ["destructive", CircleX, "Down"],
  unknown: ["secondary", CircleHelp, "Unknown"],
  live: ["success", CircleCheck, "Live"],
  passed: ["success", CircleCheck, "Passed"],
  failed: ["destructive", CircleX, "Failed"],
  building: ["secondary", RotateCw, "Building"],
  running: ["secondary", RotateCw, "Running"],
  skipped: ["secondary", CircleHelp, "Skipped"],
  cancelled: ["secondary", CircleHelp, "Cancelled"],
} satisfies Record<string, Look>;

export type Status = keyof typeof LOOKS;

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
