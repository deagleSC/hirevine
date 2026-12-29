import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

export interface ToggleOption<T extends string> {
  value: T;
  label: string;
  /** How many the choice holds. Zero shows too. */
  count?: number;
  icon?: ReactNode;
}

/** One choice out of a few that changes what a chart, a list or a page shows. `grow` shares the full width; the choices
 *  scroll sideways where they don't fit. */
export function Toggle<T extends string>({ value, options, onChange, label, grow = false, className }: {
  value: T;
  options: ToggleOption<T>[];
  onChange: (v: T) => void;
  label: string;
  grow?: boolean;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label}
      className={cn("flex max-w-full shrink-0 items-center gap-0.5 overflow-x-auto rounded-lg bg-quiet p-0.5 [scrollbar-width:none]", grow ? "w-full" : "w-fit", className)}>
      {options.map((o) => (
        <Button key={o.value} type="button" size="sm" variant="ghost" aria-pressed={o.value === value} onClick={() => onChange(o.value)}
          className={cn("h-7 shrink-0 px-2.5", grow && "grow", o.value === value ? "bg-card text-foreground shadow-xs hover:bg-card dark:bg-background dark:hover:bg-background" : "text-muted-foreground")}>
          {o.icon}
          {o.label}
          {o.count != null ? <span className="tabular-nums opacity-80">{o.count.toLocaleString("en-IN")}</span> : null}
        </Button>
      ))}
    </div>
  );
}
