import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

/** A full-height screen for one task, inside a shell with `fill`: a head that names it, a body that scrolls on its
 *  own, and a pinned foot with the main action last, so the next step is always in reach. */
export function AppPane({ head, aside, foot, children }: {
  /** The task's place and time: what it belongs to, the clock. */
  head?: ReactNode;
  /** A second pane on desktop, such as the assessment's question grid. */
  aside?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {head ? <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-3 md:px-8">{head}</div> : null}
      <div className="flex min-h-0 flex-1">
        {aside ? <aside className="hidden w-64 shrink-0 overflow-y-auto border-r p-6 lg:block">{aside}</aside> : null}
        {/* Focusable, so the keyboard can scroll a body that is only text. */}
        <div tabIndex={0} role="group" aria-label="Task" className="min-h-0 flex-1 overflow-y-auto px-4 py-6 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset md:px-8">
          <div className="flex flex-col gap-8">{children}</div>
        </div>
      </div>
      {foot ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-8">{foot}</div>
      ) : null}
    </div>
  );
}

/** One titled part of a pane. */
export function PaneSection({ title, description, id, className, children }: {
  title: string;
  description?: ReactNode;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} id={id} className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-col gap-1">
        <h2 className="type-section">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
