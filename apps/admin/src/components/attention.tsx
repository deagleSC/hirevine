import { CircleCheck, type LucideIcon } from "lucide-react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

import { AppLink } from "./link";

export interface AttentionItem {
  id: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  action: string;
  href: string;
  /** Something is down or used up, not only close to it. */
  severe?: boolean;
}

/** What needs an admin now, in amber, with red for what has already stopped. One quiet line when there is nothing. */
export function Attention({ items, clear }: { items: AttentionItem[]; clear: string }) {
  if (!items.length) {
    return (
      <p className="flex items-center gap-3 rounded-lg bg-success px-4 py-3 text-sm text-success-foreground">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        {clear}
      </p>
    );
  }
  return (
    <section aria-labelledby="attention" className="flex flex-col gap-3">
      <h2 id="attention" className="text-lg font-semibold">
        Needs attention <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span>
      </h2>
      <ul className="motion-list flex flex-col gap-2">
        {items.map((i) => (
          <li
            key={i.id}
            className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-4 py-3", i.severe ? "bg-danger text-danger-foreground" : "bg-warning text-warning-foreground")}
          >
            <i.icon className="size-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1 max-sm:basis-3/4">
              <p className="font-medium">{i.title}</p>
              <p className="text-sm">{i.detail}</p>
            </div>
            <Button asChild size="sm" variant="outline" className="text-foreground max-sm:w-full">
              <AppLink href={i.href}>
                {i.action}
                <span className="sr-only"> for {i.title}</span>
              </AppLink>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
