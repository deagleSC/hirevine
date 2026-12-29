import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Mail, RotateCcw } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { SUPPORT_TOPICS, SupportComposer, SupportConversation, SupportStatusBadge } from "@hirevine/ui/blocks/support";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { ContactCard, ContactSheet, Fact } from "../components/contact-details";
import { ResetPassword } from "../components/reset-password";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";
import { dateTime } from "../lib/format";
import { SOURCE } from "../lib/support";

type Detail = Schemas["AdminSupportDetail"];

const mailto = (to: string, reference: string, body: string) =>
  `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Your message to Hirevine (${reference})`)}&body=${encodeURIComponent(body)}`;

/** Who wrote, and the account behind it as it is now. */
function Person({ detail: { request: r, account } }: { detail: Detail }) {
  const visitor = r.source === "public";
  return (
    <>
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
          <div className="border-t pt-4">
            <ResetPassword user={account} />
          </div>
        ) : null}
    </>
  );
}

/** One support request: the conversation, a reply or a note, and who wrote. */
export function SupportRequestPage({ requestId }: { requestId: string }) {
  const me = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"reply" | "note">("reply");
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
      fill
      actions={
        d && r ? (
          <>
            <Button variant="outline" size="sm" disabled={status.isPending} onClick={() => status.mutate(r.status === "resolved" ? "open" : "resolved")}>
              {r.status === "resolved" ? <RotateCcw aria-hidden /> : <Check aria-hidden />} {r.status === "resolved" ? "Reopen" : "Resolve"}
            </Button>
            <ContactSheet><Person detail={d} /></ContactSheet>
          </>
        ) : null
      }
    >
      {d && r ? (
        <div className="flex min-h-0 flex-1 gap-5 p-4 md:p-6">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {status.error ? <Note tone="destructive" title={errorMessage(status.error)} /> : null}
            <SupportConversation
              head={
                <>
                  <h2 className="type-section">{SUPPORT_TOPICS[r.topic]}</h2>
                  <SupportStatusBadge ours status={r.status} />
                </>
              }
              messages={d.messages.map((m) => ({
                id: m.id,
                body: m.body,
                created_at: m.created_at,
                author: m.author_kind !== "admin" ? r.name || r.email || "Unknown" : me.status === "signed-in" && m.author_email === me.user.email ? "You" : (m.author_email ?? "Admin"),
                mine: m.author_kind === "admin",
                note: m.kind === "note",
              }))}
            >
              <div className="flex flex-col gap-3">
                <Toggle label="Write" value={tab} onChange={setTab} options={[{ value: "reply", label: "Reply" }, { value: "note", label: "Note" }]} />
                {/* Both stay mounted, so switching doesn't lose what was typed. */}
                <div className={cn("flex flex-col gap-3", tab !== "reply" && "hidden")}>
                {visitor ? (
                  <Note tone="warning" title="Reply to this visitor by email">
                    <p>Visitors do not have an inbox in Hirevine. Write the reply, send it from your email application, then record it here so that other administrators can see it. The address has not been verified: do not share or change account information on the basis of this message alone.</p>
                  </Note>
                ) : null}
                  <SupportComposer
                    label={visitor ? "Reply sent" : "Reply"}
                    hint={visitor ? undefined : `${r.name.split(" ")[0] || "The requester"} is notified. Your name is not shown.`}
                    error={reply.error ? errorMessage(reply.error) : null}
                    actions={[
                      { label: visitor ? "Record reply" : "Send reply", onSend: send(false) },
                      { label: visitor ? "Record and resolve" : "Send and resolve", onSend: send(true) },
                    ]}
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
                </div>
                <div className={cn(tab !== "note" && "hidden")}>
                  <SupportComposer
                    label="Internal note"
                    hint="Not visible to the requester."
                    error={note.error ? errorMessage(note.error) : null}
                    actions={[{ label: "Add note", onSend: (text) => note.mutateAsync(text).then(() => true, () => false) }]}
                  />
                </div>
              </div>
            </SupportConversation>
          </div>
          <ContactCard><Person detail={d} /></ContactCard>
        </div>
      ) : (
        <div className="p-4 md:p-6"><QueryState isPending={request.isPending} error={request.error} label="support request" /></div>
      )}
    </AdminShell>
  );
}
