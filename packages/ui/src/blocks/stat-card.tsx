import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { cn } from "@hirevine/ui/lib/utils";

export interface Meter {
  used: number;
  limit: number;
  /** Read out with the figures, e.g. "listings". */
  unit: string;
  /** The meter's name for screen readers; defaults to "<Unit> used". */
  label?: string;
  /** Formats the figures, e.g. as rupees; plain numbers otherwise. */
  format?: (n: number) => string;
}

/** How full a meter is: green with room, amber from 80%, red when nothing is left. */
export function meterTone(m: Meter): "ok" | "near" | "full" {
  if (m.limit <= 0 || m.used >= m.limit) return "full";
  return m.used / m.limit >= 0.8 ? "near" : "ok";
}

const BAR = { ok: "bg-primary", near: "bg-warning-foreground", full: "bg-destructive" } as const;
const LABEL = { ok: null, near: "Approaching limit", full: "Limit reached" } as const;

/** A usage bar with its figures in words, so the colour is never the only signal. */
export function UsageMeter({ meter, className }: { meter: Meter; className?: string }) {
  const tone = meterTone(meter);
  const f = meter.format ?? String;
  const text = meter.format ? `${f(meter.used)} of ${f(meter.limit)}` : `${meter.used} of ${meter.limit} ${meter.unit}`;
  const pct = meter.limit > 0 ? Math.min(100, Math.round((meter.used / meter.limit) * 100)) : 100;
  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      <div
        role="meter"
        aria-label={meter.label ?? `${meter.unit.charAt(0).toUpperCase()}${meter.unit.slice(1)} used`}
        aria-valuemin={0}
        aria-valuemax={meter.limit}
        aria-valuenow={Math.min(meter.used, meter.limit)}
        aria-valuetext={text}
        className="relative h-2 w-full overflow-hidden rounded-full bg-muted shadow-well"
      >
        <div className={cn("h-full rounded-full motion-fill transition-all", BAR[tone])} style={{ width: `${pct}%` }} />
      </div>
      <p className="flex justify-between text-xs text-muted-foreground">
        <span>{text}</span>
        {LABEL[tone] ? <span className="font-medium text-foreground">{LABEL[tone]}</span> : null}
      </p>
    </div>
  );
}

/** Related figures read as one instrument: a single panel divided by hairlines, not a card for each. */
export function FigureStrip({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "motion-list grid overflow-hidden panel sm:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none",
        "*:-mt-px *:-ml-px *:rounded-none *:border-t *:border-l *:bg-transparent *:shadow-none",
        className,
      )}
      {...props}
    />
  );
}

/** A dashboard figure: a label, a big value, an optional meter and a line of context.
 *  The section cards of shadcn's dashboard block, with Hirevine's usage meter. */
export function StatCard({
  label,
  value,
  icon: Icon,
  meter,
  hint,
  action,
  className,
}: {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  meter?: Meter;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("gap-4", className)}>
      <CardHeader>
        <CardDescription className="flex items-center gap-2">
          {Icon ? <Icon className="size-4" aria-hidden /> : null}
          {label}
        </CardDescription>
        <CardTitle className="font-heading text-3xl font-semibold tabular-nums">{value}</CardTitle>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      {meter || hint ? (
        <CardFooter className="flex-col items-start gap-2 text-sm">
          {meter ? <UsageMeter meter={meter} /> : null}
          {hint ? <div className="text-muted-foreground">{hint}</div> : null}
        </CardFooter>
      ) : null}
    </Card>
  );
}
