import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

export interface PageHeadProps {
  /** The page's only main heading. */
  title: ReactNode;
  /** Beside the title: where the thing stands, such as "Published". */
  badge?: ReactNode;
  /** One line under it: what this is, or what waits. */
  description?: ReactNode;
  /** Before the title: a person's avatar, or an icon for an outcome. */
  media?: ReactNode;
  actions?: ReactNode;
  /** At the end, for what changes what the page shows, such as its period. It stays there on phones. */
  end?: ReactNode;
  className?: string;
}

/** The top of a page: its name, a line of context, and what you can do there. */
export function PageHead({ title, badge, description, media, actions, end, className }: PageHeadProps) {
  return (
    <div className={cn("flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="flex min-w-0 items-center gap-4">
        {media}
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 type-page text-balance">{title}</h1>
            {badge}
          </div>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
      </div>
      {end}
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
