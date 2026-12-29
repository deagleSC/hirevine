import { useRouterState } from "@tanstack/react-router";
import { PanelLeftClose, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@hirevine/ui/components/resizable";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@hirevine/ui/components/tooltip";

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
const ABOUT = "Ask about candidate progress, pending decisions and scores.";

/** "Ask about candidates" answers questions about one listing's pipeline. Where there's room for
 *  both it sits on the left of the page, with a draggable border like the listing editor's; on smaller screens it
 *  opens over the page. On wide screens it starts open. What the manager chooses, and the width, are remembered. */
export function AssistantDock({ listingId, owner, children }: { listingId: string; owner: string; children: ReactNode }) {
  const beside = useAtLeast(1280);
  const roomy = useAtLeast(1400);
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
      {/* Closed, the chat leaves a strip on the edge it opens from, so nothing on the page is covered. */}
      {beside && !docked ? (
        <div className="flex w-12 shrink-0 flex-col items-center border-r py-3">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label={`Open ${TITLE}`} onClick={() => fold(false)}>
                <Sparkles className="text-ai-ink dark:text-ai-2" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{TITLE}</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
      {/* The page's panel is always here, so opening or closing the chat never resets the page. */}
      <ResizablePanelGroup direction="horizontal" autoSaveId="hirevine-candidate-chat" className="min-h-0 flex-1">
        {docked ? (
          <ResizablePanel key="chat" id="chat" order={1} defaultSize={28} minSize={24} maxSize={45}>
            <aside aria-label={TITLE} className="flex h-full min-h-0 flex-col">
              <div className="flex items-start gap-2 border-b px-4 py-3">
                <div className="flex flex-1 flex-col gap-0.5">
                  <h2 className="font-medium">{TITLE}</h2>
                  <p className="text-xs text-muted-foreground">{ABOUT}</p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={`Close ${TITLE}`} onClick={() => fold(true)}>
                  <PanelLeftClose aria-hidden />
                </Button>
              </div>
              {chat}
            </aside>
          </ResizablePanel>
        ) : null}
        {docked ? <ResizableHandle key="handle" withHandle aria-label="Resize the chat" /> : null}
        <ResizablePanel key="page" id="page" order={2} minSize={55}>
          <div className="flex h-full min-w-0 flex-col">{children}</div>
        </ResizablePanel>
      </ResizablePanelGroup>
      {beside ? null : (
        <Button
          variant="outline"
          className="fixed right-4 bottom-4 z-20 h-12 rounded-full bg-background shadow-lg max-sm:w-12 max-sm:p-0 sm:px-5 dark:bg-card"
          aria-label={`Open ${TITLE}`}
          onClick={() => setSheet(true)}
        >
          <Sparkles className="text-ai-ink dark:text-ai-2" aria-hidden />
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
