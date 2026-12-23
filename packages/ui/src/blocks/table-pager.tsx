import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";

/** Under a long table: what is on this page, and the pages before and after. Hidden when everything fits. */
export function TablePager({ page, pages, onPage, children }: {
  /** From 1. */
  page: number;
  pages: number;
  onPage: (page: number) => void;
  /** What is shown: "1 to 25 of 48". */
  children: ReactNode;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4 text-sm text-muted-foreground tabular-nums">
      <p>{children}</p>
      <div className="flex items-center gap-2">
        <span aria-live="polite">Page {page} of {pages}</span>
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
