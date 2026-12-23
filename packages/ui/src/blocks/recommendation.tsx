import { CircleCheck, OctagonAlert, UserRound } from "lucide-react";

import { cn } from "@hirevine/ui/lib/utils";

export interface RecommendationProps {
  recommendation: "advance" | "stop";
  score?: number | null;
  threshold?: number | null;
  /** The hiring team changed the score, so the recommendation follows theirs. */
  overridden?: boolean;
  /** What the hiring team decided at this stage, once they have. */
  decided?: "advanced" | "stopped" | null;
}

function gap(score: number, threshold: number) {
  const d = Math.round(score) - threshold;
  if (d === 0) return `right at your threshold of ${threshold}`;
  return `${Math.abs(d)} ${Math.abs(d) === 1 ? "point" : "points"} ${d > 0 ? "above" : "below"} your threshold of ${threshold}`;
}

/** What the AI recommends at one stage, why, and whose call it is. It's the first thing in a stage report,
 *  so a manager doesn't have to compare the score with the threshold themselves. */
export function Recommendation({ recommendation, score, threshold, overridden, decided }: RecommendationProps) {
  const advance = recommendation === "advance";
  const Icon = advance ? CircleCheck : OctagonAlert;
  return (
    <div
      role="note"
      aria-label="AI recommendation"
      className={cn(
        "flex items-start gap-3 rounded-lg p-4",
        advance ? "bg-success text-success-foreground" : "bg-warning text-warning-foreground",
      )}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-xs font-medium">{overridden ? "Based on your score" : "AI recommendation"}</p>
        <p className="font-heading text-lg leading-tight font-semibold">{advance ? "Advance this candidate" : "Don't advance this candidate"}</p>
        {score != null && threshold != null ? (
          <p className="text-sm">
            Scored {Math.round(score)}, {gap(score, threshold)}.
          </p>
        ) : null}
        <p className="flex items-center gap-1.5 text-sm">
          <UserRound className="size-3.5 shrink-0" aria-hidden />
          {decided === "advanced" ? "Already advanced to the next step." : decided === "stopped" ? "Already stopped at this step." : "The decision is yours."}
        </p>
      </div>
    </div>
  );
}
