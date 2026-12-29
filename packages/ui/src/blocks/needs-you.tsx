import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

import type { LinkComponent } from "./app-shell";

export type NeedsYouTone = "info" | "success" | "warning" | "destructive";

export interface NeedsYouItem {
  id: string;
  icon: LucideIcon;
  /** What waits, with its number: "5 candidates awaiting your decision". */
  title: string;
  /** Where, and for how long. */
  detail: ReactNode;
  action: string;
  href: string;
  /** The icon's colour. Blue unless something is late, stopped or good news. */
  tone?: NeedsYouTone;
}

const TONE: Record<NeedsYouTone, string> = {
  info: "bg-secondary text-secondary-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  destructive: "bg-danger text-danger-foreground",
};

/** What only this person can move on, longest wait first: rows for a card that names them. */
export function NeedsYou({ items, Link, className }: { items: NeedsYouItem[]; Link: LinkComponent; className?: string }) {
  return (
    <ul className={cn("motion-list divide-y", className)}>
      {items.map((i) => (
        <li key={i.id} className="flex items-center gap-3 py-3">
          <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-md [&>svg]:size-4", TONE[i.tone ?? "info"])}>
            <i.icon />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium tabular-nums">{i.title}</p>
            <div className="text-xs text-muted-foreground">{i.detail}</div>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={i.href}>
              {i.action}
              <span className="sr-only">: {i.title}</span>
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
