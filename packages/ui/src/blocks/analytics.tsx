import { useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  PolarAngleAxis,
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
import { Button } from "@hirevine/ui/components/button";
import { ButtonGroup } from "@hirevine/ui/components/button-group";
import { useMotion } from "@hirevine/ui/hooks/use-motion";
import { shortDate } from "@hirevine/ui/lib/format";
import { cn } from "@hirevine/ui/lib/utils";

// Analytics charts (Phase 8): shadcn charts with the chart-1 to chart-5 colours. One idea per chart, the series in
// focus in orange (chart-2), comparisons in slate blue (chart-1). Every chart carries a screen-reader table of the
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

export const pct = (r: number | null | undefined) => (r == null ? "–" : `${Math.round(r * 100)}%`);

/** Hours as the shortest readable duration: "45 min", "6 h", "2.5 days". */
export function duration(hours: number | null | undefined): string {
  if (hours == null) return "–";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

/** A small segmented toggle (pressed buttons in a group) for switching what a chart or page shows. */
export function Toggle<T extends string>({ label, value, options, onChange, className }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <ButtonGroup aria-label={label} className={className}>
      {options.map((o) => (
        <Button key={o.value} type="button" size="sm" variant={o.value === value ? "secondary" : "outline"}
          aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </Button>
      ))}
    </ButtonGroup>
  );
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

const funnelConfig = { count: { label: "Candidates", color: "var(--chart-2)" } } satisfies ChartConfig;

/** The pipeline funnel as horizontal bars: applied, then reached and completed each stage, then shortlisted. */
export function FunnelChart({ steps, className }: { steps: FunnelStep[]; className?: string }) {
  const draw = useDraw();
  const top = steps[0]?.count ?? 0;
  const data = steps.map((s) => ({ ...s, share: top ? `${Math.round((s.count / top) * 100)}%` : "" }));
  return (
    <div className={className}>
      <ChartContainer config={funnelConfig} className="aspect-auto w-full" style={{ height: Math.max(160, steps.length * 40) }}>
        <BarChart accessibilityLayer data={data} layout="vertical" margin={{ left: 8, right: 48 }}>
          <CartesianGrid horizontal={false} />
          <YAxis dataKey="label" type="category" tickLine={false} axisLine={false} width={190} />
          <XAxis type="number" dataKey="count" hide allowDecimals={false} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel={false} />} />
          <Bar {...draw} dataKey="count" fill="var(--color-count)" radius={4}>
            <LabelList dataKey="count" position="right" className="fill-foreground" fontSize={12} />
          </Bar>
        </BarChart>
      </ChartContainer>
      <DataTable caption="Pipeline funnel" head={["Step", "Candidates", "Of applicants"]}
        rows={data.map((d) => [d.label, d.count, d.share])} />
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

const shortDay = (iso: string) =>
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
              <stop offset="5%" stopColor="var(--color-count)" stopOpacity={0.7} />
              <stop offset="95%" stopColor="var(--color-count)" stopOpacity={0.05} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDay} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot"
            labelFormatter={(_, p) => (mode === "weekly" ? `Week of ${shortDay(String(p[0]?.payload?.day))}` : shortDay(String(p[0]?.payload?.day)))} />} />
          <Area {...draw} dataKey="count" type="monotone" fill="url(#fill-volume)" stroke="var(--color-count)" />
        </AreaChart>
      </ChartContainer>
      <DataTable caption={`Applications ${mode === "daily" ? "per day" : "per week"}`} head={[mode === "daily" ? "Day" : "Week of", "Applications"]}
        rows={data.map((d) => [d.day, d.count])} />
    </div>
  );
}

const histogramConfig = {
  above: { label: "At or above the threshold", color: "var(--chart-2)" },
  below: { label: "Below the threshold", color: "var(--chart-1)" },
} satisfies ChartConfig;

/** A score distribution in 10-point bins with the threshold as a reference line; bars at or above it in orange. */
export function ScoreHistogram({ bins, threshold, label = "Score", className }: {
  bins: Bin[];
  threshold?: number | null;
  label?: string;
  className?: string;
}) {
  const draw = useDraw();
  const data = bins.map((b) => ({ ...b, range: `${b.start}–${b.end}`, count: b.count }));
  const passBin = threshold == null ? null : data.find((b) => threshold >= b.start && threshold <= b.end)?.range;
  return (
    <div className={className}>
      <ChartContainer config={histogramConfig} className="aspect-auto h-48 w-full">
        <BarChart accessibilityLayer data={data} margin={{ left: 0, right: 8, top: 16 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="range" tickLine={false} axisLine={false} tickMargin={6} interval={0} fontSize={11} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator labelFormatter={(_, p) => `${label} ${String(p[0]?.payload?.range)}`} />} />
          <Bar {...draw} dataKey="count" name="Candidates" radius={[3, 3, 0, 0]}>
            {data.map((b) => (
              <Cell key={b.range} fill={threshold != null && b.start >= threshold - (threshold % 10) ? "var(--color-above)" : "var(--color-below)"} />
            ))}
          </Bar>
          {passBin ? (
            <ReferenceLine x={passBin} stroke="var(--foreground)" strokeDasharray="4 4"
              label={{ value: `Threshold ${threshold}`, position: "top", fontSize: 11, fill: "var(--muted-foreground)" }} />
          ) : null}
        </BarChart>
      </ChartContainer>
      <DataTable caption={`${label} distribution${threshold != null ? `, threshold ${threshold}` : ""}`} head={["Range", "Candidates"]}
        rows={data.map((d) => [d.range, d.count])} />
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
      <div className="flex justify-center gap-4 pt-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-chart-2" />Days in stage</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-chart-1" />Days to submission</span>
      </div>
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
      <ChartContainer config={radialConfig} className="aspect-square h-40" aria-hidden>
        <RadialBarChart accessibilityLayer={false} data={[{ rate: value, fill: "var(--color-rate)" }]} startAngle={90} endAngle={-270} innerRadius="72%" outerRadius="100%">
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar {...draw} dataKey="rate" background cornerRadius={8} />
          <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-2xl font-semibold">
            {rate == null ? "–" : `${value}%`}
          </text>
        </RadialBarChart>
      </ChartContainer>
      <p className="text-sm text-muted-foreground" data-testid="agreement-breakdown">
        {decisions ? `${agreed} of ${decisions} decisions matched the AI's recommendation` : "No decisions recorded yet"}
      </p>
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
