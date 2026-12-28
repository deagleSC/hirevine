import { CircleCheck, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

import type { LinkComponent } from "./app-shell";

export interface NeedsYouItem {
  id: string;
  icon: LucideIcon;
  /** What waits, with its number: "5 candidates awaiting your decision". */
  title: string;
  /** Where, and for how long. */
  detail: ReactNode;
  action: string;
  href: string;
}

const NOTHING = "You are up to date. New scores and completed listings that require your review will appear here.";

/** What only this person can move on, longest wait first. The first thing on a home page, and the only solid yellow in
 *  the apps: the longest wait is on it, and the ones behind it are tinted. With nothing waiting it turns green. */
export function NeedsYou({ items, Link, empty = NOTHING }: { items: NeedsYouItem[]; Link: LinkComponent; empty?: string }) {
  if (!items.length) {
    return (
      <p className="flex items-center gap-3 rounded-xl bg-success px-5 py-4 text-sm text-success-foreground shadow-raised-sm">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        {empty}
      </p>
    );
  }
  return (
    <ul className="motion-list flex flex-col gap-3">
      {items.map((i, n) => (
        <li
          key={i.id}
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4",
            n === 0 ? "surface-attention" : "surface-warning",
          )}
        >
          <i.icon className="size-6 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1 max-sm:basis-3/4">
            <p className={cn("font-semibold tabular-nums", n === 0 && "text-lg")}>{i.title}</p>
            <div className="text-sm">{i.detail}</div>
          </div>
          <Button asChild size={n === 0 ? "default" : "sm"} variant={n === 0 ? "attention" : "outline"} className="max-sm:w-full">
            <Link href={i.href}>{i.action}</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
