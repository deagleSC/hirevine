import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, CircleCheck, Flag, History, Lock, Plus, Send, Users, Workflow } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Checklist } from "@hirevine/ui/blocks/chat";
import { PipelineCanvas, PipelineStageConfig } from "@hirevine/ui/blocks/pipeline-canvas";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@hirevine/ui/components/resizable";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";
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
import { BuilderChat } from "../components/builder-chat";
import { CloseListingButton } from "../components/close-listing";
import { PublishError, publishChecks, usePublish, type FixTarget } from "../components/listing-checks";
import { ListingDetails } from "../components/listing-details";
import { QuestionPool } from "../components/question-pool";
import { StageFields, tidy } from "../components/stage-fields";
import { dateTime, shortDate } from "../lib/format";
import { isProblem, unwrap } from "../lib/http";
import { justDrafted } from "../lib/just-drafted";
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

function useListing(listingId: string) {
  return useQuery({
    queryKey: ["listing", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
}

function PublishButton({ listing, open, setOpen, onPublished, onFix }: {
  listing: Listing; open: boolean; setOpen: (open: boolean) => void; onPublished: () => void; onFix: (target: FixTarget) => void;
}) {
  const publish = usePublish(listing, () => {
    setOpen(false);
    onPublished();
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
  const blocked = !listing.can_publish;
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
          <Checklist items={publishChecks(listing, (target) => { setOpen(false); onFix(target); })} />
        ) : null}
        <PublishError error={err} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">{blocked ? "Close" : "Cancel"}</Button>
          </DialogClose>
          {listing.can_publish && !isProblem(err, "plan_limit") ? (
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

type PipelineView = {
  pending: Set<NodeType>;
  selected: NodeType | null;
  onSelect: (stage: NodeType | null) => void;
  /** The stage the chat is pointing at. */
  pointed: NodeType | null;
  drawIn: boolean;
};

function PipelinePane({ listing, view }: { listing: Listing; view: PipelineView }) {
  const queryClient = useQueryClient();
  const def = listing.pipeline.definition;
  const { pending, selected, onSelect: setSelected, pointed, drawIn } = view;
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

  const stages = useMemo(() => toStages(def, pending).map((s) => ({ ...s, highlighted: s.id === pointed })), [def, pending, pointed]);
  const missing = MIDDLE_TYPES.filter((t) => !def.nodes.some((n) => n.type === t));
  const dirty = !!draft && !!saved && JSON.stringify(draft) !== saved;
  const removable = !!selected && (MIDDLE_TYPES as readonly string[]).includes(selected);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b px-4 py-2 text-sm">
        <span className="text-muted-foreground">
          Version {listing.current_version}, {def.nodes.length} steps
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
        drawIn={drawIn}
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

type Tab = "pipeline" | "details" | "questions" | "history";
type TabsView = PipelineView & { tab: Tab; onTab: (tab: Tab) => void; focus: { target: FixTarget } | null };

/** The listing's own tabs: the pipeline canvas, the details, the question pool and the version history. */
function ListingTabs({ listing: data, view }: { listing: Listing; view: TabsView }) {
  const hasOa = data.pipeline.definition.nodes.some((n) => n.type === "online_assessment");
  return (
    <Tabs value={!hasOa && view.tab === "questions" ? "pipeline" : view.tab} onValueChange={(t) => view.onTab(t as Tab)} className="flex min-h-0 flex-1 flex-col gap-0">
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
        <PipelinePane listing={data} view={view} />
      </TabsContent>
      <TabsContent value="details" className="flex min-h-0 flex-1 flex-col">
        <ListingDetails listing={data} focus={view.focus} />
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

/** The conversation about a listing, with the changes it suggests. */
function Assistant({ listing, onPoint, onShow, onFix, onPublished, onProposals }: {
  listing: Listing;
  onPoint: (stage: NodeType | null) => void;
  onShow: (stage: NodeType) => void;
  onFix: (target: FixTarget) => void;
  onPublished: () => void;
  /** The stages that changes not decided yet would touch. */
  onProposals: (stages: Set<NodeType>) => void;
}) {
  const queryClient = useQueryClient();
  const listingId = listing.id;
  const thread = useQuery({
    queryKey: ["thread", listingId],
    queryFn: () => unwrap(api.POST("/v1/builder/threads", { body: { listing_id: listingId } })),
    staleTime: Infinity,
    // A reply was being written when the page opened (in another tab, or before a reload): wait for it.
    refetchInterval: (q) => (q.state.data?.busy ? 3000 : false),
  });
  const data = thread.data;
  const proposals = data?.proposals;
  const showProposals = useRef(onProposals);
  showProposals.current = onProposals;
  useEffect(() => {
    showProposals.current(changedTypes((proposals ?? []).filter((p) => p.status === "pending").flatMap((p) => p.diff)));
  }, [proposals]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["listing", listingId] });
    void queryClient.invalidateQueries({ queryKey: ["versions", listingId] });
    return queryClient.invalidateQueries({ queryKey: ["thread", listingId] });
  };
  const decide = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" | "undo" }) => {
      const params = { path: { thread_id: data!.id, proposal_id: id } };
      if (action === "approve") return unwrap(api.POST("/v1/builder/threads/{thread_id}/proposals/{proposal_id}/approve", { params }));
      if (action === "undo") return unwrap(api.POST("/v1/builder/threads/{thread_id}/proposals/{proposal_id}/undo", { params }));
      return unwrap(api.POST("/v1/builder/threads/{thread_id}/proposals/{proposal_id}/reject", { params }));
    },
    onSettled: refresh,
  });

  if (thread.error) return <div className="p-4"><Note tone="danger" title={errorMessage(thread.error)} /></div>;
  if (!data) {
    return (
      <div className="flex flex-col gap-4 p-4" role="status" aria-label="Loading the conversation">
        <Skeleton className="ml-auto h-16 w-3/5" />
        <Skeleton className="h-24 w-4/5" />
      </div>
    );
  }
  return (
    <BuilderChat
      threadId={() => Promise.resolve(data.id)}
      listing={listing}
      initialMessages={data.messages}
      proposals={data.proposals}
      deciding={decide.isPending ? decide.variables.id : null}
      onApprove={(id) => decide.mutate({ id, action: "approve" })}
      onReject={(id) => decide.mutate({ id, action: "reject" })}
      onUndo={(id) => decide.mutate({ id, action: "undo" })}
      onTurnFinished={() => void refresh()}
      onStopped={() => void refresh()}
      onPoint={onPoint}
      onShow={onShow}
      onFix={onFix}
      onPublished={onPublished}
      notice={
        decide.error ? (
          <Note tone="warning" title={errorMessage(decide.error)}>
            {isProblem(decide.error, "version_conflict") ? "Ask again and I'll suggest it against the latest version." : null}
          </Note>
        ) : null
      }
    />
  );
}

/** Why a listing's details and pipeline can't change, once it's out of draft. */
function LockedNote({ listing }: { listing: Listing }) {
  if (listing.status === "closed") {
    return (
      <Note tone="info" title={`Closed${listing.closed_at ? ` ${shortDate(listing.closed_at)}` : ""}`}>
        It's off the job board and takes no more applications. The outcome page has the frozen scores and the messages to
        release.
      </Note>
    );
  }
  if (listing.locked) {
    return (
      <Note tone="info" title="Candidates have applied, so this listing is locked">
        Everyone goes through the pipeline they applied to, so the details and stages can't change now. To hire with a
        different pipeline, start a new listing.
      </Note>
    );
  }
  return (
    <Note tone="info" title="Published listings can't change">
      Candidates apply to the pipeline as it was published. To hire with a different pipeline, start a new listing.
    </Note>
  );
}

export function ListingEditorPage({ listingId }: { listingId: string }) {
  const listing = useListing(listingId);
  const desktop = useDesktop();
  const [justPublished, setJustPublished] = useState(false);
  const [publishing, setPublishing] = useState(false);
  // On phones and tablets the chat fills the screen and the listing opens over it.
  const [preview, setPreview] = useState(false);
  const [tab, setTab] = useState<Tab>("pipeline");
  const [focus, setFocus] = useState<TabsView["focus"]>(null);
  const [selected, setSelected] = useState<NodeType | null>(null);
  const [pointed, setPointed] = useState<NodeType | null>(null);
  const [pending, setPending] = useState<Set<NodeType>>(new Set());
  const [drawIn] = useState(() => justDrafted.has(listingId));
  useEffect(() => void justDrafted.delete(listingId), [listingId]);

  const data = listing.data;
  // Only a draft is changed in chat: once published, the page shows the listing's details on their own.
  const chat = !!data && data.status === "draft" && !data.locked;
  const view: TabsView = {
    tab,
    onTab: (t) => { setTab(t); setFocus(null); },
    focus, pending, selected, onSelect: setSelected, pointed, drawIn,
  };
  const fix = (target: FixTarget) => {
    setTab("details");
    setFocus({ target });
    setPreview(true);
  };
  const assistant = data && chat ? (
    <Assistant
      listing={data}
      onPoint={setPointed}
      onShow={(stage) => { setTab("pipeline"); setSelected(stage); setPreview(true); }}
      onFix={fix}
      onPublished={() => setJustPublished(true)}
      onProposals={setPending}
    />
  ) : null;

  return (
    <ManagerShell
      title={data?.title || "Listing"}
      crumbs={[{ title: "Listings", href: "/" }]}
      fill
      assistant={data && !chat ? listingId : undefined}
      pinActions={!chat}
      actions={data ? <PublishButton listing={data} open={publishing} setOpen={setPublishing} onPublished={() => setJustPublished(true)} onFix={fix} /> : null}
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
          <Skeleton className="h-full flex-[2]" />
          <Skeleton className="h-full flex-[3] max-lg:hidden" />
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
          {!chat ? (
            <>
              <div className="border-b p-2 md:px-4">
                <LockedNote listing={data} />
              </div>
              <section aria-label="Listing" className="flex min-h-0 flex-1 flex-col">
                <ListingTabs listing={data} view={view} />
              </section>
            </>
          ) : desktop ? (
            <ResizablePanelGroup direction="horizontal" autoSaveId="hirevine-listing-editor" className="min-h-0 flex-1">
              <ResizablePanel id="assistant" order={1} defaultSize={40} minSize={25}>
                <section aria-label="Assistant" className="flex h-full min-h-0 flex-col">{assistant}</section>
              </ResizablePanel>
              <ResizableHandle withHandle aria-label="Resize the assistant" />
              <ResizablePanel id="listing" order={2} defaultSize={60} minSize={35}>
                <section aria-label="Listing" className="flex h-full min-h-0 flex-col">
                  <ListingTabs listing={data} view={view} />
                </section>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b px-4 py-2">
                <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                  Version {data.current_version}, {data.pipeline.definition.nodes.length} steps
                </p>
                <Button size="sm" variant="outline" onClick={() => setPreview(true)}>
                  <Workflow aria-hidden /> Pipeline and details
                </Button>
              </div>
              <section aria-label="Assistant" className="flex min-h-0 flex-1 flex-col">{assistant}</section>
              <Sheet open={preview} onOpenChange={setPreview}>
                <SheetContent tall className="flex w-full flex-col gap-0 sm:max-w-2xl" aria-describedby={undefined}>
                  <SheetHeader className="border-b py-3">
                    <SheetTitle>{data.title || "Untitled listing"}</SheetTitle>
                  </SheetHeader>
                  <ListingTabs listing={data} view={view} />
                </SheetContent>
              </Sheet>
            </>
          )}
        </div>
      ) : null}
    </ManagerShell>
  );
}
