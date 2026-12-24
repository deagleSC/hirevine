import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Ticket } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { LinkDialog, type OneTimeLink } from "@hirevine/ui/blocks/link-dialog";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { APP_URLS } from "../env";
import { dateTime, shortDate } from "../lib/format";
import { unwrap } from "../lib/http";

type Invite = Schemas["AdminInvite"];

const STATUS: Record<Invite["status"], { label: string; variant: "info" | "success" | "secondary" | "warning" }> = {
  open: { label: "Waiting", variant: "info" },
  redeemed: { label: "Used", variant: "success" },
  revoked: { label: "Cancelled", variant: "secondary" },
  expired: { label: "Expired", variant: "warning" },
};
const DAYS = ["7", "14", "30"];
const count = (n: number) => (n === 1 ? "1 listing" : `${n} listings`);

function NewInvite() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [listings, setListings] = useState("3");
  const [days, setDays] = useState("14");
  const [made, setMade] = useState<{ link: OneTimeLink; until: string } | null>(null);
  const create = useMutation({
    mutationFn: (reason: string) =>
      unwrap(api.POST("/v1/admin/invites", { body: { email: email.trim(), listings: Number(listings), expires_in_days: Number(days), reason } })),
    onSuccess: ({ invite, code }) => {
      const url = `${APP_URLS.manager}/invite#${code}`;
      const until = dateTime(invite.expires_at);
      const body = `Hi,\n\nHere is your invite to Hirevine, with ${count(invite.listings)} on top of the free plan's:\n${url}\n\nSign up with this email address. The link works once, until ${until}.`;
      setMade({ until, link: { url, email: invite.email, subject: "Your invite to Hirevine", body } });
      setEmail("");
      void queryClient.invalidateQueries({ queryKey: ["invites"] });
    },
  });
  const n = Number(listings);
  const ok = /^\S+@\S+\.\S+$/.test(email.trim()) && Number.isInteger(n) && n >= 1 && n <= 50;
  return (
    <>
      <ReasonDialog
        trigger={<Button size="sm">New invite</Button>}
        title="Invite a hiring team"
        description="Makes a link that adds listings to one person's workspace, on top of the free plan's. You send it to them."
        confirmLabel="Make the link"
        disabled={!ok}
        onConfirm={(reason) => create.mutateAsync(reason)}
      >
        <Field>
          <FieldLabel htmlFor="invite-email">Email</FieldLabel>
          <Input id="invite-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          <FieldDescription>Only an account with this address can use the link.</FieldDescription>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor="invite-listings">Listings</FieldLabel>
            <Input id="invite-listings" type="number" inputMode="numeric" min={1} max={50} value={listings} onChange={(e) => setListings(e.target.value)} />
            <FieldDescription>Between 1 and 50.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="invite-days">Works for</FieldLabel>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger id="invite-days" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAYS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d} days
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </ReasonDialog>
      <LinkDialog
        link={made?.link ?? null}
        title="Send this invite"
        description="Hirevine doesn't email it for you yet. Copy the link, or open a message in your email app."
        hint={`Shown only now. It works once, until ${made?.until ?? ""}. If it gets lost, cancel the invite and make another.`}
        onClose={() => setMade(null)}
      />
    </>
  );
}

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
      description="Its link stops working straight away. Nothing is taken from anyone's workspace."
      confirmLabel="Cancel invite"
      destructive
      onConfirm={(reason) => cancel.mutateAsync(reason)}
    />
  );
}

/** Invite links: a number of listings for one email address, and whether they were used. */
export function InvitesPage() {
  const invites = useQuery({ queryKey: ["invites"], queryFn: () => unwrap(api.GET("/v1/admin/invites")) });
  return (
    <AdminShell title="Invites" actions={<NewInvite />}>
      <div className="flex flex-col gap-6">
        <PageIntro>Bring a hiring team on with extra listings. Each link is for one address and works once.</PageIntro>
        <QueryState isPending={invites.isPending} error={invites.error} label="invites" />
        {invites.data?.length === 0 ? <Nothing icon={Ticket} title="No invites yet" description="Make one, then send its link to the person." /> : null}
        {invites.data?.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Listings</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Until</TableHead>
                <TableHead className="hidden lg:table-cell">Reason</TableHead>
                <TableHead className="hidden sm:table-cell">Made</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invites.data.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-28 truncate font-medium sm:max-w-xs" title={i.email}>
                    {i.workspace_id ? (
                      <Link to="/workspaces/$workspaceId" params={{ workspaceId: i.workspace_id }} className="text-link hover:opacity-80">
                        {i.email}
                      </Link>
                    ) : (
                      i.email
                    )}
                  </TableCell>
                  <TableCell className="tabular-nums">{i.listings}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS[i.status].variant}>{STATUS[i.status].label}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{i.status === "open" ? shortDate(i.expires_at) : "–"}</TableCell>
                  <TableCell className="hidden max-w-xs truncate lg:table-cell" title={i.reason}>{i.reason}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{shortDate(i.created_at)}</TableCell>
                  <TableCell className="text-right">{i.status === "open" ? <Cancel invite={i} /> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>
    </AdminShell>
  );
}
