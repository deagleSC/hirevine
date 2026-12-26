import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { cn } from "@hirevine/ui/lib/utils";

import type { outline } from "../lib/docs";

type Headings = ReturnType<typeof outline>;

/** The heading being read: the last one to pass the top third of the screen, or the last of all at the page's end. */
function useReading(headings: Headings) {
  const [id, setId] = useState<string>();
  useEffect(() => {
    const find = () => {
      const passed = headings.filter((h) => (document.getElementById(h.id)?.getBoundingClientRect().top ?? Infinity) < window.innerHeight / 3);
      setId((passed.at(-1) ?? headings[0])?.id);
    };
    const onScroll = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLElement) || !el.querySelector("article")) return;
      if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) setId(headings.at(-1)?.id);
      else find();
    };
    find();
    // The page scrolls inside the shell, and scroll events don't bubble.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [headings]);
  return id;
}

function List({ headings, reading }: { headings: Headings; reading?: string }) {
  return (
    <ul className="flex flex-col border-l text-sm">
      {headings.map((h, i) => (
        <li key={`${h.id} ${i}`}>
          <a
            href={`#${h.id}`}
            aria-current={h.id === reading ? "location" : undefined}
            className={cn(
              "-ml-px block border-l border-transparent py-1 pl-4 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
              h.depth === 3 && "pl-7",
              h.id === reading && "border-primary font-medium text-foreground",
            )}
          >
            {h.text}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The document's headings, beside it. Needs a container wide enough for both. */
export function DocToc({ headings }: { headings: Headings }) {
  const reading = useReading(headings);
  return (
    <nav aria-label="On this page" className="sticky top-0 hidden max-h-[calc(100svh-7.5rem)] w-56 shrink-0 overflow-y-auto @min-[50rem]:block">
      <p className="mb-2 text-sm font-medium">On this page</p>
      <List headings={headings} reading={reading} />
    </nav>
  );
}

/** The same headings above the document, folded, where there is no room beside it. */
export function DocTocFold({ headings }: { headings: Headings }) {
  return (
    <Collapsible className="group/toc mb-6 rounded-lg border @min-[50rem]:hidden">
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="w-full justify-between">
          On this page
          <ChevronDown aria-hidden className="transition-transform group-data-[state=open]/toc:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <nav aria-label="On this page" className="p-4 pt-2"><List headings={headings} /></nav>
      </CollapsibleContent>
    </Collapsible>
  );
}
