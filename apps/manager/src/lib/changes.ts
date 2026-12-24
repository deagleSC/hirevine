import type { ChangeGroup, ChangeLine } from "@hirevine/ui/blocks/chat";

import { NODE_LABELS, type Definition, type NodeType } from "./pipeline";

/** One entry of a proposal's diff, as the pipeline library writes it: `online_assessment.time_limit_minutes`,
 *  or `resume_analysis.criteria[c2].weight` for an item of a list. */
export type DiffEntry = { path: string; kind: "added" | "removed" | "changed" | "moved"; node: string; before?: unknown; after?: unknown };

const FIELDS: Record<string, string> = {
  threshold: "Threshold",
  weight: "Weight",
  auto_advance: "Auto-advance",
  brief: "Brief",
  deadline_days: "Deadline",
  effort_hours: "Expected effort",
  submission_types: "Hand in as",
  question_count: "Questions",
  mcq_share: "Multiple choice",
  time_limit_minutes: "Time limit",
  difficulty: "Difficulty",
  window_days: "Time to start",
  duration_minutes: "Length",
  focus_areas: "Focus areas",
  context: "Note to the interviewer",
  must_have: "Must-have",
  name: "Name",
  description: "Description",
};

const UNITS: Record<string, string> = {
  time_limit_minutes: " min", duration_minutes: " min", deadline_days: " days", effort_hours: " hours", window_days: " days", mcq_share: "%",
};

type Item = { id?: string; name?: string };

function show(field: string, v: unknown, item: boolean): string {
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" && x ? ((x as Item).name ?? "") : String(x))).join(", ") || "none";
  if (v === null || v === undefined || v === "") return "none";
  // A stage's weight is its share of the final score; a criterion's is 1 to 5.
  if (field === "weight" && !item) return `${String(v)}%`;
  const text = String(v);
  return text.length > 140 ? `${text.slice(0, 139)}…` : `${text}${UNITS[field] ?? ""}`;
}

const label = (type: string) => NODE_LABELS[type as NodeType] ?? type;

/** The name of a criterion or rubric item in the pipeline the change was made against. */
function itemName(def: Definition | undefined, node: string, id: string): string {
  const n = def?.nodes.find((x) => x.type === node) as { criteria?: Item[]; rubric?: Item[] } | undefined;
  return [...(n?.criteria ?? []), ...(n?.rubric ?? [])].find((i) => i.id === id)?.name ?? "An item";
}

function lines(d: DiffEntry, def: Definition | undefined): ChangeLine[] {
  if (d.kind === "moved") {
    const order = (v: unknown) => (v as string[]).map(label).join(", ");
    return [{ label: "Order", before: order(d.before), after: order(d.after) }];
  }
  if (d.path === d.node) return [{ label: d.kind === "removed" ? "Taken out of the pipeline" : "Added to the pipeline with the usual settings" }];
  const [, list, id, leaf] = /\.(\w+)\[([^\]]+)\](?:\.(\w+))?$/.exec(d.path) ?? [];
  if (list && id && !leaf) {
    const what = list === "criteria" ? "Criterion" : "Rubric";
    const item = (d.after ?? d.before) as Item & { must_have?: boolean };
    const name = `${item.name ?? "An item"}${item.must_have ? " (must-have)" : ""}`;
    return [{ label: what, ...(d.kind === "added" ? { after: name } : { before: name }) }];
  }
  if (id && leaf) {
    const field = (FIELDS[leaf] ?? leaf).toLowerCase();
    return [{ label: `${itemName(def, d.node, id)}: ${field}`, before: show(leaf, d.before, true), after: show(leaf, d.after, true) }];
  }
  const field = d.path.split(".").at(-1)!;
  const name = FIELDS[field] ?? field.replace(/_/g, " ");
  if (Array.isArray(d.before) && Array.isArray(d.after) && d.after.every((x) => typeof x === "string")) {
    // Only what's new and what goes: the rest of the list doesn't change.
    const before = d.before as string[];
    const after = d.after as string[];
    const gone = before.filter((x) => !after.includes(x));
    const added = after.filter((x) => !before.includes(x));
    if (gone.length || added.length) {
      return [{ label: name, before: gone.length ? gone.join(", ") : undefined, after: added.length ? added.join(", ") : undefined }];
    }
  }
  return [{ label: name, before: show(field, d.before, false), after: show(field, d.after, false) }];
}

/** A proposal's diff as the chat shows it: one group per stage, in the order the diff has them. */
export function changeGroups(diff: DiffEntry[], def?: Definition): ChangeGroup[] {
  const groups = new Map<string, ChangeGroup>();
  for (const d of diff) {
    const group = groups.get(d.node) ?? { id: d.node, label: label(d.node), lines: [] };
    group.lines.push(...lines(d, def));
    groups.set(d.node, group);
  }
  return [...groups.values()];
}
