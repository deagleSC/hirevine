import type { LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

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
        className="relative h-2 w-full overflow-hidden rounded-full bg-foreground/15"
      >
        <div className={cn("h-full rounded-full motion-fill transition-all", BAR[tone])} style={{ width: `${pct}%` }} />
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
        <span>{text}</span>
        {LABEL[tone] ? <span className="font-medium text-foreground">{LABEL[tone]}</span> : null}
      </p>
    </div>
  );
}

/** Related figures in a row of cards. `compact` folds them into one strip on phones, for a page whose list matters more. */
export function FigureStrip({ compact = false, className, ...props }: ComponentProps<"div"> & { compact?: boolean }) {
  return (
    <div
      className={cn(
        "motion-list grid shrink-0 grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] md:gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none",
        compact &&
          "group/strip is-compact max-md:auto-cols-fr max-md:grid-flow-col max-md:grid-cols-none max-md:gap-0 max-md:divide-x max-md:overflow-hidden max-md:rounded-xl max-md:border max-md:bg-card max-md:*:rounded-none max-md:*:border-y-0 max-md:*:border-r-0 max-md:*:shadow-none max-md:*:first:border-l-0",
        className,
      )}
      {...props}
    />
  );
}

/** A dashboard figure: a label, a big value, an optional meter and a line of context. */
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
    <div data-slot="card" className={cn("flex min-w-0 flex-col gap-1.5 panel p-4 max-md:group-[.is-compact]/strip:flex-col-reverse max-md:group-[.is-compact]/strip:justify-end max-md:group-[.is-compact]/strip:gap-0.5 max-md:group-[.is-compact]/strip:p-2.5", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground max-md:group-[.is-compact]/strip:text-xs">
          {Icon ? <Icon className="size-4 shrink-0 max-md:group-[.is-compact]/strip:hidden" aria-hidden /> : null}
          {label}
        </p>
        {action ? <div className="max-md:group-[.is-compact]/strip:hidden">{action}</div> : null}
      </div>
      <p className="font-heading text-2xl font-semibold tabular-nums max-md:group-[.is-compact]/strip:text-lg">{value}</p>
      {meter ? <UsageMeter meter={meter} className="mt-1 max-md:group-[.is-compact]/strip:hidden" /> : null}
      {hint ? <div className="text-xs text-muted-foreground max-md:group-[.is-compact]/strip:hidden">{hint}</div> : null}
    </div>
  );
}
