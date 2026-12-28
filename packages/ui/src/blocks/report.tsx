import type { ReactNode } from "react";

import { FunnelChart, type Bin, type DayCount, type FunnelStep, ScoreHistogram, VolumeChart } from "@hirevine/ui/blocks/analytics";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { fullDate } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";

// A saved report as one page: figures, charts and tables in reading order, the same on screen and on paper. Every kind
// of report has this shape, so a new kind needs nothing here.

export type ReportUnit = "text" | "listing" | "date" | "count" | "percent" | "hours" | "days" | "minutes" | "score";
export type ReportCell = string | number | null;

export interface ReportFigure {
  key: string;
  label: string;
  value: number | null;
  unit: ReportUnit;
  /** The same figure for the period before, where comparing is fair. */
  previous: number | null;
  hint: string | null;
}

export interface ReportTable {
  key: string;
  title: string;
  description: string;
  columns: { key: string; label: string; unit: ReportUnit }[];
  rows: ReportCell[][];
}

export interface ReportContent {
  figures: ReportFigure[];
  funnel: FunnelStep[];
  applications_per_day: DayCount[];
  scores: { label: string; scored: number; median: number | null; histogram: Bin[] }[];
  tables: ReportTable[];
  notes: string[];
}

const number = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
const amount = (n: number, unit: string) => `${number(n)} ${unit}${n === 1 ? "" : "s"}`;

/** A value as people read it: "88%", "4.5 hours", "2.5 days", "13 Jan 2026". */
export function reportValue(value: ReportCell, unit: ReportUnit): string {
  if (value === null) return "–";
  if (typeof value === "string") return unit === "date" ? fullDate(`${value}T12:00:00+05:30`) : value;
  if (unit === "percent") return `${Math.round(value * 100)}%`;
  // Kept to a tenth of an hour, so anything shorter than that has no exact figure.
  if (unit === "hours" && value < 0.1) return "Under 6 min";
  if (unit === "hours" && value < 1) return `${Math.round(value * 60)} min`;
  if (unit === "hours") return value >= 48 ? amount(Math.round(value / 2.4) / 10, "day") : amount(value, "hour");
  if (unit === "days") return amount(value, "day");
  if (unit === "minutes") return `${number(value)} min`;
  return number(value);
}

function change({ value, previous, unit }: ReportFigure): string | null {
  if (previous === null || value === null) return null;
  if (value === previous) return "No change from previous period";
  return `${reportValue(previous, unit)} in the previous period`;
}

function Figures({ figures }: { figures: ReportFigure[] }) {
  return (
    <dl className={cn("grid grid-cols-2 overflow-hidden panel print:border print:bg-transparent print:shadow-none", figures.length === 4 ? "lg:grid-cols-4 print:grid-cols-4" : "lg:grid-cols-3 print:grid-cols-3")}>
      {figures.map((f) => {
        const lines = [f.hint, change(f)].filter(Boolean);
        return (
          <div key={f.key} className="-mt-px -ml-px flex break-inside-avoid flex-col gap-1 border-t border-l p-4 sm:p-5">
            <dt className="text-sm text-muted-foreground">{f.label}</dt>
            <dd className="font-heading text-2xl font-semibold tabular-nums">{reportValue(f.value, f.unit)}</dd>
            {lines.map((l) => (
              <dd key={l} className="text-sm text-muted-foreground">{l}</dd>
            ))}
          </div>
        );
      })}
    </dl>
  );
}

function Section({ title, description, children, keep, raised }: { title: string; description?: string; children: ReactNode; keep?: boolean; raised?: boolean }) {
  return (
    <section className={cn("flex flex-col gap-4", keep && "break-inside-avoid", raised && "panel p-4 sm:p-5 print:bg-transparent print:p-0 print:shadow-none")}>
      <div className="break-inside-avoid break-after-avoid">
        <h2 className="type-section">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** The body of a report. `titles` names the listings, by ID. */
export function ReportBody({ content, titles }: { content: ReportContent; titles: Record<string, string> }) {
  const { figures, funnel, applications_per_day: days, scores, tables, notes } = content;
  return (
    <div className="flex flex-col gap-10">
      <Figures figures={figures} />
      {days.some((d) => d.count) ? (
        <Section title="Applications" description="Applications received per day (IST)." keep raised>
          <VolumeChart days={days} />
        </Section>
      ) : null}
      {funnel.length ? (
        <Section title="Funnel" description="Progress of candidates who applied in this period." keep raised>
          <FunnelChart steps={funnel} />
        </Section>
      ) : null}
      {scores.length ? (
        <Section title="Score distribution" description="Number of candidates in each 10-point band." raised>
          <div className="grid gap-8 lg:grid-cols-2 print:grid-cols-2">
            {scores.map((s) => (
              <div key={s.label} className="flex min-w-0 break-inside-avoid flex-col gap-2">
                <h3 className="text-sm font-medium">{s.label}</h3>
                <ScoreHistogram bins={s.histogram} label={`${s.label} score`} />
              </div>
            ))}
          </div>
        </Section>
      ) : null}
      {tables.map((t) => (
        <Section key={t.key} title={t.title} description={t.description}>
          {t.rows.length ? (
            <Table className="print:text-xs">
              <TableHeader>
                <TableRow>
                  {t.columns.map((c) => (
                    <TableHead key={c.key} className={cn("h-auto py-2 align-bottom whitespace-normal", TEXT.has(c.unit) ? "min-w-32" : "min-w-24 text-right print:min-w-0")}>
                      {c.label}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.rows.map((row, i) => (
                  <TableRow key={i} className="break-inside-avoid">
                    {t.columns.map((c, j) => {
                      const value = row[j] ?? null;
                      return (
                        <TableCell key={c.key} className={cn(TEXT.has(c.unit) ? "whitespace-normal" : "text-right tabular-nums print:whitespace-normal", j === 0 && "font-medium")}>
                          {c.unit === "listing" ? (titles[String(value)] ?? "Listing") : reportValue(value, c.unit)}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">No data for this period.</p>
          )}
        </Section>
      ))}
      <Section title="Methodology" keep>
        <ul className="flex max-w-prose list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

const TEXT = new Set<ReportUnit>(["text", "listing", "date"]);
