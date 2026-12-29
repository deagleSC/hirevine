import { CalendarClock, ExternalLink, FileText, FolderGit2, GitCommitHorizontal, Quote, Sparkles, TriangleAlert, XCircle } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { dateTime } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";

import { Recommendation } from "./recommendation";

export interface TakeHomeEvidence {
  file: string;
  line: number;
  quote: string;
  /** The line on GitHub at the pinned commit; none for documents. */
  url?: string | null;
}

export interface TakeHomeItem {
  id: string;
  name: string;
  description?: string;
  weight: number;
  /** 0 not shown, 1 attempted, 2 partly met, 3 met, 4 exceeded. */
  level: number;
  label: string;
  evidence: TakeHomeEvidence[];
  feedback: string;
}

export interface TakeHomeSubmission {
  kind: "github" | "document";
  url?: string | null;
  repoFullName?: string | null;
  commitSha?: string | null;
  filename?: string | null;
  submittedAt: string;
}

export interface TakeHomeRejection {
  at: string;
  kind: "github" | "document";
  message: string;
  url?: string | null;
  filename?: string | null;
}

export interface TakeHomeReportProps {
  /** 0 to 100, or null before review. */
  score: number | null;
  status: "invited" | "submitted" | "reviewed" | "needs_review" | "missed" | "closed";
  reason?: string | null;
  threshold?: number | null;
  recommendation?: "advance" | "stop" | null;
  /** What the hiring team decided at this stage, once they have. */
  decided?: "advanced" | "stopped" | null;
  deadline?: string | null;
  extensions?: number;
  submission?: TakeHomeSubmission | null;
  rejections?: TakeHomeRejection[];
  items?: TakeHomeItem[];
  filesRead?: number | null;
  skipped?: Record<string, number>;
  partial?: boolean;
  injectionFlags?: { path: string; lineNo: number | null; excerpt: string }[];
  flags?: string[];
  override?: { aiScore: number | null; note: string } | null;
  /** Formats a timestamp for display (the app's locale and time zone). */
  formatDate?: (iso: string) => string;
  /** Actions such as "Change score" or "Give more time". */
  footer?: ReactNode;
}

const FLAGS: Record<string, string> = {
  possible_injection: "Embedded instructions detected",
  flagged_quote: "Quote from a flagged line excluded",
  no_evidence: "A rating without supporting evidence was removed",
  partial_review: "Large repository: partially reviewed",
};

const NEEDS_REVIEW: Record<string, string> = {
  submission_unavailable: "The repository or document could not be retrieved. Review it manually.",
  nothing_to_review: "No readable content was found in the submission. Review it manually.",
  model_failed: "The AI review was not completed. Review the submission manually.",
};

const SKIPPED: Record<string, string> = {
  dependencies_or_build: "dependency or build",
  lock_file: "lock",
  binary_or_generated: "binary or generated",
  large_file: "very large",
  over_budget: "beyond the review limit",
  empty: "empty",
};

const LEVEL_TONE = ["bg-quiet", "bg-destructive", "bg-warning-foreground", "bg-success-foreground", "bg-teal-foreground"] as const;

function Level({ level, label }: { level: number; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={cn("h-2 w-4 rounded-full", n <= level ? LEVEL_TONE[level] : "bg-quiet")} />
        ))}
      </span>
      <span className="w-20 text-right text-sm tabular-nums">
        {label}
        <span className="sr-only">, level {level} of 4</span>
      </span>
    </span>
  );
}

const shortSha = (sha?: string | null) => (sha ? sha.slice(0, 7) : "");

/** A candidate's take-home, for the hiring team: what was handed in (the pinned commit or the document), what
 *  was refused on the way, the score against the threshold, then each rubric item's level with the quotes that
 *  show it, linked to the line on GitHub. */
export function TakeHomeReport(props: TakeHomeReportProps) {
  const { score, status, threshold, recommendation, override, flags = [], items = [], rejections = [], submission } = props;
  const fmt = props.formatDate ?? dateTime;
  const description =
    status === "reviewed"
      ? (threshold != null ? `Threshold ${threshold}.` : "")
      : status === "needs_review"
        ? (NEEDS_REVIEW[props.reason ?? ""] ?? "Automatic review was unsuccessful. Review the submission manually.")
        : status === "submitted"
          ? props.reason === "waiting_budget"
            ? "Submitted. Review resumes when the daily AI budget resets."
            : "Submitted. Review in progress…"
          : status === "missed"
            ? "The deadline passed without a submission."
            : status === "closed"
              ? "Closed: the candidate withdrew."
              : "Awaiting the candidate.";
  const skipped = Object.entries(props.skipped ?? {}).filter(([, n]) => n > 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          Take-home assignment
          {score !== null ? (
            <>
              <span className="font-heading text-2xl tabular-nums">{Math.round(score)}</span>
              <span className="text-sm font-normal text-muted-foreground">/ 100</span>
            </>
          ) : null}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>
          {override ? (
            <Badge variant="outline">Adjusted by your team</Badge>
          ) : score !== null ? (
            <Badge variant="ai">
              <Sparkles aria-hidden /> AI reviewed
            </Badge>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {recommendation && score !== null ? (
          <Recommendation recommendation={recommendation} score={score} threshold={threshold} overridden={!!override} decided={props.decided} />
        ) : null}
        {override ? (
          <p className="text-sm text-muted-foreground">
            AI score {override.aiScore === null ? "none" : Math.round(override.aiScore)}. Note: {override.note}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-1.5">
          {props.deadline && ["invited", "missed"].includes(status) ? (
            <Badge variant={status === "missed" ? "warning" : "outline"}>
              <CalendarClock aria-hidden /> {status === "missed" ? "Was due" : "Due"} {fmt(props.deadline)}
            </Badge>
          ) : null}
          {props.extensions ? (
            <Badge variant="outline">
              <CalendarClock aria-hidden /> Deadline extended
            </Badge>
          ) : null}
          {flags.map((f) => (
            <Badge key={f} variant="warning">
              <TriangleAlert aria-hidden /> {FLAGS[f] ?? f.replace(/_/g, " ")}
            </Badge>
          ))}
        </div>

        {submission ? (
          <section aria-label="Submission" className="flex flex-col gap-1 rounded-lg border bg-muted p-3 text-sm">
            {submission.kind === "github" ? (
              <>
                <span className="flex flex-wrap items-center gap-2">
                  <FolderGit2 className="size-4" aria-hidden />
                  <a href={submission.url ?? "#"} target="_blank" rel="noreferrer" className="font-medium text-link hover:opacity-80">
                    {submission.repoFullName ?? submission.url}
                  </a>
                  {submission.commitSha && submission.url ? (
                    <a
                      href={`${submission.url}/tree/${submission.commitSha}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground"
                    >
                      <GitCommitHorizontal className="size-3.5" aria-hidden />
                      {shortSha(submission.commitSha)}
                      <span className="sr-only">(pinned commit)</span>
                    </a>
                  ) : null}
                </span>
                <span className="text-muted-foreground">
                  Submitted {fmt(submission.submittedAt)}. Only this commit was reviewed. Later changes are not considered.
                </span>
              </>
            ) : (
              <>
                <span className="flex items-center gap-2">
                  <FileText className="size-4" aria-hidden />
                  <span className="font-medium">{submission.filename ?? "Document"}</span>
                </span>
                <span className="text-muted-foreground">Submitted {fmt(submission.submittedAt)}.</span>
              </>
            )}
            {props.filesRead != null ? (
              <span className="text-muted-foreground">
                Read {props.filesRead} {props.filesRead === 1 ? "file" : "files"}
                {skipped.length
                  ? `; skipped ${skipped.map(([k, n]) => `${n} ${SKIPPED[k] ?? k.replace(/_/g, " ")}`).join(", ")}`
                  : ""}
                .
              </span>
            ) : null}
          </section>
        ) : null}

        {rejections.length ? (
          <Collapsible>
            <CollapsibleTrigger className="text-sm text-link hover:opacity-80">
              {rejections.length} {rejections.length === 1 ? "attempt was" : "attempts were"} rejected before this submission
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul className="mt-2 flex flex-col gap-1.5 text-sm" aria-label="Rejected attempts">
                {rejections.map((r, i) => (
                  <li key={i} className="flex gap-2">
                    <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span>
                      <span className="text-muted-foreground">{fmt(r.at)} · </span>
                      {r.url ?? r.filename}: {r.message}
                    </span>
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        ) : null}

        {props.injectionFlags?.length ? (
          <div className="rounded-md bg-warning px-3 py-2 text-sm text-warning-foreground">
            <p className="font-medium">Text intended to influence the review was detected and disregarded:</p>
            <ul className="mt-1 list-disc pl-4">
              {props.injectionFlags.slice(0, 3).map((f, i) => (
                <li key={i}>
                  {f.path}
                  {f.lineNo ? `:${f.lineNo}` : ""} <q>{f.excerpt}</q>
                </li>
              ))}
            </ul>
            {props.injectionFlags.length > 3 ? (
              <Collapsible>
                <CollapsibleTrigger className="mt-1 hover:opacity-80">
                  {props.injectionFlags.length - 3} more
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <ul className="mt-1 list-disc pl-4">
                    {props.injectionFlags.slice(3).map((f, i) => (
                      <li key={i}>
                        {f.path}
                        {f.lineNo ? `:${f.lineNo}` : ""} <q>{f.excerpt}</q>
                      </li>
                    ))}
                  </ul>
                </CollapsibleContent>
              </Collapsible>
            ) : null}
            <p className="mt-1 text-xs">These lines were excluded from the AI review and do not count as evidence. Check whether they are legitimate content.</p>
          </div>
        ) : null}

        {items.length ? (
          <ol className="flex flex-col divide-y" aria-label="Rubric">
            {items.map((it) => (
              <li key={it.id}>
                <Collapsible className="py-3" defaultOpen={false}>
                  <CollapsibleTrigger className="flex w-full items-center gap-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                    <span className="flex-1">
                      <span className="font-medium">{it.name}</span>
                      <span className="text-muted-foreground"> · weight {it.weight}</span>
                    </span>
                    <Level level={it.level} label={it.label} />
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-3 flex flex-col gap-2 text-sm">
                    {it.description ? <p className="text-muted-foreground">{it.description}</p> : null}
                    {it.evidence.length ? (
                      <ul className="flex flex-col gap-2" aria-label={`Evidence for ${it.name}`}>
                        {it.evidence.map((ev, i) => (
                          <li key={i} className="flex flex-col gap-0.5">
                            {ev.url ? (
                              <a href={ev.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-link hover:opacity-80">
                                {ev.file}:{ev.line} <ExternalLink className="size-3" aria-hidden />
                              </a>
                            ) : (
                              <span className="font-mono text-xs text-muted-foreground">
                                {ev.file}, line {ev.line}
                              </span>
                            )}
                            <blockquote className="flex gap-1.5 rounded-md bg-muted px-2 py-1 font-mono text-xs whitespace-pre-wrap">
                              <Quote className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                              <span>{ev.quote}</span>
                            </blockquote>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-muted-foreground">No supporting evidence in the submission.</p>
                    )}
                    {it.feedback ? <p>{it.feedback}</p> : null}
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ol>
        ) : null}
      </CardContent>
      {props.footer ? <CardFooter className="flex flex-wrap gap-2">{props.footer}</CardFooter> : null}
    </Card>
  );
}
