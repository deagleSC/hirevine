import { CircleCheck, CircleDashed, Flag, Sparkles, ThumbsUp, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { cn } from "@hirevine/ui/lib/utils";

export type OutcomeDecision = "shortlist" | "not_selected";
export type OutcomeMessageStatus = "pending" | "drafted" | "template" | "edited";

export interface OutcomeRelative {
  rank: number;
  poolSize: number;
  /** Only for pools of 10 or more. */
  percentile: number | null;
  /** Who the candidate is ranked against, such as "Completed resume and take-home". */
  poolLabel: string;
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
};

/** "3 of 12, 83rd percentile": the percentile only when the pool is big enough to mean something. */
export function relativeText(r: OutcomeRelative) {
  return r.percentile == null ? `${r.rank} of ${r.poolSize}` : `${r.rank} of ${r.poolSize}, ${ordinal(r.percentile)} percentile`;
}

/** The absolute score with how much of the pipeline it covers. A score from one step out of four reads very
 *  differently from one from all four, so coverage is always beside it. */
export function OutcomeScore({
  absolute,
  done,
  total,
  className,
}: {
  absolute: number | null;
  done: number;
  total: number;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-col items-end gap-0.5", className)}>
      <span className="font-medium tabular-nums">{absolute == null ? "–" : Math.round(absolute)}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {done} of {total} steps
      </span>
    </span>
  );
}

/** Where the candidate stands among people who completed the same steps. For the hiring team only: candidates
 *  never see it. */
export function OutcomeRank({ relative, className }: { relative: OutcomeRelative | null; className?: string }) {
  if (!relative) return <span className={cn("text-muted-foreground", className)}>–</span>;
  return (
    <span className={cn("inline-flex flex-col gap-0.5", className)}>
      <span className="tabular-nums">{relativeText(relative)}</span>
      <span className="text-xs text-muted-foreground">{relative.poolLabel}</span>
    </span>
  );
}

export function DecisionBadge({ decision, suggested = false }: { decision: OutcomeDecision | null; suggested?: boolean }) {
  if (!decision) return <span className="text-muted-foreground">–</span>;
  const shortlist = decision === "shortlist";
  return (
    <Badge variant={shortlist ? "success" : "secondary"}>
      {shortlist ? <ThumbsUp aria-hidden /> : <Flag aria-hidden />}
      {shortlist ? "Shortlist" : "Not selected"}
      {suggested ? <span className="sr-only"> (suggested)</span> : null}
    </Badge>
  );
}

const MESSAGE: Record<OutcomeMessageStatus, { label: string; variant: "outline" | "violet" | "warning" | "secondary"; icon: typeof Sparkles }> = {
  pending: { label: "Drafting", variant: "outline", icon: CircleDashed },
  drafted: { label: "AI draft", variant: "violet", icon: Sparkles },
  template: { label: "Template", variant: "warning", icon: TriangleAlert },
  edited: { label: "Edited", variant: "secondary", icon: CircleCheck },
};

/** Where a candidate's message is: still drafting, an AI draft to review, the neutral template (the draft
 *  couldn't pass the checks), or edited by the hiring team. */
export function MessageStatusBadge({ status }: { status: OutcomeMessageStatus | null }) {
  if (!status) return <span className="text-muted-foreground">–</span>;
  const s = MESSAGE[status];
  return (
    <Badge variant={s.variant}>
      <s.icon aria-hidden />
      {s.label}
    </Badge>
  );
}

/** A message body as plain paragraphs, with "- " lines as a list. Bodies are plain text: never HTML. */
export function LetterBody({ body, className }: { body: string; className?: string }) {
  const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className={cn("flex flex-col gap-3 text-sm leading-relaxed", className)}>
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        const items = lines.filter((l) => l.startsWith("- "));
        if (items.length && items.length >= lines.length - 1) {
          const head = lines[0]!.startsWith("- ") ? null : lines[0];
          return (
            <div key={i} className="flex flex-col gap-1">
              {head ? <p className="font-medium">{head}</p> : null}
              <ul className="list-disc space-y-1 pl-5">
                {items.map((l, j) => (
                  <li key={j}>{l.slice(2)}</li>
                ))}
              </ul>
            </div>
          );
        }
        return (
          <p key={i} className="whitespace-pre-line">
            {block}
          </p>
        );
      })}
    </div>
  );
}

export interface OutcomeLetterProps {
  title: string;
  company?: string;
  /** What the candidate sees: shortlisted or not selected. */
  decision: "shortlisted" | "not_selected";
  body: string;
  /** The steps of the pipeline and whether the candidate reached each. */
  steps?: { label: string; reached: boolean }[];
  footer?: ReactNode;
}

/** The released outcome as a candidate sees it: the decision, the hiring team's message and the steps they
 *  reached. Never a score, a rank or anything about other candidates. */
export function OutcomeLetter({ title, company, decision, body, steps = [], footer }: OutcomeLetterProps) {
  const shortlisted = decision === "shortlisted";
  return (
    <Card>
      <CardHeader>
        <CardDescription>{company ? `${company} · ${title}` : title}</CardDescription>
        <CardTitle className="font-heading text-xl">{shortlisted ? "You have been shortlisted" : "Your application was not successful"}</CardTitle>
        <CardAction>
          <Badge variant={shortlisted ? "success" : "secondary"}>
            {shortlisted ? <ThumbsUp aria-hidden /> : <Flag aria-hidden />}
            {shortlisted ? "Shortlisted" : "Not selected"}
          </Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <LetterBody body={body} />
        {steps.length ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">Completed steps</p>
            <ul className="flex flex-wrap gap-2" aria-label="Steps">
              {steps.map((s) => (
                <li key={s.label}>
                  <Badge variant={s.reached ? "success" : "outline"}>
                    {s.reached ? <CircleCheck aria-hidden /> : <CircleDashed aria-hidden />}
                    {s.label}
                    <span className="sr-only">{s.reached ? " (completed)" : " (not reached)"}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
      {footer ? <CardFooter>{footer}</CardFooter> : null}
    </Card>
  );
}
