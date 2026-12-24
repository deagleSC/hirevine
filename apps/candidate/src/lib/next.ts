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
  take_home: { title: "Take-home assignment", open: "Open the take-home", resume: "Open the take-home", to: "/applications/$applicationId/take-home", verb: "Due", work: "about" },
  online_assessment: { title: "Online assessment", open: "Open the assessment", resume: "Resume the assessment", to: "/applications/$applicationId/assessment", verb: "Start by", work: "timed" },
  ai_interview: { title: "AI interview", open: "Open the interview", resume: "Rejoin the interview", to: "/applications/$applicationId/interview", verb: "Start by", work: "timed" },
};

export const running = (s: Stage) => s.status_text === "In progress";

/** Finished for the candidate: they withdrew, or the decision is out. */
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
  if (!a.reply_by) return `${team} hasn't given a date for its decision. You'll get a notification here as soon as anything changes.`;
  if (a.reply_by < today(now)) return `${team} aimed to decide by ${day(a.reply_by)} and is running late. You'll still get a decision, and a notification here.`;
  return `${team} expects to decide by ${day(a.reply_by)}. You'll get a notification here.`;
}

/** One line for a card in the list. */
export function shortExpect(a: Application, now = Date.now()) {
  if (!a.reply_by) return null;
  return a.reply_by < today(now) ? `Running late: decision was expected by ${day(a.reply_by)}` : `Decision expected by ${day(a.reply_by)}`;
}

/** The stage after the current one, when there is one before the outcome. */
export function following(a: Application) {
  const i = a.stages.findIndex((s) => s.node_type === a.current_stage?.node_type);
  const next = i >= 0 ? a.stages[i + 1] : undefined;
  return next && next.node_type !== "outcome" ? next : undefined;
}

const HANDED_IN: Partial<Record<Stage["node_type"], string>> = {
  resume_analysis: "Your resume is with the hiring team",
  take_home: "Your take-home is with the hiring team",
  online_assessment: "Your assessment is with the hiring team",
  ai_interview: "Your interview is with the hiring team",
};

/** The heading and the plain answer to "what now?" for the stage an application is at. */
export function whatNow(a: Application): { title: string; body: string[] } {
  const s = a.current_stage!;
  const next = following(a);
  if (s.state === "action") {
    if (s.node_type === "online_assessment")
      return running(s)
        ? { title: "Your assessment is running", body: ["Go back to it before the time is up. Your saved answers are waiting."] }
        : { title: "Take the online assessment", body: ["Read how it works first. The clock starts only when you press Start."] };
    if (s.node_type === "ai_interview")
      return running(s)
        ? { title: "Your interview is running", body: ["Go back to it before the time is up. It picks up where you left off."] }
        : { title: "Take the AI interview", body: ["A voice call with an AI interviewer. You check your microphone first, and the clock starts only when you press Start."] };
    if (s.node_type === "take_home")
      return { title: "Do the take-home", body: ["Read the brief, do the work in your own time, then hand in a public GitHub repository or a document."] };
    return { title: "This step is waiting for you", body: ["You'll get a notification here when it opens."] };
  }
  if (s.state === "missed")
    return {
      title: "The deadline passed",
      body: [
        s.node_type === "take_home"
          ? "The hiring team can still give you more time. You'll get a notification here if they do."
          : "The hiring team can see that this step wasn't taken, and decides what happens next.",
        expect(a),
      ],
    };
  if (s.state === "waiting")
    return { title: "You've finished every step", body: ["The hiring team compares everyone and decides. Everybody who applied hears back at the same time, with feedback on their own work.", expect(a)] };
  return {
    title: HANDED_IN[s.node_type] ?? "You're with the hiring team",
    body: [
      next
        ? `Someone there reads it and decides whether you go on to the ${next.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}${next.minutes ? ` (about ${duration(next.minutes)})` : ""}. There's nothing for you to do.`
        : "Someone there reads it and makes the final decision. There's nothing for you to do.",
      expect(a),
    ],
  };
}
