import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Ticket } from "lucide-react";

import type { Schemas } from "@hirevine/api-client";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap, unwrapPage } from "@hirevine/web-core";
import { ShowMore, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { InviteOrganisation } from "../components/invite-organisation";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { shortDate } from "../lib/format";

type Invite = Schemas["AdminInvite"];

const STATUS: Record<Invite["status"], { label: string; variant: "info" | "success" | "secondary" | "warning" }> = {
  open: { label: "Waiting", variant: "info" },
  accepted: { label: "Joined", variant: "success" },
  cancelled: { label: "Cancelled", variant: "secondary" },
  expired: { label: "Expired", variant: "warning" },
};

function Cancel({ invite }: { invite: Invite }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: (reason: string) => unwrap(api.POST("/v1/admin/invites/{invite_id}/cancel", { params: { path: { invite_id: invite.id } }, body: { reason } })),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["invites"] }),
  });
  return (
    <ReasonDialog
      trigger={<Button variant="outline" size="sm" aria-label={`Cancel the invite for ${invite.email}`}>Cancel</Button>}
      title={`Cancel the invite for ${invite.email}?`}
      description="Its link stops working straight away."
      confirmLabel="Cancel invite"
      destructive
      onConfirm={(reason) => cancel.mutateAsync(reason)}
    />
  );
}

/** Invites to start an organisation, and whether they were used. An organisation's own invites are its admins'. */
export function InvitesPage() {
  const { list: invites, rows } = usePages(["invites"], (query) => unwrapPage(api.GET("/v1/admin/invites", { params: { query } })));
  return (
    <AdminShell title="Invites" actions={<InviteOrganisation trigger={<Button size="sm">Invite an organisation</Button>} />}>
      <div className="flex flex-col gap-6">
        <PageIntro>Each link starts an organisation and makes one person its first admin. They invite the rest of their team.</PageIntro>
        <QueryState isPending={invites.isPending} error={invites.error} label="invites" />
        {rows?.length === 0 ? <Nothing icon={Ticket} title="No invites yet" description="Make one, then send its link to the person." /> : null}
        {rows?.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organisation</TableHead>
                <TableHead>Listings</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Until</TableHead>
                <TableHead className="hidden sm:table-cell">Made</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-36 sm:max-w-xs">
                    <div className="truncate font-medium">
                      {i.workspace_id ? (
                        <Link to="/workspaces/$workspaceId" params={{ workspaceId: i.workspace_id }} className="text-link hover:opacity-80">
                          {i.organisation}
                        </Link>
                      ) : (
                        i.organisation
                      )}
                    </div>
                    <div className="truncate text-xs text-muted-foreground" title={i.email}>{i.email}</div>
                  </TableCell>
                  <TableCell className="tabular-nums">{i.listings}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[i.status].variant}>{STATUS[i.status].label}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{i.status === "open" ? shortDate(i.expires_at) : "–"}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{shortDate(i.created_at)}</TableCell>
                  <TableCell className="text-right">{i.status === "open" ? <Cancel invite={i} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        <ShowMore list={invites} />
      </div>
    </AdminShell>
  );
}
