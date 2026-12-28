import type { Schemas } from "@hirevine/api-client";
import { fullDate } from "@hirevine/ui/lib/format";
import type { CsvCell } from "@hirevine/web-core";

export type SavedReport = Schemas["SavedReport"];
export type Kind = SavedReport["kind"];
export type Period = { start: string; end: string };

export const KINDS: Record<Kind, { title: string; about: string }> = {
  hiring_summary: { title: "Hiring summary", about: "Applications, decisions, shortlists and time to decision, compared with the previous period." },
  pipeline: { title: "Pipeline and speed", about: "Stage conversion, time in stage and candidates awaiting a team decision." },
  assessment_quality: { title: "Assessment quality", about: "Score distribution by stage and agreement between AI recommendations and team decisions." },
  ai_decisions: { title: "AI decision record", about: "Human and automated decisions, overruled AI recommendations and an exportable audit log." },
  usage: { title: "Usage", about: "Listings, applicants and AI screening volume, measured against plan limits." },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];

const DAY = 86_400_000;
/** Today in India as YYYY-MM-DD, the way the service counts days. */
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now());
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysBefore = (day: string, n: number) => iso(new Date(Date.parse(day) - n * DAY));

export const PRESETS = {
  last_30: "Last 30 days",
  last_90: "Last 90 days",
  this_month: "This month",
  last_month: "Last month",
  last_quarter: "Last quarter",
  custom: "Custom range",
} as const;
export type Preset = keyof typeof PRESETS;

/** The first and last day of a preset. Months and quarters are the calendar's. */
export function periodOf(preset: Exclude<Preset, "custom">, now = today()): Period {
  const [year, month] = [Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1];
  const months = (from: number, to: number) => ({ start: iso(new Date(Date.UTC(year, from, 1))), end: iso(new Date(Date.UTC(year, to, 0))) });
  switch (preset) {
    case "last_30":
      return { start: daysBefore(now, 29), end: now };
    case "last_90":
      return { start: daysBefore(now, 89), end: now };
    case "this_month":
      return { start: `${now.slice(0, 7)}-01`, end: now };
    case "last_month":
      return months(month - 1, month);
    case "last_quarter": {
      const first = month - (month % 3);
      return months(first - 3, first);
    }
  }
}

/** Why a period can't be reported on, or null when it can. */
export function periodProblem({ start, end }: Period): string | null {
  if (!start || !end) return "Enter a start date and an end date.";
  if (end < start) return "The end date must be on or after the start date.";
  if (end > today()) return "The end date can't be in the future.";
  if ((Date.parse(end) - Date.parse(start)) / DAY >= 366) return "Reports can cover up to one year.";
  return null;
}

const named = (day: string) => fullDate(`${day}T12:00:00+05:30`);
export const periodLabel = (r: { start_day: string; end_day: string }) =>
  r.start_day === r.end_day ? named(r.start_day) : `${named(r.start_day)} to ${named(r.end_day)}`;

export const fileName = (r: SavedReport, what = "") => `hirevine-${r.kind.replaceAll("_", "-")}${what}-${r.start_day}-to-${r.end_day}.csv`;

/** The whole report as a spreadsheet: raw numbers with their unit in the heading, so they can be added up. */
export function reportRows(r: SavedReport, titles: Record<string, string>, organisation: string): CsvCell[][] {
  const head = (label: string, unit: string) => (["percent", "hours", "days", "minutes"].includes(unit) ? `${label} (${unit})` : label);
  const value = (v: string | number | null, unit: string): CsvCell => {
    if (unit === "listing") return titles[String(v)] ?? String(v);
    return unit === "percent" && typeof v === "number" ? Math.round(v * 1000) / 10 : v;
  };
  const c = r.content;
  const rows: CsvCell[][] = [
    [KINDS[r.kind].title],
    ["Organisation", organisation],
    ["Period", r.start_day, r.end_day],
    ["Generated", r.created_at],
    [],
    ["Figure", "Value", "Previous period"],
    ...c.figures.map((f) => [head(f.label, f.unit), value(f.value, f.unit), value(f.previous, f.unit)]),
  ];
  if (c.funnel.length) rows.push([], ["Funnel", "Candidates"], ...c.funnel.map((s) => [s.label, s.count]));
  for (const t of c.tables) rows.push([], [t.title], t.columns.map((x) => head(x.label, x.unit)), ...t.rows.map((row) => t.columns.map((x, i) => value(row[i] ?? null, x.unit))));
  if (c.applications_per_day.length) rows.push([], ["Day", "Applications"], ...c.applications_per_day.map((d) => [d.day, d.count]));
  rows.push([], ["Methodology"], ...c.notes.map((n) => [n]));
  return rows;
}

const STAGE: Record<string, string> = { resume_analysis: "Resume analysis", take_home: "Take-home", online_assessment: "Online assessment", ai_interview: "AI interview" };

export function decisionRows(log: Schemas["LoggedDecision"][], titles: Record<string, string>): CsvCell[][] {
  return [
    ["Decided at (UTC)", "Listing", "Application ID", "Stage", "Score", "Scoring", "AI recommendation", "Decision", "Decided by", "Against the AI"],
    ...log.map((d) => [
      d.decided_at,
      titles[d.listing_id] ?? d.listing_id,
      d.application_id,
      STAGE[d.node_type] ?? d.node_type,
      d.score,
      d.score_status === "scored" ? "Scored by AI" : d.score_status === "needs_review" ? "Manual review" : "Not scored",
      d.recommendation === "advance" ? "Advance" : d.recommendation === "stop" ? "Stop" : "None",
      d.decision === "advanced" ? "Advanced" : "Stopped",
      d.decided_by === "manager" ? "Hiring team" : "Automatic rule",
      d.decided_by === "manager" && d.recommendation ? ((d.decision === "advanced") === (d.recommendation === "advance") ? "No" : "Yes") : "",
    ]),
  ];
}
