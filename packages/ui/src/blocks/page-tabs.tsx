import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

import type { LinkComponent } from "./app-shell";

export interface PageTab {
  title: string;
  href: string;
  active?: boolean;
  /** People or things waiting there. Nothing shows for zero. */
  count?: number;
  /** What the count is, for screen readers: "waiting on you". */
  countLabel?: string;
}

/** The pages of one thing, such as a listing's candidates and analytics, in a row under the top bar. They are
 *  links, not ARIA tabs: each has its own address. Hand it to the app shell's `subheader`, or put it in the page with
 *  `inPage`, under a heading they share. */
export function PageTabs({ label, tabs, end, inPage = false, Link }: {
  /** Names the navigation: "Senior Backend Engineer". */
  label: string;
  tabs: PageTab[];
  /** Beside the tabs from tablet up, such as the listing's status. */
  end?: ReactNode;
  inPage?: boolean;
  Link: LinkComponent;
}) {
  return (
    <div className={cn("flex shrink-0 items-center gap-4", inPage ? "rounded-lg bg-quiet p-1" : "border-b px-4 md:px-8")}>
      <nav aria-label={label} className={cn("flex min-w-0 overflow-x-auto [scrollbar-width:none]", !inPage && "-mb-px -ml-3")}>
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={cn(
              "relative flex shrink-0 items-center gap-1.5 px-3 text-sm font-medium outline-none",
              inPage ? cn("h-8 rounded-md", t.active && "bg-card shadow-xs dark:bg-background") : "h-11",
              "focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
              t.active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.active && !inPage ? <span aria-hidden className="marker-tab motion-tab-line absolute inset-x-3 bottom-0 h-1 rounded-t-full bg-primary" /> : null}
            {t.title}
            {t.count ? (
              <>
                <span className="sr-only">, </span>
                <span className="rounded-full bg-quiet px-1.5 text-xs text-foreground tabular-nums">{t.count}</span>
                {t.countLabel ? <span className="sr-only"> {t.countLabel}</span> : null}
              </>
            ) : null}
          </Link>
        ))}
      </nav>
      {end ? <div className="ml-auto hidden shrink-0 items-center gap-2 sm:flex">{end}</div> : null}
    </div>
  );
}
