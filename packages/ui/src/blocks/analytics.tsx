import { useId, useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Label,
  Line,
  LineChart,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@hirevine/ui/components/badge";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@hirevine/ui/components/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { useMotion } from "@hirevine/ui/hooks/use-motion";
import { shortDate } from "@hirevine/ui/lib/format";
import { pct } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";

import { Toggle } from "./toggle";

// Analytics charts (Phase 8): shadcn charts with the chart-1 to chart-5 colours. One idea per chart, the series in
// focus in orange (chart-2), comparisons in slate blue (chart-1). Change over time and distributions are lines, a
// whole and its parts a donut, one profile against another a radar; there are no bar charts. Every chart carries a screen-reader table of the
// numbers it draws, so the picture is never the only way to read them, and the cartesian charts keep Recharts'
// keyboard layer (arrow keys move the tooltip).

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
}

export interface DayCount {
  day: string;
  count: number;
}

export interface Bin {
  start: number;
  end: number;
  count: number;
}

export interface NodeRate {
  node_type: string;
  label: string;
  reached: number;
  completed: number;
  completion_rate: number | null;
  advanced: number;
  stopped: number;
  pass_rate: number | null;
  median_hours_to_complete: number | null;
  median_hours_in_node: number | null;
  uneven: boolean;
}

export { pct };

/** Hours as the shortest readable duration: "45 min", "6 h", "2.5 days". */
export function duration(hours: number | null | undefined): string {
  if (hours == null) return "–";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

/** A card for one chart: a title, one line on what it shows, the chart, and an optional footer line. */
export function ChartCard({
  title,
  description,
  action,
  footer,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("gap-4", className)}>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
      {footer ? <CardFooter className="text-sm text-muted-foreground">{footer}</CardFooter> : null}
    </Card>
  );
}

/** The numbers behind a chart, for screen readers. */
function DataTable({ caption, head, rows }: { caption: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th key={h} scope="col">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j}>{c}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Charts draw themselves once, unless this person asked for less motion. */
function useDraw() {
  return { isAnimationActive: useMotion() === "full", animationDuration: 600 };
}

/** What each colour or line stands for, under a chart. */
function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-3 text-xs text-muted-foreground" aria-hidden>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} /> : <span className="size-2.5 rounded-xs" style={{ background: i.color }} />}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

const mix = (color: string, share: number) => `color-mix(in oklab, ${color} ${share}%, var(--card))`;

/** The funnel's colours run from grey through blue to orange, so further along is always warmer. */
function funnelColor(i: number, n: number) {
  if (i === 0) return mix("var(--foreground)", 25);
  if (i === n - 1) return "var(--chart-2)";
  const ramp = [mix("var(--chart-1)", 55), "var(--chart-1)", mix("var(--chart-2)", 40), mix("var(--chart-2)", 70)];
  return ramp[Math.floor(((i - 1) / Math.max(1, n - 2)) * ramp.length)] ?? ramp[3]!;
}

/** Where everyone who applied got to: a donut of the furthest step each reached, beside a table that also says how many
 *  reached each step. A step's candidates "here" are those who reached it and not the next one. */
export function FunnelChart({ steps, className }: { steps: FunnelStep[]; className?: string }) {
  const draw = useDraw();
  const total = steps[0]?.count ?? 0;
  const data = steps.map((s, i) => ({
    ...s,
    here: Math.max(0, s.count - (steps[i + 1]?.count ?? 0)),
    share: total ? `${Math.round((s.count / total) * 100)}%` : "–",
    fill: funnelColor(i, steps.length),
  }));
  const config = Object.fromEntries(data.map((d) => [d.key, { label: d.label, color: d.fill }])) satisfies ChartConfig;
  return (
    <div className={cn("@container", className)}>
      <div className="flex flex-col items-center gap-6 @lg:flex-row">
        <ChartContainer config={config} className="aspect-square h-48 shrink-0" aria-hidden>
          <PieChart accessibilityLayer={false}>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie {...draw} rootTabIndex={-1} data={data.filter((d) => d.here)} dataKey="here" nameKey="key" innerRadius="60%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--card)" strokeWidth={3}>
              <Label position="center" content={() => (
                <text x="50%" y="50%" textAnchor="middle">
                  <tspan x="50%" className="fill-foreground font-heading text-2xl font-semibold">{total.toLocaleString("en-IN")}</tspan>
                  <tspan x="50%" dy="1.6em" className="fill-muted-foreground text-xs">{total === 1 ? "applicant" : "applicants"}</tspan>
                </text>
              )} />
            </Pie>
          </PieChart>
        </ChartContainer>
        <table className="w-full text-sm">
          <caption className="sr-only">Pipeline funnel</caption>
          <thead>
            <tr className="border-b text-xs text-muted-foreground *:pb-2 *:font-normal">
              <th scope="col" className="text-left">Furthest step</th>
              <th scope="col" className="text-right">Here</th>
              <th scope="col" colSpan={2} className="pl-4 text-right">Reached it</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key} className="border-b tabular-nums last:border-0 *:py-1.5">
                <th scope="row" className="text-left font-normal">
                  <span className="mr-2 inline-block size-2.5 rounded-xs" style={{ background: d.fill }} aria-hidden />
                  {d.label}
                </th>
                <td className="text-right">{d.here}</td>
                <td className="pl-4 text-right">{d.count}</td>
                <td className="w-12 text-right text-muted-foreground">{d.share}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const volumeConfig = { count: { label: "Applications", color: "var(--chart-2)" } } satisfies ChartConfig;

function weekly(days: DayCount[]): DayCount[] {
  const out: DayCount[] = [];
  days.forEach((d, i) => {
    if (i % 7 === 0) out.push({ day: d.day, count: 0 });
    out[out.length - 1]!.count += d.count;
  });
  return out;
}

export const shortDay = (iso: string) =>
  shortDate(`${iso}T00:00:00+05:30`);

/** Applications over time as an area, with a Daily/Weekly toggle. */
export function VolumeChart({ days, className }: { days: DayCount[]; className?: string }) {
  const draw = useDraw();
  const [mode, setMode] = useState<"daily" | "weekly">("daily");
  const data = useMemo(() => (mode === "daily" ? days : weekly(days)), [days, mode]);
  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <Toggle className="self-end" label="Group applications by" value={mode} onChange={setMode}
        options={[{ value: "daily", label: "Daily" }, { value: "weekly", label: "Weekly" }]} />
      <ChartContainer config={volumeConfig} className="aspect-auto h-56 w-full">
        <AreaChart accessibilityLayer data={data} margin={{ left: 0, right: 12, top: 8 }}>
          <defs>
            <linearGradient id="fill-volume" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--color-count)" stopOpacity={0.45} />
              <stop offset="95%" stopColor="var(--color-count)" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDay} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot"
            labelFormatter={(_, p) => (mode === "weekly" ? `Week of ${shortDay(String(p[0]?.payload?.day))}` : shortDay(String(p[0]?.payload?.day)))} />} />
          <Area {...draw} dataKey="count" type="linear" fill="url(#fill-volume)" stroke="var(--color-count)" strokeWidth={2} />
        </AreaChart>
      </ChartContainer>
      <DataTable caption={`Applications ${mode === "daily" ? "per day" : "per week"}`} head={[mode === "daily" ? "Day" : "Week of", "Applications"]}
        rows={data.map((d) => [d.day, d.count])} />
    </div>
  );
}

/** How scores spread, as a line over 10-point bands. The line and what is under it turn from blue to orange at the pass
 *  mark. */
export function ScoreLine({ bins, threshold, label = "Score", className }: {
  bins: Bin[];
  threshold?: number | null;
  label?: string;
  className?: string;
}) {
  const draw = useDraw();
  const id = useId();
  const first = bins[0]?.start ?? 0;
  const last = bins.at(-1)?.start ?? 90;
  // Where the pass mark falls between the first and the last band drawn.
  const at = threshold == null ? 0 : Math.min(1, Math.max(0, (threshold - first) / Math.max(1, last - first)));
  const above = "var(--chart-2)";
  const below = threshold == null ? above : "var(--chart-1)";
  const color = (start: number) => (threshold != null && start + 10 <= threshold ? below : above);
  const stops = (opacity: number) => (
    <>
      <stop offset={at} stopColor={below} stopOpacity={opacity} />
      <stop offset={at} stopColor={above} stopOpacity={opacity} />
    </>
  );
  return (
    <div className={className}>
      <ChartContainer config={{ count: { label: "Candidates", color: above } }} className="aspect-auto h-52 w-full">
        <AreaChart accessibilityLayer data={bins} margin={{ left: 0, right: 12, top: 18 }}>
          <defs>
            <linearGradient id={`${id}-line`} x1="0" y1="0" x2="1" y2="0">{stops(1)}</linearGradient>
            <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="1" y2="0">{stops(0.18)}</linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis type="number" dataKey="start" domain={[first, last]} ticks={bins.map((b) => b.start)} tickLine={false} axisLine={false} tickMargin={6} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
          <ChartTooltip cursor={{ stroke: "var(--border)" }} content={<ChartTooltipContent hideIndicator labelFormatter={(_, p) => `${label} ${String(p[0]?.payload?.start)} to ${String(p[0]?.payload?.end)}`} />} />
          <Area {...draw} dataKey="count" type="linear" stroke={`url(#${id}-line)`} strokeWidth={2} fill={`url(#${id}-fill)`} fillOpacity={1}
            dot={({ key, cx, cy, payload }) => <circle key={key} cx={cx} cy={cy} r={4} fill={color((payload as Bin).start)} stroke="var(--card)" strokeWidth={2} />} />
          {threshold != null ? (
            <ReferenceLine x={threshold} stroke="var(--muted-foreground)" strokeDasharray="3 3"
              label={{ value: `Pass mark ${threshold}`, position: "top", fontSize: 11, fill: "var(--muted-foreground)" }} />
          ) : null}
        </AreaChart>
      </ChartContainer>
      {threshold != null ? <Legend items={[{ label: `At or above ${threshold}`, color: above }, { label: `Below ${threshold}`, color: below }]} /> : null}
      <DataTable caption={`${label} distribution${threshold != null ? `, pass mark ${threshold}` : ""}`} head={["Range", "Candidates"]}
        rows={bins.map((b) => [`${b.start} to ${b.end}`, b.count])} />
    </div>
  );
}

const timeConfig = {
  in_node: { label: "Days in stage", color: "var(--chart-2)" },
  to_complete: { label: "Days to submission", color: "var(--chart-1)" },
} satisfies ChartConfig;

const days = (h: number | null) => (h == null ? null : Math.round((h / 24) * 10) / 10);

/** Median days in each stage (invited to decided), with the candidates' own time to hand in for comparison. */
export function StageTimeChart({ nodes, className }: { nodes: NodeRate[]; className?: string }) {
  const draw = useDraw();
  const data = nodes.map((n) => ({ label: n.label, in_node: days(n.median_hours_in_node), to_complete: days(n.median_hours_to_complete) }));
  return (
    <div className={className}>
      <ChartContainer config={timeConfig} className="aspect-auto h-48 w-full">
        <LineChart accessibilityLayer data={data} margin={{ left: 0, right: 16, top: 8 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
          <YAxis tickLine={false} axisLine={false} width={28} />
          <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
          <Line {...draw} dataKey="in_node" type="monotone" stroke="var(--color-in_node)" strokeWidth={2} dot connectNulls />
          <Line {...draw} dataKey="to_complete" type="monotone" stroke="var(--color-to_complete)" strokeWidth={2} strokeDasharray="4 4" dot connectNulls />
        </LineChart>
      </ChartContainer>
      <Legend items={[{ label: "Days in stage", color: "var(--chart-2)" }, { label: "Days to submission", color: "var(--chart-1)", dashed: true }]} />
      <DataTable caption="Median time per stage" head={["Stage", "Days in stage", "Days to submission"]}
        rows={nodes.map((n) => [n.label, duration(n.median_hours_in_node), duration(n.median_hours_to_complete)])} />
    </div>
  );
}

const radialConfig = { rate: { label: "Agreement", color: "var(--chart-2)" } } satisfies ChartConfig;

/** How often the team's decisions matched the AI's recommendation, as a radial with the breakdown below. */
export function AgreementRadial({ rate, agreed, decisions, className }: {
  rate: number | null;
  agreed: number;
  decisions: number;
  className?: string;
}) {
  const draw = useDraw();
  const value = rate == null ? 0 : Math.round(rate * 100);
  return (
    <div className={cn("flex flex-col items-center", className)}>
      <ChartContainer config={radialConfig} className="aspect-square h-44" aria-hidden>
        <RadialBarChart accessibilityLayer={false} data={[{ rate: value, fill: "var(--color-rate)" }]} startAngle={90} endAngle={-270} innerRadius="72%" outerRadius="100%">
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar {...draw} dataKey="rate" background cornerRadius={8} />
          <text x="50%" y="50%" textAnchor="middle">
            <tspan x="50%" className="fill-foreground font-heading text-2xl font-semibold">{rate == null ? "–" : `${value}%`}</tspan>
            <tspan x="50%" dy="1.6em" className="fill-muted-foreground text-xs">{`of ${decisions} ${decisions === 1 ? "decision" : "decisions"}`}</tspan>
          </text>
        </RadialBarChart>
      </ChartContainer>
      {decisions ? (
        <dl className="mt-4 w-full text-sm" data-testid="agreement-breakdown">
          {[
            { label: "Followed the recommendation", n: agreed, className: "bg-chart-2" },
            { label: "Decided differently", n: decisions - agreed, className: "bg-quiet" },
          ].map((r) => (
            <div key={r.label} className="flex items-center gap-2 border-b py-2 last:border-0">
              <span className={cn("size-2.5 rounded-xs", r.className)} aria-hidden />
              <dt>{r.label}</dt>
              <dd className="ml-auto font-medium tabular-nums">{r.n}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground" data-testid="agreement-breakdown">No decisions recorded yet</p>
      )}
    </div>
  );
}

export interface CostRow {
  label: string;
  value: number;
  previous: number;
}

/** A radar's label, a word to a line, so a long one fits beside the chart on a phone. */
function SpokeLabel({ x, y, payload, textAnchor }: { x?: number | string; y?: number | string; payload?: { value?: string }; textAnchor?: "start" | "middle" | "end" | "inherit" }) {
  const words = payload?.value?.split(" ") ?? [];
  const lines = words.length > 1 ? [words.slice(0, -1).join(" "), words.at(-1)] : words;
  return (
    <text x={x} y={Number(y) - (lines.length - 1) * 7} textAnchor={textAnchor} fontSize={12} fill="var(--foreground)">
      {lines.map((line, i) => <tspan key={i} x={x} dy={i ? 14 : 4}>{line}</tspan>)}
    </text>
  );
}

/** One period's spread over a few things against the period before, as a radar. The table beside it has the numbers. */
export function SpreadRadar({ rows, now, before, format, className }: {
  rows: CostRow[];
  /** Names of the two periods: "Last 14 days". */
  now: string;
  before: string;
  format: (n: number) => string;
  className?: string;
}) {
  const draw = useDraw();
  const config = { value: { label: now, color: "var(--chart-2)" }, previous: { label: before, color: "var(--chart-1)" } } satisfies ChartConfig;
  return (
    <div className={className} aria-hidden>
      <ChartContainer config={config} className="mx-auto aspect-[4/3] h-64 max-w-full">
        <RadarChart accessibilityLayer={false} data={rows} outerRadius="72%">
          <ChartTooltip content={<ChartTooltipContent formatter={(v, name) => (
            <span className="flex w-full justify-between gap-4"><span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span><span className="font-medium tabular-nums">{format(Number(v))}</span></span>
          )} />} />
          <PolarGrid gridType="polygon" />
          <PolarAngleAxis dataKey="label" tick={SpokeLabel} />
          <Radar {...draw} dataKey="value" stroke="var(--color-value)" strokeWidth={2} fill="var(--color-value)" fillOpacity={0.25} dot={{ r: 3, fillOpacity: 1 }} />
          <Radar {...draw} dataKey="previous" stroke="var(--color-previous)" strokeWidth={2} strokeDasharray="4 4" fill="none" />
        </RadarChart>
      </ChartContainer>
      <Legend items={[{ label: now, color: "var(--chart-2)" }, { label: before, color: "var(--chart-1)", dashed: true }]} />
    </div>
  );
}

export interface DayPoint {
  day: string;
  value: number;
  /** What the day's value is made of, for the tooltip. */
  parts?: { label: string; value: number }[];
}

/** A daily figure as a line, with its limit as a dashed line when it has one. */
export function DayLine({ days, label, format = String, limit, dayLabel = shortDay, partsTotal = "Total", className }: {
  days: DayPoint[];
  /** What is counted: "Visits". */
  label: string;
  format?: (n: number) => string;
  limit?: { value: number; label: string };
  dayLabel?: (day: string) => string;
  partsTotal?: string;
  className?: string;
}) {
  const draw = useDraw();
  const top = Math.max(limit?.value ?? 0, ...days.map((d) => d.value));
  return (
    <div className={className}>
      <ChartContainer config={{ value: { label, color: "var(--chart-2)" } }} className="aspect-auto h-60 w-full">
        <AreaChart accessibilityLayer data={days} margin={{ left: 0, right: 16, top: 16 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={20} tickFormatter={dayLabel} padding={{ left: 12 }} />
          <YAxis tickLine={false} axisLine={false} width={56} allowDecimals={false} tickFormatter={format} domain={[0, limit ? Math.ceil(top * 1.1) : "auto"]} />
          <ChartTooltip cursor={{ stroke: "var(--border)" }} content={({ active, payload }) => {
            const d = payload?.[0]?.payload as DayPoint | undefined;
            if (!active || !d) return null;
            const rows = d.parts?.length ? [...d.parts, { label: partsTotal, value: d.value }] : [{ label, value: d.value }];
            return (
              <div className="grid min-w-36 gap-1 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                <p className="font-medium">{dayLabel(d.day)}</p>
                {rows.map((r) => (
                  <p key={r.label} className="flex justify-between gap-6"><span className="text-muted-foreground">{r.label}</span><span className="font-medium tabular-nums">{format(r.value)}</span></p>
                ))}
              </div>
            );
          }} />
          {limit ? (
            <ReferenceLine y={limit.value} stroke="var(--muted-foreground)" strokeDasharray="3 3"
              label={{ value: `${limit.label} ${format(limit.value)}`, position: "insideBottomLeft", fontSize: 11, fill: "var(--muted-foreground)" }} />
          ) : null}
          <Area {...draw} dataKey="value" type="linear" stroke="var(--color-value)" strokeWidth={2} fill="var(--color-value)" fillOpacity={0.16}
            dot={days.length > 45 ? false : { r: 4, fill: "var(--color-value)", fillOpacity: 1, stroke: "var(--card)", strokeWidth: 2 }} />
        </AreaChart>
      </ChartContainer>
      <DataTable caption={`${label} per day`} head={["Day", label]} rows={days.map((d) => [dayLabel(d.day), format(d.value)])} />
    </div>
  );
}

/** The fairness view: pass and completion rates per stage, so a stage that filters unevenly stands out. No protected
 *  data is collected; this is a prompt to review a stage's settings, not a demographic report. */
export function FairnessTable({ nodes }: { nodes: NodeRate[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Stage</TableHead>
          <TableHead className="text-right">Reached</TableHead>
          <TableHead className="text-right">Completed</TableHead>
          <TableHead className="text-right">Advanced</TableHead>
          <TableHead className="text-right">Stopped</TableHead>
          <TableHead className="text-right">Pass rate</TableHead>
          <TableHead><span className="sr-only">Review</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {nodes.map((n) => (
          <TableRow key={n.node_type}>
            <TableCell className="font-medium">{n.label}</TableCell>
            <TableCell className="text-right tabular-nums">{n.reached}</TableCell>
            <TableCell className="text-right tabular-nums">{n.completed} <span className="text-muted-foreground">({pct(n.completion_rate)})</span></TableCell>
            <TableCell className="text-right tabular-nums">{n.advanced}</TableCell>
            <TableCell className="text-right tabular-nums">{n.stopped}</TableCell>
            <TableCell className="text-right tabular-nums">{pct(n.pass_rate)}</TableCell>
            <TableCell>{n.uneven ? <Badge variant="warning">Review suggested</Badge> : null}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
