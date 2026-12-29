import type { Schemas } from "@hirevine/api-client";

type Row = Schemas["AdminUsageRow"];

/** What people know the AI's work as, in the order the charts keep. */
export const FEATURES = ["AI interview", "Resume scoring", "Online assessment", "Take-home review", "Listing assistant", "Other"] as const;
export type Feature = (typeof FEATURES)[number];

/** The feature a service's AI work belongs to. The assessment service does two. */
export function featureOf({ service, task }: Pick<Row, "service" | "task">): Feature {
  if (service === "interview") return "AI interview";
  if (service === "screening") return "Resume scoring";
  if (service === "assessment") return task.startsWith("takehome") ? "Take-home review" : "Online assessment";
  if (service === "builder") return "Listing assistant";
  return "Other";
}

const back = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** The last `days` days up to `today`, oldest first. */
export const lastDays = (today: string, days: number) => Array.from({ length: days }, (_, i) => back(today, days - 1 - i));

/** Each feature's cost in the period and in the one before it. */
export function costByFeature(rows: Row[], today: string, days: number) {
  const from = back(today, days - 1);
  const before = back(today, 2 * days - 1);
  const sum = (label: Feature, a: string, b: string) =>
    rows.reduce((n, r) => (featureOf(r) === label && r.day >= a && r.day <= b ? n + r.cost_inr : n), 0);
  return FEATURES.map((label) => ({ label, value: sum(label, from, today), previous: sum(label, before, back(from, 1)) }));
}

/** Each day's cost, with the features that made it up, most expensive first. */
export function costByDay(rows: Row[], today: string, days: number) {
  return lastDays(today, days).map((day) => {
    const parts = FEATURES.map((label) => ({ label, value: rows.reduce((n, r) => (r.day === day && featureOf(r) === label ? n + r.cost_inr : n), 0) }))
      .filter((p) => p.value > 0)
      .sort((a, b) => b.value - a.value);
    return { day, value: parts.reduce((n, p) => n + p.value, 0), parts };
  });
}

/** "Up 37%", "Down 6%", or "New" when there was nothing before. */
export function change(now: number, before: number): string {
  if (!before) return now ? "New" : "–";
  const by = Math.round(((now - before) / before) * 100);
  return by === 0 ? "Same" : `${by > 0 ? "Up" : "Down"} ${Math.abs(by)}%`;
}
