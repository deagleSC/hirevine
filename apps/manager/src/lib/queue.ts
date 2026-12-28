import type { Schemas } from "@hirevine/api-client";
import type { StageType } from "@hirevine/ui/blocks/stage-badge";

import { decidable } from "./decisions";

export type Row = Schemas["BoardRow"];
/** Someone to decide on: a row of the table, of the review queue, or a candidate's own page. */
export type Person = Omit<Schemas["QueueRow"], "current"> & { current: Schemas["QueueStage"] | null };

export const STAGE_ORDER: StageType[] = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "outcome"];

/** Whether this person waits on the manager. Once the listing closes nobody does: the board is read-only. */
export const waiting = (row: Row, closed: boolean) => !closed && decidable(row).stop;

const stage = (p: Person) => (p.current ? STAGE_ORDER.indexOf(p.current.node_type) : -1);

/** Furthest stage first, because that candidate has given the most; then the highest score at that stage. The review
 *  queue and the table arrive in this order; this is for people picked by hand. */
export const byStanding = (a: Person, b: Person) => stage(b) - stage(a) || (b.current?.score ?? -1) - (a.current?.score ?? -1);

export const SORTS = {
  waiting: "Awaiting your decision first",
  resume: "Highest resume score",
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name, A to Z",
  notice: "Shortest notice period",
  ctc: "Lowest expected CTC",
} as const;
export type Sort = keyof typeof SORTS;

/** "waiting", a stage, or everyone. */
export type Filter = "all" | "waiting" | StageType;
