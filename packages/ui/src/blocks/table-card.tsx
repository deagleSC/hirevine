import type { ComponentProps, ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

/** A table's card. On a page with `full` it takes the height that is left and the rows scroll inside it, under a head
 *  that stays: put a `Table` with `fill` in it. `head` and `foot` stay in place too. */
export function TableCard({ head, foot, className, children, ...props }: { head?: ReactNode; foot?: ReactNode } & ComponentProps<"div">) {
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden panel", className)} {...props}>
      {head}
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {foot ? <div className="shrink-0 border-t px-4 py-2.5">{foot}</div> : null}
    </div>
  );
}

/** A table card's title, a line about it, and a link or a control at its end. */
export function TableCardHead({ title, description, action, id }: { title: ReactNode; description?: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 px-4 pt-4 pb-2">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 id={id} className="type-section">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
