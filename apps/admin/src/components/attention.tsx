import { CircleCheck, type LucideIcon } from "lucide-react";

import { Section } from "@hirevine/ui/blocks/section";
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

/** What requires an admin now: red for what has already stopped, then yellow, solid only when it comes first. Green
 *  when there is nothing. */
export function Attention({ items, clear }: { items: AttentionItem[]; clear: string }) {
  const ordered = [...items].sort((a, b) => Number(b.severe ?? false) - Number(a.severe ?? false));
  if (!items.length) {
    return (
      <p className="flex items-center gap-3 rounded-xl bg-success px-5 py-4 text-sm text-success-foreground shadow-raised-sm">
        <CircleCheck className="size-5 shrink-0" aria-hidden />
        {clear}
      </p>
    );
  }
  return (
    <Section title={<>Action required <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span></>}>
      <ul className="motion-list flex flex-col gap-3">
        {ordered.map((i, n) => (
          <li
            key={i.id}
            className={cn(
              "flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4",
              i.severe ? "rounded-xl bg-danger text-danger-foreground shadow-raised-sm" : n === 0 ? "surface-attention" : "surface-warning",
            )}
          >
            <i.icon className="size-6 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1 max-sm:basis-3/4">
              <p className="font-semibold tabular-nums">{i.title}</p>
              <p className="text-sm">{i.detail}</p>
            </div>
            <Button asChild size="sm" variant={!i.severe && n === 0 ? "attention" : "outline"} className={cn("max-sm:w-full", i.severe && "text-foreground")}>
              <AppLink href={i.href}>
                {i.action}
                <span className="sr-only"> for {i.title}</span>
              </AppLink>
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
