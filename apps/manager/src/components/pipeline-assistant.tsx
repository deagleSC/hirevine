import { useRouterState } from "@tanstack/react-router";
import { PanelRightClose, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";
import { Spinner } from "@hirevine/ui/components/spinner";

const AssistantChat = lazy(() => import("./assistant-chat").then((m) => ({ default: m.AssistantChat })));

const COLLAPSED = "hirevine-assistant-collapsed";

function useAtLeast(px: number) {
  const query = `(min-width: ${px}px)`;
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

const TITLE = "Ask about candidates";
const ABOUT = "Where people are, who is waiting on you, and how they scored.";

/** "Ask about candidates" answers questions about one listing's pipeline. A button in the corner opens it: beside
 *  the page where there's room for both, over it on smaller screens. On very wide screens it starts open. What
 *  the manager chooses is remembered. */
export function AssistantDock({ listingId, owner, children }: { listingId: string; owner: string; children: ReactNode }) {
  const beside = useAtLeast(1280);
  const roomy = useAtLeast(1600);
  const [choice, setChoice] = useState(() => localStorage.getItem(COLLAPSED));
  const [sheet, setSheet] = useState(false);
  const docked = beside && (choice === null ? roomy : choice === "0");
  const fold = (v: boolean) => {
    setChoice(v ? "1" : "0");
    localStorage.setItem(COLLAPSED, v ? "1" : "0");
  };
  // Following a link in an answer: get out of the way of the page it opens.
  const href = useRouterState({ select: (s) => s.location.href });
  useEffect(() => setSheet(false), [href]);

  const chat = (
    <Suspense fallback={<div role="status" aria-label="Opening the chat" className="flex flex-1 items-center justify-center"><Spinner /></div>}>
      <AssistantChat listingId={listingId} owner={owner} />
    </Suspense>
  );

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
      {docked ? (
        <aside aria-label={TITLE} className="flex w-88 shrink-0 flex-col border-l">
          <div className="flex items-start gap-2 border-b px-4 py-3">
            <div className="flex flex-1 flex-col gap-0.5">
              <h2 className="font-medium">{TITLE}</h2>
              <p className="text-xs text-muted-foreground">{ABOUT}</p>
            </div>
            <Button size="icon-sm" variant="ghost" aria-label={`Close ${TITLE}`} onClick={() => fold(true)}>
              <PanelRightClose aria-hidden />
            </Button>
          </div>
          {chat}
        </aside>
      ) : (
        <Button
          variant="outline"
          className="fixed right-4 bottom-4 z-20 h-12 rounded-full bg-background shadow-lg max-sm:w-12 max-sm:p-0 sm:px-5 dark:bg-card"
          aria-label={`Open ${TITLE}`}
          onClick={() => (beside ? fold(false) : setSheet(true))}
        >
          <Sparkles className="text-violet-foreground" aria-hidden />
          <span className="max-sm:hidden">{TITLE}</span>
        </Button>
      )}
      <Sheet open={sheet && !beside} onOpenChange={setSheet}>
        <SheetContent tall className="flex w-full flex-col gap-0 sm:max-w-lg">
          <SheetHeader className="border-b">
            <SheetTitle>{TITLE}</SheetTitle>
            <SheetDescription>{ABOUT}</SheetDescription>
          </SheetHeader>
          {chat}
        </SheetContent>
      </Sheet>
    </div>
  );
}
