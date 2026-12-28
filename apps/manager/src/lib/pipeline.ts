import { Bot, ClipboardCheck, FileCode2, FileSearch, Trophy, type LucideIcon } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import type { PipelineStage } from "@hirevine/ui/blocks/pipeline-canvas";

export type Listing = Schemas["Listing"];
export type Definition = Schemas["PipelineDefinition"];
export type PipelineNode = Definition["nodes"][number];
export type NodeType = PipelineNode["type"];
export type ResumeNode = Schemas["ResumeAnalysisNode"];
export type TakeHomeNode = Schemas["TakeHomeNode"];
export type AssessmentNode = Schemas["OnlineAssessmentNode"];
export type InterviewNode = Schemas["AiInterviewNode"];

export const NODE_LABELS: Record<NodeType, string> = {
  resume_analysis: "Resume analysis",
  take_home: "Take-home assignment",
  online_assessment: "Online assessment",
  ai_interview: "AI interview",
  outcome: "Outcome",
};

const ICONS: Record<NodeType, LucideIcon> = {
  resume_analysis: FileSearch,
  take_home: FileCode2,
  online_assessment: ClipboardCheck,
  ai_interview: Bot,
  outcome: Trophy,
};

const DESCRIPTIONS: Record<NodeType, string> = {
  resume_analysis: "Scores each resume against your criteria.",
  take_home: "A short assignment submitted as a repository or document.",
  online_assessment: "A timed test of multiple-choice and short questions.",
  ai_interview: "An interview with Hirevine's AI interviewer, by voice.",
  outcome: "Combines the stage scores and ranks candidates for you to release.",
};

/** Middle stages a manager can add, in their default order. */
export const MIDDLE_TYPES = ["take_home", "online_assessment", "ai_interview"] as const;

function scored(n: { threshold: number; weight: number; auto_advance: boolean }): string[] {
  return [`Threshold ${n.threshold}`, `Weight ${n.weight}%`, n.auto_advance ? "Auto-advance" : "Manual review"];
}

export function nodeDetails(node: PipelineNode): string[] {
  switch (node.type) {
    case "resume_analysis":
      return [
        `${node.criteria.length} criteria`,
        `${node.criteria.filter((c) => c.must_have).length} must-have`,
        ...scored(node),
      ];
    case "take_home":
      return [`${node.deadline_days} days`, ...(node.effort_hours ? [`about ${node.effort_hours} h of work`] : []), `${node.rubric.length} rubric items`, ...scored(node)];
    case "online_assessment":
      return [`${node.question_count} questions`, `${node.time_limit_minutes} min`, node.difficulty, ...scored(node)];
    case "ai_interview":
      return [`${node.duration_minutes} min`, `${node.focus_areas.length} focus areas`, ...scored(node)];
    case "outcome":
      return ["Ranked shortlist", "Released by your team"];
  }
}

export function toStages(def: Definition, changed: Set<NodeType> = new Set()): PipelineStage[] {
  return def.nodes.map((n) => ({
    id: n.type,
    title: NODE_LABELS[n.type],
    description: DESCRIPTIONS[n.type],
    details: nodeDetails(n),
    icon: ICONS[n.type],
    changed: changed.has(n.type),
  }));
}

/** Stage types a proposal's diff touches, for the canvas's "Changed" badges. */
export function changedTypes(diff: { node?: unknown }[] | undefined): Set<NodeType> {
  const out = new Set<NodeType>();
  for (const d of diff ?? []) if (typeof d.node === "string") out.add(d.node as NodeType);
  return out;
}

export function defaultNode(type: (typeof MIDDLE_TYPES)[number]): PipelineNode {
  switch (type) {
    case "take_home":
      return {
        type, brief: "Build a small feature that reflects the day-to-day work of this role.", rubric: [],
        deadline_days: 5, submission_types: ["github", "document"], threshold: 60, weight: 25, auto_advance: false,
      };
    case "online_assessment":
      return {
        type, question_count: 20, mcq_share: 70, time_limit_minutes: 30, difficulty: "mixed", window_days: 3,
        threshold: 60, weight: 20, auto_advance: false,
      };
    case "ai_interview":
      return { type, duration_minutes: 20, focus_areas: [], context: "", threshold: 60, weight: 30, auto_advance: false };
  }
}

/** Adds a middle stage in its default position (before the outcome and after any earlier middle stage). */
export function addStage(def: Definition, type: (typeof MIDDLE_TYPES)[number]): Definition {
  const order: NodeType[] = ["resume_analysis", ...MIDDLE_TYPES, "outcome"];
  const nodes = [...def.nodes, defaultNode(type)].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return { ...def, nodes };
}

export function replaceNode(def: Definition, node: PipelineNode): Definition {
  return { ...def, nodes: def.nodes.map((n) => (n.type === node.type ? node : n)) };
}

export function removeNode(def: Definition, type: NodeType): Definition {
  return { ...def, nodes: def.nodes.filter((n) => n.type !== type) };
}

export const SENIORITY = ["intern", "junior", "mid", "senior", "lead", "principal"] as const;
