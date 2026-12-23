import type { Schemas } from "@hirevine/api-client";
import type { StageType } from "@hirevine/ui/blocks/stage-badge";

import { decidable } from "./decisions";

export type Row = Schemas["BoardRow"];
export type Board = Schemas["Board"];

export const STAGE_ORDER: StageType[] = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"];

/** Whether this person waits on the manager. Once the listing closes nobody does: the board is read-only. */
export const waiting = (row: Row, closed: boolean) => !closed && decidable(row).stop;

const stage = (r: Row) => (r.current ? STAGE_ORDER.indexOf(r.current.node_type) : -1);
const high = (a: number | null | undefined, b: number | null | undefined) => (b ?? -1) - (a ?? -1);
const low = (a: number | string | null | undefined, b: number | string | null | undefined) =>
  (a == null || a === "" ? Infinity : Number(a)) - (b == null || b === "" ? Infinity : Number(b)) || 0;
const applied = (a: Row, b: Row) => a.applied_at.localeCompare(b.applied_at);

/** Furthest stage first, because that candidate has given the most; then the highest score at that stage. */
const byStanding = (a: Row, b: Row) => stage(b) - stage(a) || high(a.current?.score, b.current?.score) || applied(a, b);

/** Everyone waiting on the manager, in the order to review them. The candidates table opens in the same order. */
export const reviewQueue = (board: Board | undefined) =>
  (board?.rows ?? []).filter((r) => waiting(r, !!board?.closure)).sort(byStanding);

export const SORTS = {
  waiting: "Waiting on you first",
  resume: "Highest resume score",
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name, A to Z",
  notice: "Shortest notice",
  ctc: "Lowest expected CTC",
} as const;
export type Sort = keyof typeof SORTS;

export function sortRows(rows: Row[], sort: Sort, closed: boolean): Row[] {
  const by: Record<Sort, (a: Row, b: Row) => number> = {
    waiting: (a, b) =>
      Number(waiting(b, closed)) - Number(waiting(a, closed)) ||
      Number(b.status === "active") - Number(a.status === "active") ||
      byStanding(a, b),
    resume: (a, b) => high(a.resume_score, b.resume_score),
    newest: (a, b) => applied(b, a),
    oldest: applied,
    name: (a, b) => a.candidate_name.localeCompare(b.candidate_name),
    notice: (a, b) => low(a.fields.notice_period_days, b.fields.notice_period_days),
    ctc: (a, b) => low(a.fields.expected_ctc_lpa, b.fields.expected_ctc_lpa),
  };
  return [...rows].sort((a, b) => by[sort](a, b) || applied(a, b));
}

/** "waiting", a stage, or everyone. */
export type Filter = "all" | "waiting" | StageType;

export const inFilter = (row: Row, filter: Filter, closed: boolean) =>
  filter === "all" ||
  (filter === "waiting" ? waiting(row, closed) : row.status === "active" && row.current?.node_type === filter);

/** Every word typed has to be in the name, the email or the city. */
export function matches(row: Row, search: string) {
  const text = `${row.candidate_name} ${row.candidate_email} ${row.fields.current_city}`.toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
