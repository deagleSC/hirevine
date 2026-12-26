import { useQuery } from "@tanstack/react-query";

import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import type { Row } from "./queue";

export type ReasonStep = "ai_interview" | "take_home" | "resume_analysis";
export type Reason = { id: string; name: string; score: number; max: number; quote: string; where?: string; why: string };

/** The step whose score a person can be asked about, and where its reasons are. */
export function scoredStep(row: Row): ReasonStep | null {
  const at = row.current;
  if (at?.score != null && (at.node_type === "take_home" || at.node_type === "ai_interview")) return at.node_type;
  return row.resume_score != null ? "resume_analysis" : null;
}

/** What a step's score was made of: each criterion with its level and its evidence. */
export function useReasons(applicationId: string, step: ReasonStep | null) {
  const params = { path: { application_id: applicationId } };
  const resume = useQuery({
    queryKey: ["report", applicationId],
    enabled: step === "resume_analysis",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/screening/reports/{application_id}", { params })),
  });
  const takeHome = useQuery({
    queryKey: ["takehome-report", applicationId],
    enabled: step === "take_home",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/assessment/takehomes/reports/{application_id}", { params })),
  });
  const interview = useQuery({
    queryKey: ["interview-report", applicationId],
    enabled: step === "ai_interview",
    retry: false,
    queryFn: () => unwrap(api.GET("/v1/interview/reports/{application_id}", { params })),
  });
  const reasons: Reason[] | undefined =
    step === "resume_analysis"
      ? resume.data?.criteria.map((c) => ({
          id: c.criterion_id, name: c.name, score: c.score, max: 4, quote: c.verified ? c.quote : "",
          where: c.line_no ? `Resume, line ${c.line_no}` : undefined, why: c.rationale,
        }))
      : step === "ai_interview"
        ? interview.data?.themes.map((t) => ({
            id: t.id, name: t.name, score: t.level, max: Math.max(...t.levels, 1), quote: t.evidence[0]?.quote ?? "",
            where: t.evidence[0] ? `Interview, answer ${t.evidence[0].answer}` : undefined, why: t.rationale,
          }))
        : takeHome.data?.items.map((i) => ({
            id: i.id, name: i.name, score: i.level, max: Math.max(...i.levels, 1), quote: i.evidence[0]?.quote ?? "",
            where: i.evidence[0] ? `${i.evidence[0].file}, line ${i.evidence[0].line}` : undefined, why: i.feedback,
          }));
  return { reasons, error: resume.error || takeHome.error || interview.error };
}

/** The strongest reason and the two weakest: what lifted the score and what held it back. */
export function telling(reasons: Reason[]): Reason[] {
  const ranked = [...reasons].sort((a, b) => b.score / b.max - a.score / a.max);
  return ranked.length <= 3 ? ranked : [ranked[0]!, ...ranked.slice(-2)];
}

const STRONG = 0.75;
const WEAK = 0.5;

/** Reasons to tap when deciding, each one true of everybody it would be written against. Criteria are only named
 *  for one person, and only from the step being decided. */
export function suggestReasons(people: Row[], action: "advance" | "stop", evidence: Reason[] | undefined): string[] {
  const runs = people.map((p) => p.current).filter((r) => r != null);
  if (!runs.length || runs.length !== people.length) return [];
  const one = runs.length === 1 ? runs[0]! : null;
  const out: string[] = [];
  const over = (r: (typeof runs)[number]) => r.score != null && r.threshold != null && r.score >= r.threshold;
  const under = (r: (typeof runs)[number]) => r.score != null && r.threshold != null && r.score < r.threshold;

  if (one && one.score != null && one.threshold != null) {
    // Said either way: it is a fact about the score, whichever way the decision goes.
    out.push(`Scored ${Number(one.score.toFixed(1))}, ${over(one) ? "at or above" : "below"} the threshold of ${one.threshold}`);
  } else if (action === "advance" && runs.every(over)) out.push("Each scored at or above the threshold");
  else if (action === "stop" && runs.every(under)) out.push("Each scored below the threshold");

  if (action === "stop" && runs.every((r) => r.status === "missed")) out.push(one ? "Missed the deadline" : "Each missed the deadline");
  if (action === "stop" && one?.status === "failed") out.push("Their work couldn't be scored");

  if (one?.status === "scored" && evidence) {
    const ranked = [...evidence].sort((a, b) => b.score / b.max - a.score / a.max);
    const named = action === "advance"
      ? ranked.filter((r) => r.score / r.max >= STRONG).slice(0, 2)
      : ranked.filter((r) => r.score / r.max <= WEAK).slice(-2).reverse();
    for (const r of named) out.push(`${action === "advance" ? "Strong on" : "Little evidence for"} ${r.name.replace(/\.$/, "")}`);
  }
  if (runs.every((r) => r.status === "scored" && r.recommendation === action)) out.push("I agree with the AI's recommendation");
  return out;
}
