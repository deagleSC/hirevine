import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, CircleCheck, Flag, History, Lock, Plus, Send, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { PipelineCanvas, PipelineStageConfig } from "@hirevine/ui/blocks/pipeline-canvas";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@hirevine/ui/components/resizable";
import { useSidebar } from "@hirevine/ui/components/sidebar";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@hirevine/ui/components/dropdown-menu";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { BuilderChat, type ProposalStatus } from "../components/builder-chat";
import { CloseListingButton } from "../components/close-listing";
import { ListingDetails } from "../components/listing-details";
import { QuestionPool } from "../components/question-pool";
import { StageFields, tidy } from "../components/stage-fields";
import { APP_URLS } from "../env";
import { dateTime, shortDate } from "../lib/format";
import { isProblem, unwrap } from "../lib/http";
import {
  addStage,
  changedTypes,
  MIDDLE_TYPES,
  NODE_LABELS,
  removeNode,
  replaceNode,
  toStages,
  type Definition,
  type Listing,
  type NodeType,
  type PipelineNode,
} from "../lib/pipeline";
import { ManagerShell } from "./shell";

type Pane = "assistant" | "editor";

function useListing(listingId: string) {
  return useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
}

function PublishButton({ listing, open, setOpen, onPublished }: {
  listing: Listing; open: boolean; setOpen: (open: boolean) => void; onPublished: () => void;
}) {
  const queryClient = useQueryClient();
  const publish = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/listing/listings/{listing_id}/publish", { params: { path: { listing_id: listing.id } } })),
    onSuccess: (data) => {
      // The page turns into the listing's details as soon as it's live: close the dialog to show them.
      queryClient.setQueryData(["listing", listing.id], data);
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
      setOpen(false);
      onPublished();
    },
  });
  if (listing.status === "closed") {
    return (
      <>
        <Badge variant="secondary">
          <Lock aria-hidden /> Closed
        </Badge>
        <Button asChild size="sm" variant="outline">
          <Link to="/listings/$listingId/candidates" params={{ listingId: listing.id }}>
            <Users aria-hidden /> Candidates
          </Link>
        </Button>
        <Button asChild size="sm" variant="outline">
          <Link to="/listings/$listingId/outcome" params={{ listingId: listing.id }}>
            <Flag aria-hidden /> Outcome
          </Link>
        </Button>
      </>
    );
  }
  if (listing.status === "published" && !open) {
    return (
      <>
        <Badge variant="success">
          <CircleCheck aria-hidden /> Published v{listing.published_version}
        </Badge>
        <Button asChild size="sm" variant="outline">
          <Link to="/listings/$listingId/candidates" params={{ listingId: listing.id }}>
            <Users aria-hidden /> Candidates
          </Link>
        </Button>
        <CloseListingButton listingId={listing.id} title={listing.title} />
      </>
    );
  }
  const err = publish.error;
  // Once published, the listing's own checks report "already published": the dialog shows the success instead.
  const blocked = !listing.can_publish && !publish.isSuccess;
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) publish.reset(); }}>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Send aria-hidden /> Publish
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{blocked ? "Not ready to publish" : "Publish this listing?"}</DialogTitle>
          <DialogDescription>
            {blocked
              ? "Fix these first. Your draft is saved."
              : `Candidates can apply as soon as it's live. They go through pipeline version ${listing.current_version}.`}
          </DialogDescription>
        </DialogHeader>
        {blocked ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {listing.blockers.map((b) => (
              <li key={b.code}>{b.message}</li>
            ))}
          </ul>
        ) : null}
        {isProblem(err, "plan_limit") ? (
          <Note tone="danger" title={err.message}>
            <p>{err.detail}</p>
            <p>
              <Link to="/plan" className="font-medium text-link hover:opacity-80">
                See your plan
              </Link>{" "}
              or{" "}
              <a className="font-medium text-link hover:opacity-80" href={`${APP_URLS.marketing}/about`} target="_blank" rel="noreferrer">
                contact us
              </a>
            </p>
          </Note>
        ) : err ? (
          <Note tone="danger" title={errorMessage(err)}>{isProblem(err, "publish_blocked") ? "Your draft is saved." : null}</Note>
        ) : null}
        {publish.isSuccess ? (
          <Note tone="success" title="Listing published">Candidates can apply now.</Note>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{publish.isSuccess ? "Close" : "Cancel"}</Button>
          </DialogClose>
          {listing.can_publish && !publish.isSuccess && !isProblem(err, "plan_limit") ? (
            <Button onClick={() => publish.mutate()} disabled={publish.isPending}>
              Publish
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** lg and up: the assistant and the listing side by side, with a draggable border between them. */
function useDesktop() {
  const query = "(min-width: 1024px)";
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setDesktop(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return desktop;
}

function PipelinePane({ listing, pending }: { listing: Listing; pending: Set<NodeType> }) {
  const queryClient = useQueryClient();
  const def = listing.pipeline.definition;
  const [selected, setSelected] = useState<NodeType | null>(null);
  const [draft, setDraft] = useState<PipelineNode | null>(null);
  const node = def.nodes.find((n) => n.type === selected) ?? null;
  // Only a draft changes: once published (or locked by an application) every stage is read-only.
  const readOnly = listing.locked || listing.status !== "draft";
  // Opening a stage's settings needs the width: fold the app sidebar to icons (the manager can reopen it).
  const { setOpen } = useSidebar();
  useEffect(() => {
    if (selected) setOpen(false);
  }, [selected, setOpen]);

  // Reset the form when another stage is picked or the saved stage changes under it.
  const saved = node ? JSON.stringify(node) : null;
  useEffect(() => setDraft(saved ? (JSON.parse(saved) as PipelineNode) : null), [saved]);

  const save = useMutation({
    mutationFn: (definition: Definition) =>
      unwrap(api.PUT("/v1/listing/listings/{listing_id}/pipeline", {
        params: { path: { listing_id: listing.id } },
        body: { base_version: listing.current_version, definition },
      })),
    onSuccess: (res) => {
      queryClient.setQueryData(["listing", listing.id], res.listing);
      void queryClient.invalidateQueries({ queryKey: ["versions", listing.id] });
    },
    onError: (err) => {
      if (isProblem(err, "version_conflict")) void queryClient.invalidateQueries({ queryKey: ["listing", listing.id] });
    },
  });

  const stages = useMemo(() => toStages(def, pending), [def, pending]);
  const missing = MIDDLE_TYPES.filter((t) => !def.nodes.some((n) => n.type === t));
  const dirty = !!draft && !!saved && JSON.stringify(draft) !== saved;
  const removable = !!selected && (MIDDLE_TYPES as readonly string[]).includes(selected);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-2 text-sm">
        <span className="text-muted-foreground">
          Version {listing.current_version} · {def.nodes.length} steps
        </span>
        {readOnly ? null : <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="ml-auto" disabled={!missing.length || save.isPending}>
              <Plus aria-hidden /> Add stage <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {missing.map((t) => (
              <DropdownMenuItem key={t} onSelect={() => save.mutate(addStage(def, t), { onSuccess: () => setSelected(t) })}>
                {NODE_LABELS[t]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
      <PipelineCanvas
        className="min-h-0 flex-1"
        layout={readOnly ? "horizontal" : "vertical"}
        stages={stages}
        selectedId={selected}
        onSelect={(id) => {
          setSelected(id as NodeType | null);
          save.reset();
        }}
      >
        {node && draft ? (
          <PipelineStageConfig
            title={NODE_LABELS[node.type]}
            dirty={dirty}
            applying={save.isPending}
            onApply={() => save.mutate(replaceNode(def, tidy(draft)))}
            onDiscard={() => {
              if (dirty) setDraft(node);
              else setSelected(null);
            }}
            readOnly={readOnly}
            onRemove={removable && !readOnly ? () => save.mutate(removeNode(def, node.type), { onSuccess: () => setSelected(null) }) : undefined}
            notice={
              save.error ? (
                <Note tone="danger" title={errorMessage(save.error)}>
                  {isProblem(save.error, "version_conflict") ? "We loaded the latest version. Make your change again." : (save.error as { detail?: string }).detail}
                </Note>
              ) : save.isSuccess && !dirty ? (
                <p className="text-sm text-muted-foreground" role="status">Saved as version {listing.current_version}.</p>
              ) : null
            }
          >
            <StageFields node={draft} onChange={setDraft} />
          </PipelineStageConfig>
        ) : null}
      </PipelineCanvas>
    </div>
  );
}

function VersionsPane({ listingId }: { listingId: string }) {
  const versions = useQuery({
    queryKey: ["versions", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}/versions", { params: { path: { listing_id: listingId } } })),
  });
  const SOURCE: Record<Schemas["VersionSummary"]["source"], string> = { draft: "Drafted by the assistant", chat: "Changed in chat", form: "Edited by hand" };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      {versions.error ? <Note tone="danger" title={errorMessage(versions.error)} /> : null}
      <ol className="flex flex-col gap-4">
        {(versions.data ?? []).map((v) => (
          <li key={v.version} className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-sm font-medium">
              <History className="size-4 text-muted-foreground" aria-hidden /> Version {v.version}
              <span className="font-normal text-muted-foreground">
                {SOURCE[v.source]} · {dateTime(v.created_at)}
              </span>
            </div>
            {v.changes.length ? (
              <ul className="list-disc pl-10 text-sm text-muted-foreground">
                {v.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The listing's own tabs: the pipeline canvas, the details, the question pool and the version history. */
function ListingTabs({ listing: data, pending, hasOa }: { listing: Listing; pending: Set<NodeType>; hasOa: boolean }) {
  return (
    <Tabs defaultValue="pipeline" className="flex min-h-0 flex-1 flex-col gap-0">
      <div className="border-b px-4 py-2">
        <TabsList>
          <TabsTrigger value="pipeline">Pipeline</TabsTrigger>
          <TabsTrigger value="details">
            Details
            {data.policy.open.length ? <Badge variant="warning" className="ml-1">{data.policy.open.length}</Badge> : null}
          </TabsTrigger>
          {hasOa ? <TabsTrigger value="questions">Question pool</TabsTrigger> : null}
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="pipeline" className="flex min-h-0 flex-1 flex-col">
        <PipelinePane listing={data} pending={pending} />
      </TabsContent>
      <TabsContent value="details" className="flex min-h-0 flex-1 flex-col">
        <ListingDetails listing={data} />
      </TabsContent>
      {hasOa ? (
        <TabsContent value="questions" className="flex min-h-0 flex-1 flex-col">
          <QuestionPool listingId={data.id} published={data.status === "published"} />
        </TabsContent>
      ) : null}
      <TabsContent value="history" className="flex min-h-0 flex-1 flex-col">
        <VersionsPane listingId={data.id} />
      </TabsContent>
    </Tabs>
  );
}

/** The assistant and the canvas need the width: fold the app sidebar to icons (the manager can reopen it).
 *  Rendered inside the shell, which holds the sidebar's provider. */
function FoldSidebar() {
  const { setOpen } = useSidebar();
  // Once: setOpen changes whenever the sidebar does, and running again would keep it shut.
  useEffect(() => setOpen(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function ListingEditorPage({ listingId }: { listingId: string }) {
  const queryClient = useQueryClient();
  const listing = useListing(listingId);
  const [pane, setPane] = useState<Pane>("assistant");
  const thread = useQuery({
    queryKey: ["thread", listingId],
    queryFn: () => unwrap(api.POST("/v1/builder/threads", { body: { listing_id: listingId } })),
    staleTime: Infinity,
  });
  const threadData = thread.data;
  const threadId = useCallback(async () => {
    const t = threadData ?? (await queryClient.fetchQuery<Schemas["Thread"]>({ queryKey: ["thread", listingId],
      queryFn: () => unwrap(api.POST("/v1/builder/threads", { body: { listing_id: listingId } })) }));
    return t.id;
  }, [threadData, queryClient, listingId]);

  const proposals = useMemo(
    () => Object.fromEntries((threadData?.proposals ?? []).map((p) => [p.id, p.status])) as Record<string, ProposalStatus>,
    [threadData],
  );
  const pending = useMemo(
    () => changedTypes((threadData?.proposals ?? []).filter((p) => p.status === "pending").flatMap((p) => p.diff)),
    [threadData],
  );

  const refreshThread = () => queryClient.invalidateQueries({ queryKey: ["thread", listingId] });
  const refreshListing = () => {
    void queryClient.invalidateQueries({ queryKey: ["listing", listingId] });
    void queryClient.invalidateQueries({ queryKey: ["versions", listingId] });
  };
  const [deciding, setDeciding] = useState<string | null>(null);
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) => {
      const params = { path: { thread_id: threadData!.id, proposal_id: id } };
      return approve
        ? unwrap(api.POST("/v1/builder/threads/{thread_id}/proposals/{proposal_id}/approve", { params }))
        : unwrap(api.POST("/v1/builder/threads/{thread_id}/proposals/{proposal_id}/reject", { params }));
    },
    onMutate: ({ id }) => setDeciding(id),
    onSettled: () => {
      setDeciding(null);
      void refreshThread();
      refreshListing();
    },
  });

  const data = listing.data;
  const hasOa = !!data?.pipeline.definition.nodes.some((n) => n.type === "online_assessment");
  const desktop = useDesktop();
  const [justPublished, setJustPublished] = useState(false);
  // The publish dialog opens from the button or from the chat ("looks good to me").
  const [publishing, setPublishing] = useState(false);
  // Only a draft is changed in chat: once published, the page shows the listing's details on their own.
  const chat = !!data && data.status === "draft" && !data.locked;
  return (
    <ManagerShell
      title={data?.title || "Listing"}
      crumbs={[{ title: "Listings", href: "/" }]}
      fill
      assistant={data && !chat ? listingId : undefined}
      pinActions
      actions={data ? <PublishButton listing={data} open={publishing} setOpen={setPublishing} onPublished={() => setJustPublished(true)} /> : null}
    >
      {chat && desktop ? <FoldSidebar /> : null}
      {listing.error ? (
        <div className="p-4 md:p-8">
          <Note tone="danger" title={errorMessage(listing.error)}>
            <Link to="/" className="text-link">Back to listings</Link>
          </Note>
        </div>
      ) : null}
      {listing.isPending ? (
        <div className="flex flex-1 gap-4 p-4" role="status" aria-label="Loading the listing">
          <Skeleton className="h-full flex-1" />
          <Skeleton className="h-full flex-[2]" />
        </div>
      ) : null}
      {data ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {justPublished ? (
            <div className="border-b p-2 md:px-4">
              <Note tone="success" title="Listing published">Candidates can apply now.</Note>
            </div>
          ) : null}
          {data.hidden ? (
            <div className="border-b p-2 md:px-4">
              <Note tone="warning" title="Hirevine has hidden this listing">
                It's off the job board and isn't taking applications.{data.hidden_reason ? ` Reason: ${data.hidden_reason}` : ""}
              </Note>
            </div>
          ) : null}
          <div className={`flex gap-1 border-b p-2 lg:hidden ${chat ? "" : "hidden"}`} role="group" aria-label="Show">
            {(["assistant", "editor"] as const).map((p) => (
              <Button key={p} size="sm" variant={pane === p ? "selected" : "ghost"} aria-pressed={pane === p} onClick={() => setPane(p)}>
                {p === "assistant" ? "Assistant" : "Pipeline and details"}
              </Button>
            ))}
          </div>
          {!chat ? (
            <>
              {data.status === "closed" ? (
              <div className="border-b p-2 md:px-4">
                <Note tone="info" title={`Closed${data.closed_at ? ` ${shortDate(data.closed_at)}` : ""}`}>
                  It's off the job board and takes no more applications. The outcome page has the frozen scores and the
                  messages to release.
                </Note>
              </div>
              ) : data.locked ? (
              <div className="border-b p-2 md:px-4">
                <Note tone="info" title="Candidates have applied, so this listing is locked">
                  Everyone goes through the pipeline they applied to, so the details and stages can't change now. To hire
                  with a different pipeline, start a new listing.
                </Note>
              </div>
              ) : (
              <div className="border-b p-2 md:px-4">
                <Note tone="info" title="Published listings can't change">
                  Candidates apply to the pipeline as it was published. To hire with a different pipeline, start a new
                  listing.
                </Note>
              </div>
              )}
              <section aria-label="Listing" className="flex min-h-0 flex-1 flex-col">
                <ListingTabs listing={data} pending={pending} hasOa={hasOa} />
              </section>
            </>
          ) : desktop ? (
            <ResizablePanelGroup direction="horizontal" autoSaveId="hirevine-listing-editor" className="min-h-0 flex-1">
              <ResizablePanel id="assistant" order={1} defaultSize={40} minSize={25}>
            <section aria-label="Assistant" className={`flex h-full min-h-0 flex-col ${pane === "assistant" ? "" : "max-lg:hidden"}`}>
              {decide.error ? (
                <div className="px-4 pt-4">
                  <Note tone="warning" title={errorMessage(decide.error)}>
                    {isProblem(decide.error, "version_conflict") ? "Ask again and I'll suggest it against the latest version." : null}
                  </Note>
                </div>
              ) : null}
              {thread.isSuccess ? (
                <BuilderChat
                  threadId={threadId}
                  initialMessages={threadData!.messages}
                  proposals={proposals}
                  deciding={deciding}
                  onApprove={(id) => decide.mutate({ id, approve: true })}
                  onReject={(id) => decide.mutate({ id, approve: false })}
                  onPublish={() => setPublishing(true)}
                  onTurnFinished={() => {
                    void refreshThread();
                    refreshListing();
                  }}
                  empty={{ title: "Ask for a change", description: "Try “Make the assessment 45 minutes” or “Drop the take-home”." }}
                />
              ) : thread.error ? (
                <div className="p-4"><Note tone="danger" title={errorMessage(thread.error)} /></div>
              ) : (
                <div className="p-4" role="status" aria-label="Loading the conversation"><Skeleton className="h-24" /></div>
              )}
            </section>
              </ResizablePanel>
              <ResizableHandle withHandle aria-label="Resize the assistant" />
              <ResizablePanel id="listing" order={2} defaultSize={60} minSize={35}>
            <section aria-label="Listing" className={`flex h-full min-h-0 flex-col ${pane === "editor" ? "" : "max-lg:hidden"}`}>
              <ListingTabs listing={data} pending={pending} hasOa={hasOa} />
            </section>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <div className="grid min-h-0 flex-1">
            <section aria-label="Assistant" className={`flex h-full min-h-0 flex-col lg:border-r ${pane === "assistant" ? "" : "max-lg:hidden"}`}>
              {decide.error ? (
                <div className="px-4 pt-4">
                  <Note tone="warning" title={errorMessage(decide.error)}>
                    {isProblem(decide.error, "version_conflict") ? "Ask again and I'll suggest it against the latest version." : null}
                  </Note>
                </div>
              ) : null}
              {thread.isSuccess ? (
                <BuilderChat
                  threadId={threadId}
                  initialMessages={threadData!.messages}
                  proposals={proposals}
                  deciding={deciding}
                  onApprove={(id) => decide.mutate({ id, approve: true })}
                  onReject={(id) => decide.mutate({ id, approve: false })}
                  onPublish={() => setPublishing(true)}
                  onTurnFinished={() => {
                    void refreshThread();
                    refreshListing();
                  }}
                  empty={{ title: "Ask for a change", description: "Try “Make the assessment 45 minutes” or “Drop the take-home”." }}
                />
              ) : thread.error ? (
                <div className="p-4"><Note tone="danger" title={errorMessage(thread.error)} /></div>
              ) : (
                <div className="p-4" role="status" aria-label="Loading the conversation"><Skeleton className="h-24" /></div>
              )}
            </section>
            <section aria-label="Listing" className={`flex h-full min-h-0 flex-col ${pane === "editor" ? "" : "max-lg:hidden"}`}>
              <ListingTabs listing={data} pending={pending} hasOa={hasOa} />
            </section>
            </div>
          )}
        </div>
      ) : null}
    </ManagerShell>
  );
}
