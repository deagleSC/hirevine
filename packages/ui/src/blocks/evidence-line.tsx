import { Quote } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

/** The evidence line: a quote from someone's real work, tied to the claim it supports. It looks the same
 *  wherever a claim is made. `source` says where it is ("Resume, line 5"); `onOpen` or `href` opens it there. */
export function EvidenceLine({ children, source, href, onOpen, className }: {
  children: ReactNode;
  source?: ReactNode;
  href?: string;
  onOpen?: () => void;
  className?: string;
}) {
  const link = "ml-2 inline-flex min-h-6 items-center text-xs text-link hover:opacity-80";
  return (
    <blockquote className={cn("flex gap-2 rounded-r-md border-l-2 border-primary bg-muted px-3 py-2 text-sm leading-relaxed", className)}>
      <Quote className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 break-words">
        {children}
        {source && href ? (
          <a href={href} className={link}>{source}</a>
        ) : source && onOpen ? (
          <button type="button" onClick={onOpen} className={link}>{source}</button>
        ) : source ? (
          <cite className="ml-2 text-xs text-muted-foreground not-italic">{source}</cite>
        ) : null}
      </span>
    </blockquote>
  );
}
