import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

/** One titled part of a task's page. */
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
