import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";

import type { LinkComponent } from "./app-shell";

export interface QueueStop {
  name: string;
  href: string;
}

/** Moves through a list of people without going back to it: where you are, and who is before and after. Hand it to
 *  the app shell's `subheader`. */
export function QueueNav({ children, previous, next, Link }: {
  /** Where you are: "3 of 5 waiting on you". */
  children: ReactNode;
  previous?: QueueStop;
  next?: QueueStop;
  Link: LinkComponent;
}) {
  return (
    <nav aria-label="Move between candidates" className="flex min-h-11 items-center gap-2 border-b px-4 py-1.5 md:px-8">
      <p className="min-w-0 truncate text-sm text-muted-foreground tabular-nums">{children}</p>
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-2">
        {previous ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={previous.href}>
              <ChevronLeft aria-hidden />
              <span className="max-sm:sr-only">Previous</span>
              <span className="sr-only">: {previous.name}</span>
            </Link>
          </Button>
        ) : null}
        {next ? (
          <Button asChild size="sm" variant="outline">
            <Link href={next.href}>
              <span>Next<span className="sr-only">:</span></span>
              <span className="max-w-40 truncate font-normal text-muted-foreground max-sm:max-w-24">{next.name}</span>
              <ChevronRight aria-hidden />
            </Link>
          </Button>
        ) : null}
      </div>
    </nav>
  );
}
