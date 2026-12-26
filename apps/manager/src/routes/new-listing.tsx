import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { Card } from "@hirevine/ui/components/card";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { BuilderChat, type Step } from "../components/builder-chat";
import { justDrafted } from "../lib/just-drafted";
import { ListingEditorPage } from "../lib/pages";
import { NODE_LABELS, type NodeType } from "../lib/pipeline";
import { ManagerShell } from "./shell";

const STAGES = Object.entries(NODE_LABELS) as [NodeType, string][];

/** Where the pipeline will be, while it's being drafted: outlines at first, then the five steps by name. */
function Drafting({ steps }: { steps: Step[] }) {
  const named = steps.some((s) => s.node === "draft_pipeline" && s.status === "done");
  return (
    <section aria-label="Pipeline" className="hidden min-h-0 flex-[3] flex-col items-center justify-center gap-6 overflow-hidden border-l p-6 motion-full:animate-in motion-full:fade-in lg:flex">
      <div className="flex w-66 flex-col gap-6" aria-hidden>
        {STAGES.map(([type, label], i) => (
          <Card key={type} className={cn("gap-2 border px-4 py-4 shadow-none", !named && "border-dashed bg-transparent")}>
            {named ? (
              <span className="text-sm font-semibold motion-full:animate-in motion-full:fade-in motion-full:fill-mode-backwards" style={{ animationDelay: `${i * 90}ms` }}>
                {label}
              </span>
            ) : (
              <Skeleton className="h-4 w-32" />
            )}
            <Skeleton className="h-3 w-44" />
          </Card>
        ))}
      </div>
    </section>
  );
}

/** New listing: a composer in the middle of the page. Once a job description is sent it moves to the left and
 *  the pipeline is drawn on the right; then the editor opens on the same two halves. */
export function NewListingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const thread = useRef<Promise<string> | null>(null);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [opening, setOpening] = useState(false);

  // The editor is a separate download: have it ready, so the screen never goes blank in between.
  useEffect(() => ListingEditorPage.preload(), []);

  const threadId = useCallback(() => {
    thread.current ??= unwrap(api.POST("/v1/builder/threads", { body: {} })).then((t) => t.id);
    thread.current.catch(() => (thread.current = null));
    return thread.current;
  }, []);

  const open = useCallback(async (listingId: string) => {
    setOpening(true);
    justDrafted.add(listingId);
    void queryClient.invalidateQueries({ queryKey: ["listings"] });
    await Promise.allSettled([
      ListingEditorPage.load(),
      queryClient.prefetchQuery({
        queryKey: ["listing", listingId],
        queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
      }),
      queryClient.prefetchQuery({
        queryKey: ["thread", listingId],
        queryFn: () => unwrap(api.POST("/v1/builder/threads", { body: { listing_id: listingId } })),
        staleTime: Infinity,
      }),
    ]);
    void navigate({ to: "/listings/$listingId", params: { listingId }, replace: true });
  }, [navigate, queryClient]);

  // Stopped just after the draft was saved: open it rather than leave it behind in the list.
  const onStopped = useCallback(async (id: string) => {
    const t = await unwrap(api.GET("/v1/builder/threads/{thread_id}", { params: { path: { thread_id: id } } }));
    if (t.listing_id) await open(t.listing_id);
  }, [open]);

  // The first step only reads the message: the pipeline shows up once there's a job description to draft from.
  const drafting = opening || !!steps?.some((s) => s.node !== "classify_input");

  return (
    <ManagerShell title="New listing" crumbs={[{ title: "Listings", href: "/" }]} fill>
      <div className="flex min-h-0 flex-1">
        <section aria-label="Assistant" className="flex min-h-0 min-w-0 flex-[2] flex-col">
          <BuilderChat
            start
            threadId={threadId}
            onProgress={setSteps}
            onStopped={(id) => void onStopped(id).catch(() => undefined)}
            onTurnFinished={(created) => {
              if (created) void open(created.listing_id);
            }}
          />
        </section>
        {drafting ? <Drafting steps={opening ? [{ node: "draft_pipeline", label: "", status: "done" }] : (steps ?? [])} /> : null}
      </div>
    </ManagerShell>
  );
}
