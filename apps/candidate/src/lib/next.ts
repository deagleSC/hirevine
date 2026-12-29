// What a candidate does next, and by when, from the state of their application.
import type { components } from "@hirevine/api-client";
import { duration, shortDate } from "@hirevine/ui/lib/format";

export type Application = components["schemas"]["CandidateApplication"];
export type Stage = components["schemas"]["CandidateStage"];

export type TaskPath = "/applications/$applicationId/assessment" | "/applications/$applicationId/take-home" | "/applications/$applicationId/interview";
export interface Task {
  /** The task in a list: "Take-home assignment". */
  title: string;
  open: string;
  resume: string;
  to: TaskPath;
  verb: "Due" | "Start by";
  work: "about" | "timed";
}

export const TASKS: Partial<Record<Stage["node_type"], Task>> = {
  take_home: { title: "Take-home assignment", open: "Open assignment", resume: "Open assignment", to: "/applications/$applicationId/take-home", verb: "Due", work: "about" },
  online_assessment: { title: "Online assessment", open: "Open assessment", resume: "Resume assessment", to: "/applications/$applicationId/assessment", verb: "Start by", work: "timed" },
  ai_interview: { title: "AI interview", open: "Open interview", resume: "Rejoin interview", to: "/applications/$applicationId/interview", verb: "Start by", work: "timed" },
};

export const running = (s: Stage) => s.status_text === "In progress";

/** Finished for the candidate: the decision is out, or the application is closed. */
export const finished = (a: Application) => a.status === "withdrawn" || a.outcome_released;

/** Applications waiting on the candidate: running tasks first, then the nearest deadline. */
export function yourTurn(apps: Application[]) {
  const at = (a: Application) => (running(a.current_stage!) ? 0 : a.current_stage!.deadline ? new Date(a.current_stage!.deadline).getTime() : Infinity);
  return apps.filter((a) => !finished(a) && a.current_stage?.state === "action" && TASKS[a.current_stage.node_type]).sort((x, y) => at(x) - at(y));
}

/** Today in India, as the date the service compares with. */
const today = (now: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
/** A date-only value read as that day in India. */
const day = (d: string) => shortDate(`${d}T12:00:00+05:30`);

/** When to expect the decision, from the date the hiring team set. Says so when they set none, or are late. */
export function expect(a: Application, now = Date.now()) {
  const team = a.company || "The hiring team";
  if (!a.reply_by) return `${team} has not provided a decision date. You will be notified here of any update.`;
  if (a.reply_by < today(now)) return `${team} expected to decide by ${day(a.reply_by)} and is delayed. You will still receive a decision and be notified here.`;
  return `${team} expects to decide by ${day(a.reply_by)}. You will be notified here.`;
}

/** One line for a card in the list. */
export function shortExpect(a: Application, now = Date.now()) {
  if (!a.reply_by) return null;
  return a.reply_by < today(now) ? `Delayed: decision was expected by ${day(a.reply_by)}` : `Decision expected by ${day(a.reply_by)}`;
}

/** The stage after the current one, when there is one before the outcome. */
export function following(a: Application) {
  const i = a.stages.findIndex((s) => s.node_type === a.current_stage?.node_type);
  const next = i >= 0 ? a.stages[i + 1] : undefined;
  return next && next.node_type !== "outcome" ? next : undefined;
}

const HANDED_IN: Partial<Record<Stage["node_type"], string>> = {
  resume_analysis: "Your resume is under review",
  take_home: "Your take-home assignment is under review",
  online_assessment: "Your assessment is under review",
  ai_interview: "Your interview is under review",
};

/** The heading and the plain answer to "what now?" for the stage an application is at. */
export function whatNow(a: Application): { title: string; body: string[] } {
  const s = a.current_stage!;
  const next = following(a);
  if (s.state === "action") {
    if (s.node_type === "online_assessment")
      return running(s)
        ? { title: "Your assessment is in progress", body: ["Return before the time limit expires. Your answers have been saved."] }
        : { title: "Complete the online assessment", body: ["Review the instructions first. The timer starts only when you select Start."] };
    if (s.node_type === "ai_interview")
      return running(s)
        ? { title: "Your interview is in progress", body: ["Return before the time limit expires. The interview resumes where you left off."] }
        : { title: "Complete the AI interview", body: ["A voice call with an AI interviewer. You can test your microphone first, and the timer starts only when you select Start."] };
    if (s.node_type === "take_home")
      return { title: "Complete the take-home assignment", body: ["Review the brief, complete the work at your own pace, then submit a public GitHub repository or a document."] };
    return { title: "This step is pending", body: ["You will be notified here when it opens."] };
  }
  if (s.state === "missed")
    return {
      title: "The deadline has passed",
      body: [
        s.node_type === "take_home"
          ? "The hiring team can still extend the deadline. You will be notified here if they do."
          : "The hiring team can see that this step was not completed and will decide on next steps.",
        expect(a),
      ],
    };
  if (s.state === "waiting")
    return { title: "You have completed every step", body: ["The hiring team is reviewing all candidates. Every applicant receives a decision and individual feedback at the same time.", expect(a)] };
  return {
    title: HANDED_IN[s.node_type] ?? "Your application is under review",
    body: [
      next
        ? `The hiring team will review it and decide whether you proceed to the ${next.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}${next.minutes ? ` (about ${duration(next.minutes)})` : ""}. There is nothing for you to do.`
        : "The hiring team will review it and make the final decision. No action is required from you.",
      expect(a),
    ],
  };
}
