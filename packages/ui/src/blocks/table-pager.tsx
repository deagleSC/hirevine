import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";

export interface Pager {
  /** From 1. */
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}

/** Under a list: what is on this page, how many there are, and the pages before and after. It stays when everything
 *  fits, so the total is always there. */
export function TablePager({ page, pageSize, total, onPage, label = "Pages", children, className }: Pager & {
  /** Names the navigation when a page has two lists: "Pages of listings". */
  label?: string;
  /** After the range: ", highest score first". */
  children?: ReactNode;
  className?: string;
}) {
  if (!total) return null;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  return (
    <nav aria-label={label} className={cn("flex shrink-0 items-center justify-between gap-4 text-sm text-muted-foreground tabular-nums", className)}>
      <p>
        {from.toLocaleString("en-IN")} to {Math.min(total, page * pageSize).toLocaleString("en-IN")} of {total.toLocaleString("en-IN")}
        {children}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <span aria-live="polite">Page {page} of {pages.toLocaleString("en-IN")}</span>
        <Button size="icon-sm" variant="outline" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft aria-hidden />
        </Button>
        <Button size="icon-sm" variant="outline" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
