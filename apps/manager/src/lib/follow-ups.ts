import type { AssessmentNode, InterviewNode, Listing, ResumeNode } from "./pipeline";

const pick = (pool: (string | false | null | undefined)[], asked: string[]) => {
  const before = new Set(asked.map((a) => a.trim().toLowerCase()));
  return pool.filter((s): s is string => !!s && !before.has(s.toLowerCase())).slice(0, 3);
};

/** What a manager usually asks for next, from the pipeline as it is now. */
export function builderFollowUps(listing: Listing | undefined, asked: string[]): string[] {
  if (!listing) return [];
  const nodes = listing.pipeline.definition.nodes;
  const find = <T,>(type: string) => nodes.find((n) => n.type === type) as T | undefined;
  const assessment = find<AssessmentNode>("online_assessment");
  const interview = find<InterviewNode>("ai_interview");
  const resume = find<ResumeNode>("resume_analysis");
  return pick(
    [
      listing.can_publish && asked.length > 1 && "Publish listing",
      assessment && assessment.time_limit_minutes < 45 && "Set the online assessment to 45 minutes",
      find("take_home") ? "Remove the take-home assignment" : "Add a take-home assignment",
      interview && interview.duration_minutes < 30 && "Set the AI interview to 30 minutes",
      resume && resume.threshold < 70 && "Raise the resume threshold to 70",
      !assessment && "Add an online assessment",
      !interview && "Add an AI interview",
    ],
    asked,
  );
}

type Board = { waiting: number; withdrawn: number; total: number };

/** Questions the candidates' data can answer. `about` is the one person the last answer was about. */
export function candidateFollowUps(board: Board | undefined, asked: string[], about?: string): string[] {
  if (!board?.total) return [];
  return pick(
    [
      about && `Explain the score for ${about}`,
      board.waiting > 0 && "Which candidates are awaiting my decision?",
      "Which candidates have the highest resume scores?",
      "Summarise this listing",
      board.withdrawn > 0 && "Which candidates have withdrawn?",
    ],
    asked,
  );
}
