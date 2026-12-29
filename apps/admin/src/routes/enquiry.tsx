import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { SupportComposer, SupportThread } from "@hirevine/ui/blocks/support";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { InviteOrganisation } from "../components/invite-organisation";
import { AdminShell } from "../components/shell";
import { QueryState } from "../components/states";
import { ENQUIRY_STATUS } from "../lib/enquiries";
import { dateTime } from "../lib/format";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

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
  return (
    <AdminShell
      title={e?.company ?? "Enquiry"}
      crumbs={[{ title: "Enquiries", href: "/enquiries" }]}
      actions={
        e ? (
          <InviteOrganisation enquiry={e} trigger={<Button size="sm">{e.status === "invited" ? "Send another invitation" : "Invite to Hirevine"}</Button>} />
        ) : null
      }
    >
      <QueryState isPending={enquiry.isPending} error={e ? null : enquiry.error} label="enquiry" />
      {e ? (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex max-w-2xl min-w-0 flex-col gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant={ENQUIRY_STATUS[e.status].variant}>{ENQUIRY_STATUS[e.status].label}</Badge>
              {e.status === "new" ? (
                <Button variant="outline" size="sm" disabled={status.isPending} onClick={() => status.mutate("contacted")}>
                  Mark as contacted
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" disabled={status.isPending} onClick={() => status.mutate(e.status === "closed" ? "new" : "closed")}>
                {e.status === "closed" ? "Reopen" : "Close"}
              </Button>
            </div>
            {status.error ? <Note tone="destructive" title={errorMessage(status.error)} /> : null}
            <SupportThread
              messages={[
                { id: e.id, author: e.name, body: e.message, created_at: e.created_at },
                ...e.notes.map((n) => ({ id: n.id, author: n.author_email ?? "Admin", body: n.body, created_at: n.created_at, mine: true, note: true })),
              ]}
            />
            <SupportComposer
              label="Internal note"
              hint="Record what was discussed or the next step. Visible to Hirevine administrators only."
              error={note.error ? errorMessage(note.error) : null}
              actions={[{ label: "Add note", onSend: (text) => note.mutateAsync(text).then(() => true, () => false) }]}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Contact details</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 text-sm">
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
            </CardContent>
          </Card>
        </div>
      ) : null}
    </AdminShell>
  );
}
