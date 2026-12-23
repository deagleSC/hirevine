import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleDot,
  Clock,
  FileText,
  Flag,
  Hourglass,
  LogOut,
  MessagesSquare,
  NotebookPen,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@hirevine/ui/components/badge";

export type StageType = "resume_analysis" | "take_home" | "online_assessment" | "ai_interview" | "outcome";
export type StageStatus =
  | "invited"
  | "in_progress"
  | "submitted"
  | "scored"
  | "failed"
  | "missed"
  | "advanced"
  | "stopped"
  | "withdrawn";

type Variant = "secondary" | "info" | "success" | "warning" | "outline";

/** Each stage's name and icon. Stages have no colour: colour is for live status, so people who need
 *  attention stand out. */
export const STAGES: Record<StageType, { label: string; short: string; icon: LucideIcon }> = {
  resume_analysis: { label: "Resume analysis", short: "Resume", icon: FileText },
  take_home: { label: "Take-home assignment", short: "Take-home", icon: NotebookPen },
  online_assessment: { label: "Online assessment", short: "Assessment", icon: Clock },
  ai_interview: { label: "AI interview", short: "Interview", icon: MessagesSquare },
  outcome: { label: "Outcome", short: "Outcome", icon: Flag },
};

const STATUSES: Record<StageStatus, { label: string; variant: Variant; icon: LucideIcon }> = {
  invited: { label: "Invited", variant: "info", icon: CircleDot },
  in_progress: { label: "In progress", variant: "info", icon: Hourglass },
  submitted: { label: "Scoring", variant: "outline", icon: CircleDashed },
  scored: { label: "Scored", variant: "outline", icon: CircleCheck },
  failed: { label: "Couldn't score", variant: "warning", icon: TriangleAlert },
  missed: { label: "Missed", variant: "warning", icon: TriangleAlert },
  advanced: { label: "Advanced", variant: "success", icon: CircleCheck },
  stopped: { label: "Stopped", variant: "secondary", icon: Ban },
  withdrawn: { label: "Withdrawn", variant: "secondary", icon: LogOut },
};

/** The stage a candidate is at. */
export function StageBadge({ type, short = false }: { type: StageType; short?: boolean }) {
  const s = STAGES[type];
  return (
    <Badge variant="ghost" className="px-0">
      <s.icon className="text-muted-foreground" aria-hidden />
      {short ? s.short : s.label}
    </Badge>
  );
}

/** Where a stage run stands: an icon and one or two words. */
export function StageStatusBadge({ status }: { status: StageStatus }) {
  const s = STATUSES[status];
  return (
    <Badge variant={s.variant}>
      <s.icon aria-hidden />
      {s.label}
    </Badge>
  );
}
