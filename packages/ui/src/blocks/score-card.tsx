import { CircleAlert, CircleCheck, Quote, Sparkles, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Progress } from "@hirevine/ui/components/progress";
import { cn } from "@hirevine/ui/lib/utils";

import { Recommendation } from "./recommendation";

export interface ScoreCriterion {
  id: string;
  name: string;
  score: number;
  max: number;
  mustHave?: boolean;
  rationale?: string;
  /** The quoted evidence, verified against what the AI was shown. Empty when there is none. */
  quote?: string;
  /** Where the quote is, such as "Line 12". */
  where?: string;
}

export interface ScoreCardProps {
  title: string;
  /** 0 to 100, or null while scoring runs. */
  score: number | null;
  threshold?: number | null;
  recommendation?: "advance" | "stop" | null;
  /** What the hiring team decided at this stage, once they have. */
  decided?: "advanced" | "stopped" | null;
  criteria: ScoreCriterion[];
  /** Shown as warning badges, such as "Possible injection". */
  flags?: string[];
  /** The manager changed the AI's score: shows both. */
  override?: { aiScore: number | null; note: string } | null;
  description?: ReactNode;
  footer?: ReactNode;
  onSelectCriterion?: (id: string) => void;
}

/** Rubric score for one stage: the overall score against the stage's threshold, then one row per
 *  criterion with a bar, the score and its quoted evidence. AI scores carry a violet "AI scored" badge
 *  until a person changes them. */
export function ScoreCard({ title, score, threshold, recommendation, decided, criteria, flags = [], override, description, footer, onSelectCriterion }: ScoreCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          {title}
          <span className="font-heading text-2xl tabular-nums">{score === null ? "…" : Math.round(score)}</span>
          {score !== null ? <span className="text-sm font-normal text-muted-foreground">/ 100</span> : null}
        </CardTitle>
        <CardDescription>
          {description ??
            (threshold != null ? `Threshold ${threshold}.` : "")}
        </CardDescription>
        <CardAction className="flex flex-col items-end gap-1">
          {override ? (
            <Badge variant="outline">Changed by you</Badge>
          ) : (
            <Badge variant="violet">
              <Sparkles aria-hidden /> AI scored
            </Badge>
          )}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {recommendation && score !== null ? (
          <Recommendation recommendation={recommendation} score={score} threshold={threshold} overridden={!!override} decided={decided} />
        ) : null}
        {override ? (
          <p className="text-sm text-muted-foreground">
            AI score {override.aiScore === null ? "none" : Math.round(override.aiScore)}. Your note: {override.note}
          </p>
        ) : null}
        {flags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {flags.map((f) => (
              <Badge key={f} variant="warning">
                <TriangleAlert aria-hidden /> {f}
              </Badge>
            ))}
          </div>
        ) : null}
        <ul className="flex flex-col gap-4">
          {criteria.map((c) => {
            const pct = c.max ? (100 * c.score) / c.max : 0;
            const body = (
              <>
                <div className="flex items-center gap-2 text-sm">
                  {c.score > 0 ? (
                    <CircleCheck className="size-4 text-success-foreground" aria-hidden />
                  ) : (
                    <CircleAlert className="size-4 text-muted-foreground" aria-hidden />
                  )}
                  <span className="font-medium">{c.name}</span>
                  {c.mustHave ? <Badge variant="outline">Must-have</Badge> : null}
                  <span className="ml-auto tabular-nums text-muted-foreground">
                    {c.score} / {c.max}
                  </span>
                </div>
                <Progress value={pct} aria-label={`${c.name}: ${c.score} of ${c.max}`} className="h-1.5" />
                {c.quote ? (
                  <blockquote className="flex gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                    <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span>
                      {c.quote}
                      {c.where ? <span className="ml-2 text-xs text-muted-foreground">{c.where}</span> : null}
                    </span>
                  </blockquote>
                ) : (
                  <p className="text-sm text-muted-foreground">No evidence found{c.mustHave ? " for a must-have" : ""}.</p>
                )}
                {c.rationale ? <p className="text-xs text-muted-foreground">{c.rationale}</p> : null}
              </>
            );
            return (
              <li key={c.id} className="flex flex-col gap-1.5">
                {onSelectCriterion ? (
                  <button
                    type="button"
                    onClick={() => onSelectCriterion(c.id)}
                    className={cn("flex flex-col gap-1.5 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}
                  >
                    {body}
                  </button>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
      {footer ? <CardFooter className="justify-end gap-2">{footer}</CardFooter> : null}
    </Card>
  );
}
