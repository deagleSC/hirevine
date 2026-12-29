import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { useState, type ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { SUPPORT_TOPICS, SupportComposer, SupportStatusBadge, SupportThread } from "@hirevine/ui/blocks/support";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { ResetPassword } from "../components/reset-password";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";
import { dateTime } from "../lib/format";
import { SOURCE } from "../lib/support";

type Detail = Schemas["AdminSupportDetail"];

const mailto = (to: string, reference: string, body: string) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Your message to Hirevine (${reference})`)}&body=${encodeURIComponent(body)}`;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Who wrote, and the account behind it as it is now. */
function Person({ detail: { request: r, account } }: { detail: Detail }) {
  const visitor = r.source === "public";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Contact details</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="flex flex-col gap-4 text-sm">
          <Fact label="Name">{account && !visitor ? account.display_name : r.name || "Unknown"}</Fact>
          <Fact label="Email">{account && !visitor ? account.email : r.email || "Unknown"}</Fact>
          <Fact label="From">{SOURCE[r.source]}</Fact>
          <Fact label="Sent">{dateTime(r.created_at)}</Fact>
          {account ? (
            <Fact label={visitor ? "Account with this address" : "Account"}>
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant={account.status === "active" ? "success" : "warning"}>{account.status === "active" ? "Active" : "Suspended"}</Badge>
                {account.workspace_id ? (
                  <Link to="/workspaces/$workspaceId" params={{ workspaceId: account.workspace_id }} className="text-link hover:opacity-80">
                    {account.workspace_name}
                  </Link>
                ) : (
                  <span className="capitalize">{account.role}</span>
                )}
              </span>
            </Fact>
          ) : null}
        </dl>
        {account?.status === "active" ? (
          <div className="mt-4 border-t pt-4">
            <ResetPassword user={account} />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** One support request: the conversation, a reply or a note, and who wrote. */
export function SupportRequestPage({ requestId }: { requestId: string }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("reply");
  const path = { params: { path: { request_id: requestId } } };
  const request = useQuery({
    queryKey: ["support", "request", requestId],
    refetchInterval: 30_000,
    queryFn: () => unwrap(api.GET("/v1/admin/support/requests/{request_id}", path)),
  });
  const onSuccess = (data: Detail) => {
    queryClient.setQueryData(["support", "request", requestId], data);
    void queryClient.invalidateQueries({ queryKey: ["support", "list"] });
    void queryClient.invalidateQueries({ queryKey: ["support", "summary"] });
  };
  const reply = useMutation({
    mutationFn: (body: Schemas["AdminSupportReply"]) => unwrap(api.POST("/v1/admin/support/requests/{request_id}/reply", { ...path, body })),
    onSuccess,
  });
  const note = useMutation({
    mutationFn: (message: string) => unwrap(api.POST("/v1/admin/support/requests/{request_id}/notes", { ...path, body: { message } })),
    onSuccess,
  });
  const status = useMutation({
    mutationFn: (to: "open" | "resolved") => unwrap(api.POST("/v1/admin/support/requests/{request_id}/status", { ...path, body: { status: to } })),
    onSuccess,
  });
  const d = request.data;
  const r = d?.request;
  const visitor = r?.source === "public";
  const send = (resolve: boolean) => (message: string) => reply.mutateAsync({ message, resolve }).then(() => true, () => false);

  return (
    <AdminShell
      title={r ? r.reference : "Support request"}
      crumbs={[{ title: "Support", href: "/support" }]}
      actions={
        r ? (
          <Button variant="outline" size="sm" disabled={status.isPending} onClick={() => status.mutate(r.status === "resolved" ? "open" : "resolved")}>
            {r.status === "resolved" ? "Reopen" : "Resolve"}
          </Button>
        ) : null
      }
    >
      <QueryState isPending={request.isPending} error={d ? null : request.error} label="support request" />
      {d && r ? (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex max-w-2xl min-w-0 flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="type-section">{SUPPORT_TOPICS[r.topic]}</h2>
              <SupportStatusBadge ours status={r.status} />
            </div>
            {status.error ? <Note tone="destructive" title={errorMessage(status.error)} /> : null}
            <SupportThread
              messages={d.messages.map((m) => ({
                id: m.id,
                body: m.body,
                created_at: m.created_at,
                author: m.author_kind === "admin" ? (m.author_email ?? "Admin") : r.name || r.email || "Unknown",
                mine: m.author_kind === "admin",
                note: m.kind === "note",
              }))}
            />
            <Tabs value={tab} onValueChange={setTab} className="gap-4">
              <TabsList>
                <TabsTrigger value="reply">Reply</TabsTrigger>
                <TabsTrigger value="note">Note</TabsTrigger>
              </TabsList>
              {/* Both stay mounted, so switching doesn't lose what was typed. */}
              <TabsContent value="reply" forceMount className="flex flex-col gap-4 data-[state=inactive]:hidden">
                {visitor ? (
                  <Note tone="warning" title="Reply to this visitor by email">
                    <p>Visitors do not have an inbox in Hirevine. Write the reply, send it from your email application, then record it here so that other administrators can see it. The address has not been verified: do not share or change account information on the basis of this message alone.</p>
                  </Note>
                ) : null}
                <SupportComposer
                  label={visitor ? "Reply sent" : "Reply"}
                  hint={visitor ? undefined : "The requester is notified and reads the reply in their application. Your name is not shown."}
                  error={reply.error ? errorMessage(reply.error) : null}
                  actions={
                    visitor
                      ? [
                          { label: "Record reply", onSend: send(false) },
                          { label: "Record and resolve", onSend: send(true) },
                        ]
                      : [
                          { label: "Send reply", onSend: send(false) },
                          { label: "Send and resolve", onSend: send(true) },
                        ]
                  }
                  extra={
                    visitor
                      ? (text) => (
                          <Button asChild variant="ghost" className="max-md:h-11">
                            <a href={mailto(r.email, r.reference, text)}>
                              <Mail aria-hidden /> Open in email application
                            </a>
                          </Button>
                        )
                      : undefined
                  }
                />
              </TabsContent>
              <TabsContent value="note" forceMount className="data-[state=inactive]:hidden">
                <SupportComposer
                  label="Internal note"
                  hint="Not visible to the requester."
                  error={note.error ? errorMessage(note.error) : null}
                  actions={[{ label: "Add note", onSend: (text) => note.mutateAsync(text).then(() => true, () => false) }]}
                />
              </TabsContent>
            </Tabs>
          </div>
          <Person detail={d} />
        </div>
      ) : null}
    </AdminShell>
  );
}
