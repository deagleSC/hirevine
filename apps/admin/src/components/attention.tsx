import type { LucideIcon } from "lucide-react";

import { Note } from "@hirevine/ui/blocks/note";
import { Section } from "@hirevine/ui/blocks/section";
import { Button } from "@hirevine/ui/components/button";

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

/** What requires an admin now: red for what has already stopped, then yellow. */
export function Attention({ items, clear }: { items: AttentionItem[]; clear: string }) {
  const ordered = [...items].sort((a, b) => Number(b.severe ?? false) - Number(a.severe ?? false));
  if (!items.length) return <Note tone="success" title={clear} />;
  return (
    <Section title={<>Action required <span className="font-normal text-muted-foreground tabular-nums">{items.length}</span></>}>
      <ul className="motion-list flex flex-col gap-3">
        {ordered.map((i) => (
          <li key={i.id}>
            <Note
              tone={i.severe ? "destructive" : "warning"}
              icon={i.icon}
              title={i.title}
              action={
                <Button asChild size="sm" variant="outline">
                  <AppLink href={i.href}>
                    {i.action}
                    <span className="sr-only"> for {i.title}</span>
                  </AppLink>
                </Button>
              }
            >
              {i.detail}
            </Note>
          </li>
        ))}
      </ul>
    </Section>
  );
}
