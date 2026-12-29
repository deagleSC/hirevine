import { useRouterState } from "@tanstack/react-router";
import { PanelLeftClose, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@hirevine/ui/components/resizable";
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
const ABOUT = "Ask about candidate progress, pending decisions and scores.";

/** Whether the chat about a listing's candidates is open, and how: beside the page where there's room for both, or over
 *  it on smaller screens. On wide screens it starts open. What the manager chooses is remembered. */
export function useAssistant() {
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
  return { beside, docked, sheet: sheet && !beside, setSheet, fold, open: () => (beside ? fold(false) : setSheet(true)) };
}

export type Assistant = ReturnType<typeof useAssistant>;

/** Opens the chat, from the top bar. Gone while the chat sits beside the page. */
export function AssistantButton({ assistant }: { assistant: Assistant }) {
  if (assistant.docked) return null;
  return (
    <Button size="sm" variant="ai" aria-label={`Open ${TITLE}`} className="max-md:w-8 max-md:px-0" onClick={assistant.open}>
      <Sparkles aria-hidden />
      <span className="max-md:hidden">{TITLE}</span>
    </Button>
  );
}

/** "Ask about candidates" answers questions about one listing's pipeline. It sits on the left of the page, with a
 *  draggable border like the listing editor's, or opens over it. The width is remembered. */
export function AssistantDock({ listingId, owner, assistant, children }: { listingId: string; owner: string; assistant: Assistant; children: ReactNode }) {
  const { docked, sheet, setSheet, fold } = assistant;
  const chat = (
    <Suspense fallback={<div role="status" aria-label="Opening the chat" className="flex flex-1 items-center justify-center"><Spinner /></div>}>
      <AssistantChat listingId={listingId} owner={owner} />
    </Suspense>
  );

  return (
    <div className="flex min-h-0 flex-1">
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
      <Sheet open={sheet} onOpenChange={setSheet}>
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
