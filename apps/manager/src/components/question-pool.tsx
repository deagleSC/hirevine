import { useQuery } from "@tanstack/react-query";
import { Check, ListChecks, Sparkles } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { unwrap } from "../lib/http";

type PoolQuestion = Schemas["OaPoolQuestion"];

const ATTEMPTS: [string, string][] = [
  ["invited", "not started"],
  ["in_progress", "taking it now"],
  ["submitted", "grading"],
  ["graded", "graded"],
  ["needs_review", "need you"],
  ["missed", "missed"],
];

function Question({ q, n }: { q: PoolQuestion; n: number }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground tabular-nums">{n}.</span>
        <Badge variant="outline">{q.skill || "General"}</Badge>
        <Badge variant="outline">{q.difficulty}</Badge>
        <Badge variant="outline">{q.kind === "mcq" ? "Multiple choice" : "Open answer"}</Badge>
      </div>
      <p className="text-sm whitespace-pre-wrap">{q.prompt}</p>
      {q.kind === "mcq" ? (
        <ul className="flex flex-col gap-1 text-sm">
          {q.options.map((o, i) => (
            <li key={o} className={i === q.answer_index ? "flex items-start gap-1.5 text-success-foreground" : "flex items-start gap-1.5 text-muted-foreground"}>
              {i === q.answer_index ? <Check className="mt-0.5 size-4 shrink-0" aria-label="Answer key" /> : <span className="size-4 shrink-0" />}
              {o}
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-sm">
          <p className="text-muted-foreground">A strong answer:</p>
          <ul className="list-disc pl-5">
            {q.rubric.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/** The online assessment's question pool for a published listing: what was generated, the answer keys and
 *  rubrics, and how many candidates are at each point. Each candidate answers a draw from it. */
export function QuestionPool({ listingId, published }: { listingId: string; published: boolean }) {
  const pool = useQuery({
    queryKey: ["oa-pool", listingId],
    queryFn: () => unwrap(api.GET("/v1/assessment/listings/{listing_id}/pool", { params: { path: { listing_id: listingId } } })),
    // Writing starts a moment after publishing and takes a minute or two: look again until it settles.
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === "generating" || status === "waiting_budget" || (published && status === "none") ? 5000 : false;
    },
  });
  const p = pool.data;
  const cfg = (p?.config ?? {}) as { question_count?: number; mcq_share?: number; time_limit_minutes?: number };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="flex flex-col gap-4">
        {pool.isPending ? <Skeleton className="h-40" /> : null}
        {pool.error ? <Note tone="danger" title={errorMessage(pool.error)} /> : null}
        {p?.status === "none" ? (
          <Note tone="info" title="Questions are written when you publish">
            Hirevine writes a pool of questions from the job description and the resume criteria, checks every answer key,
            and gives each candidate a different draw from it.
          </Note>
        ) : null}
        {p?.status === "generating" ? <Note tone="ai" title="Writing the questions">This takes a minute or two and updates by itself.</Note> : null}
        {p?.status === "waiting_budget" ? (
          <Note tone="warning" title="Waiting for tomorrow's AI budget">
            Today's AI budget is used up. The questions are written after midnight IST; invited candidates can start then.
          </Note>
        ) : null}
        {p?.status === "failed" ? (
          <Note tone="warning" title="Not enough good questions">
            Too few generated questions passed the answer-key checks. Invited candidates go to you as Couldn't score: score them
            by hand, or change the assessment's settings and publish again.
          </Note>
        ) : null}
        {p?.status === "ready" ? (
          <>
            <div className="flex flex-col gap-1">
              <h3 className="flex items-center gap-2 font-heading text-base font-semibold">
                <ListChecks className="size-4" aria-hidden /> {p.questions.length} questions in the pool
                <Badge variant="violet">
                  <Sparkles aria-hidden /> AI written
                </Badge>
              </h3>
              <p className="text-sm text-muted-foreground">
                {p.mcq_count} multiple choice and {p.open_count} open, for version {p.pipeline_version}. Each candidate gets{" "}
                {cfg.question_count ?? "?"} of them in {cfg.time_limit_minutes ?? "?"} minutes.
                {p.dropped ? ` ${p.dropped} more were written and dropped by the checks.` : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                {ATTEMPTS.filter(([k]) => p.attempts?.[k])
                  .map(([k, words]) => `${p.attempts?.[k]} ${words}`)
                  .join(" · ") || "No candidates invited yet."}
              </p>
            </div>
            <ol className="flex flex-col gap-2" aria-label="Question pool">
              {p.questions.map((q, i) => (
                <Question key={q.id} q={q} n={i + 1} />
              ))}
            </ol>
          </>
        ) : null}
      </div>
    </div>
  );
}
