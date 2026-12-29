import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { SupportComposer, SupportConversation } from "@hirevine/ui/blocks/support";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { ContactCard, ContactSheet, Fact } from "../components/contact-details";
import { InviteOrganisation } from "../components/invite-organisation";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";
import { ENQUIRY_STATUS } from "../lib/enquiries";
import { dateTime } from "../lib/format";

/** One enquiry: what they wrote, our notes, where it stands, and the invite that brings them on. */
export function EnquiryPage({ enquiryId }: { enquiryId: string }) {
  const queryClient = useQueryClient();
  const path = { params: { path: { enquiry_id: enquiryId } } };
  const key = ["enquiries", "one", enquiryId];
  const enquiry = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET("/v1/admin/enquiries/{enquiry_id}", path)) });
  const onSuccess = (data: Schemas["AdminEnquiryDetail"]) => {
    queryClient.setQueryData(key, data);
    void queryClient.invalidateQueries({ queryKey: ["enquiries", "list"] });
    void queryClient.invalidateQueries({ queryKey: ["enquiries", "summary"] });
  };
  const status = useMutation({
    mutationFn: (to: Schemas["AdminEnquirySetStatus"]["status"]) => unwrap(api.POST("/v1/admin/enquiries/{enquiry_id}/status", { ...path, body: { status: to } })),
    onSuccess,
  });
  const note = useMutation({
    mutationFn: (message: string) => unwrap(api.POST("/v1/admin/enquiries/{enquiry_id}/notes", { ...path, body: { message } })),
    onSuccess,
  });
  const e = enquiry.data;
  const contact = e ? (
    <>
      <dl className="flex flex-col gap-4">
        <Fact label="Name">{e.name}</Fact>
        <Fact label="Work email">{e.email}</Fact>
        <Fact label="Company">{e.company}</Fact>
        <Fact label="Team size">{e.team_size} people</Fact>
        <Fact label="Sent">{dateTime(e.created_at)}</Fact>
      </dl>
      <Button asChild variant="outline">
        <a href={`mailto:${encodeURIComponent(e.email)}?subject=${encodeURIComponent("Hirevine for " + e.company)}`}>
          <Mail aria-hidden /> Send an email
        </a>
      </Button>
      <p className="text-muted-foreground">These details have not been verified.</p>
    </>
  ) : null;
  return (
    <AdminShell
      title={e?.company ?? "Enquiry"}
      crumbs={[{ title: "Enquiries", href: "/enquiries" }]}
      fill
      actions={
        e ? (
          <>
            <Button variant="ghost" size="sm" disabled={status.isPending} onClick={() => status.mutate(e.status === "closed" ? "new" : "closed")}>
              {e.status === "closed" ? "Reopen" : "Close"}
            </Button>
            <InviteOrganisation enquiry={e} trigger={<Button size="sm">{e.status === "invited" ? "Invite again" : "Invite"}<span className="max-sm:sr-only">{e.status === "invited" ? "" : " to Hirevine"}</span></Button>} />
            <ContactSheet>{contact}</ContactSheet>
          </>
        ) : null
      }
    >
      {e ? (
        <div className="flex min-h-0 flex-1 gap-5 p-4 md:p-6">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {status.error ? <Note tone="destructive" title={errorMessage(status.error)} /> : null}
            <SupportConversation
              head={
                <>
                  <h2 className="type-section">{e.company}</h2>
                  <Badge variant={ENQUIRY_STATUS[e.status].variant}>{ENQUIRY_STATUS[e.status].label}</Badge>
                  {e.status === "new" ? (
                    <Button variant="outline" size="sm" className="ml-auto" disabled={status.isPending} onClick={() => status.mutate("contacted")}>
                      Mark as contacted
                    </Button>
                  ) : null}
                </>
              }
              messages={[
                { id: e.id, author: e.name, body: e.message, created_at: e.created_at },
                ...e.notes.map((n) => ({ id: n.id, author: n.author_email ?? "Admin", body: n.body, created_at: n.created_at, mine: true, note: true })),
              ]}
            >
              <SupportComposer
                label="Internal note"
                hint="What was discussed, or the next step. Visible to Hirevine administrators only."
                error={note.error ? errorMessage(note.error) : null}
                actions={[{ label: "Add note", onSend: (text) => note.mutateAsync(text).then(() => true, () => false) }]}
              />
            </SupportConversation>
          </div>
          <ContactCard>{contact}</ContactCard>
        </div>
      ) : (
        <div className="p-4 md:p-6"><QueryState isPending={enquiry.isPending} error={enquiry.error} label="enquiry" /></div>
      )}
    </AdminShell>
  );
}
