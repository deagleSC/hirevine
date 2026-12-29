// Contact support for signed-in people: write to Hirevine, see past requests, and read and answer the replies.
// The manager and candidate apps show the same screens inside their own shells.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";

import type { ApiClient, Schemas } from "@hirevine/api-client";
import type { LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { Note } from "@hirevine/ui/blocks/note";
import { SUPPORT_TOPICS, SupportComposer, SupportForm, SupportConversation, SupportStatusBadge, type SupportTopic } from "@hirevine/ui/blocks/support";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Empty, EmptyArt, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";

import { errorMessage } from "./errors";
import { unwrap } from "./http";
import { usePages } from "./pages";

type Detail = Schemas["SupportRequestDetail"];

function Loading({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label={label}>
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}

/** The support page: a new request, and every request so far with where it stands. */
export function SupportScreen({ api, topics, topic, Link, onSent }: {
  api: ApiClient;
  topics: SupportTopic[];
  topic?: SupportTopic;
  Link: LinkComponent;
  /** Sent: open the request. */
  onSent: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const { list: requests, rows, pager } = usePages(["support"], (query) => unwrap(api.GET("/v1/support/requests", { params: { query } })), { pageSize: 10 });
  const send = useMutation({
    mutationFn: (body: Schemas["SupportNewRequest"]) => unwrap(api.POST("/v1/support/requests", { body })),
    onSuccess: (data: Detail) => {
      queryClient.setQueryData(["support", data.id], data);
      void queryClient.invalidateQueries({ queryKey: ["support"], predicate: (q) => q.queryKey[1] !== data.id });
      onSent(data.id);
    },
  });
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="support-new" className="flex max-w-xl flex-col gap-6">
        <div className="flex flex-col gap-1">
          <h2 id="support-new" className="type-section">Submit a request</h2>
          <p className="text-muted-foreground">Our support team reviews every request. Replies appear here and in your notifications.</p>
        </div>
        <SupportForm
          // A link with another topic starts the form again.
          key={topic}
          topics={topics}
          topic={topic}
          error={send.error ? errorMessage(send.error) : null}
          onSubmit={({ topic: about, message }) => send.mutateAsync({ topic: about, message }).then(() => true, () => false)}
        />
      </section>
      <section aria-labelledby="support-past" className="flex min-w-0 flex-col gap-4">
        <h2 id="support-past" className="type-section">Your requests</h2>
        {requests.isPending ? <Loading label="Loading your requests" /> : null}
        {requests.error ? <Note tone="destructive" title="Unable to load your requests">{errorMessage(requests.error)}</Note> : null}
        {rows?.length === 0 ? (
          <Empty>
            <EmptyArt kind="inbox" />
            <EmptyHeader>
              <EmptyTitle>No requests yet</EmptyTitle>
              <EmptyDescription>Your support requests and our replies appear here.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {rows?.length ? (
          <TableCard className="flex-none" foot={<TablePager {...pager} label="Pages of requests" />}>
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/support/${r.id}`}
                  className="flex items-center gap-4 p-4 outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{SUPPORT_TOPICS[r.topic]}</span>
                      <SupportStatusBadge status={r.status} />
                    </span>
                    <span className="truncate text-sm text-muted-foreground">{r.preview}</span>
                    <span className="text-xs text-muted-foreground">
                      {r.reference} · <TimeAgo at={r.updated_at} />
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
          </TableCard>
        ) : null}
      </section>
    </div>
  );
}

const NEXT: Record<Detail["status"], string> = {
  open: "Your request has been received. You will be notified when we reply.",
  answered: "We have replied. If you need further assistance, send a message below.",
  resolved: "This request is resolved. Sending a message below reopens it.",
};

/** One request: where it stands, the conversation, and a box to write again. */
export function SupportRequestScreen({ api, requestId }: { api: ApiClient; requestId: string }) {
  const queryClient = useQueryClient();
  const request = useQuery({
    queryKey: ["support", requestId],
    queryFn: () => unwrap(api.GET("/v1/support/requests/{request_id}", { params: { path: { request_id: requestId } } })),
  });
  const write = useMutation({
    mutationFn: (message: string) =>
      unwrap(api.POST("/v1/support/requests/{request_id}/messages", { params: { path: { request_id: requestId } }, body: { message } })),
    onSuccess: (data) => {
      queryClient.setQueryData(["support", requestId], data);
      void queryClient.invalidateQueries({ queryKey: ["support"], predicate: (q) => q.queryKey[1] !== data.id });
    },
  });
  const r = request.data;
  if (!r) {
    return request.error ? <Note tone="destructive" title={errorMessage(request.error)} /> : <Loading label="Loading the request" />;
  }
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="type-section">{SUPPORT_TOPICS[r.topic]}</h2>
          <SupportStatusBadge status={r.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {r.reference}. {NEXT[r.status]}
        </p>
      </div>
      <SupportConversation
        messages={r.messages.map((m) => ({ ...m, author: m.sender === "you" ? "You" : "Hirevine support", mine: m.sender === "you" }))}
      >
      <SupportComposer
        label={r.status === "open" ? "Add a message" : "Reply"}
        error={write.error ? errorMessage(write.error) : null}
        actions={[{ label: "Send message", onSend: (text) => write.mutateAsync(text).then(() => true, () => false) }]}
      />
      </SupportConversation>
    </div>
  );
}
