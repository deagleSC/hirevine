import { CircleCheck, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";

import type { LinkComponent } from "./app-shell";

export interface NeedsYouItem {
  id: string;
  icon: LucideIcon;
  /** What waits, with its number: "5 candidates to decide on". */
  title: string;
  /** Where, and for how long. */
  detail: ReactNode;
  action: string;
  href: string;
}

const NOTHING = "Nothing is waiting on you. New scores and finished listings show up here.";

/** What only this person can move on, longest wait first. The first thing on a home page. */
export function NeedsYou({ items, Link, empty = NOTHING }: { items: NeedsYouItem[]; Link: LinkComponent; empty?: string }) {
  if (!items.length) {
    return (
      <p className="flex items-center gap-3 rounded-lg border px-4 py-4 text-sm text-muted-foreground">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        {empty}
      </p>
    );
  }
  return (
    <ul className="motion-list divide-y rounded-lg border bg-card">
      {items.map((i, n) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
          <i.icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1 max-sm:basis-3/4">
            <p className="font-medium tabular-nums">{i.title}</p>
            <p className="text-sm text-muted-foreground">{i.detail}</p>
          </div>
          {/* One orange button on the page: the longest wait. */}
          <Button asChild size="sm" variant={n === 0 ? "default" : "outline"} className="max-sm:w-full">
            <Link href={i.href}>{i.action}</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
