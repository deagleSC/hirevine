import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, UserPlus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { LinkDialog, type OneTimeLink } from "@hirevine/ui/blocks/link-dialog";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@hirevine/ui/components/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@hirevine/ui/components/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { ApiError, errorMessage, unwrap } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api, auth } from "../api";
import { APP_URLS } from "../env";
import { dateTime, shortDate } from "../lib/format";
import { ManagerShell } from "./shell";

type Member = Schemas["TeamMember"];
type Invite = Schemas["TeamInvite"];
type Role = Member["role"];

const ROLES: Record<Role, { label: string; can: string }> = {
  member: { label: "Member", can: "Creates listings, reviews candidates and makes decisions." },
  admin: { label: "Admin", can: "Has all member permissions, and manages the team and organisation details." },
};

/** What the server said, with how to put it right when it said that too. */
const problem = (err: unknown) => [errorMessage(err), err instanceof ApiError ? err.detail : ""].filter(Boolean).join(". ");

/** A small form in a dialog. It stays open with the reason when the server refuses. */
function ActionDialog({ open, title, description, action, destructive, disabled, onClose, onConfirm, children }: {
  open: boolean;
  title: string;
  description: string;
  action: string;
  destructive?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<unknown>;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setError(null);
    onClose();
  };
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      close();
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? undefined : close())}>
      <DialogContent>
        <form className="flex flex-col gap-6" onSubmit={(e) => {
            e.preventDefault();
            if (!destructive) void submit();
          }}>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
          {error ? <Note tone="destructive" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              {children ? "Cancel" : "Keep invitation"}
            </Button>
            {destructive ? (
              <HoldButton action={action} onConfirm={() => void submit()} busy={busy} disabled={disabled} />
            ) : (
              <Button type="submit" disabled={busy || disabled}>
                {busy ? <Spinner /> : null}
                {action}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Made = { link: OneTimeLink; title: string; description: string; hint: string };

function InviteDialog({ open, organisation, onClose, onMade }: { open: boolean; organisation: string; onClose: () => void; onMade: (m: Made) => void }) {
  const id = useId();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");
  const invite = async () => {
    const { invite: i, code } = await unwrap(api.POST("/v1/identity/team/invites", { body: { email: email.trim(), role } }));
    void queryClient.invalidateQueries({ queryKey: ["team"] });
    const url = `${APP_URLS.manager}/sign-up#${code}`;
    const until = dateTime(i.expires_at);
    onMade({
      link: {
        url,
        email: i.email,
        subject: `Join ${organisation} on Hirevine`,
        body: `Hello,\n\nYou have been invited to join ${organisation}'s hiring team on Hirevine:\n${url}\n\nPlease sign up with this email address. The link can be used once and expires on ${until}.`,
      },
      title: "Send this invitation",
      description: "Hirevine does not send this email automatically. Copy the link, or open a draft in your email application.",
      hint: `This link is shown only once. It can be used once and expires on ${until}. If it is lost, send a new invitation, which replaces it.`,
    });
    setEmail("");
    setRole("member");
  };
  return (
    <ActionDialog
      open={open}
      title="Invite member"
      description={`The new member joins ${organisation} and has access to all of its listings and candidates.`}
      action="Generate link"
      disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
      onClose={onClose}
      onConfirm={invite}
    >
      <Field>
        <FieldLabel htmlFor={`${id}-email`}>Work email</FieldLabel>
        <Input id={`${id}-email`} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        <FieldDescription>The link can only be used with this address.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-role`}>Role</FieldLabel>
        <Select value={role} onValueChange={(v) => setRole(v as Role)}>
          <SelectTrigger id={`${id}-role`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="member">{ROLES.member.label}</SelectItem>
            <SelectItem value="admin">{ROLES.admin.label}</SelectItem>
          </SelectContent>
        </Select>
        <FieldDescription>{ROLES[role].can}</FieldDescription>
      </Field>
    </ActionDialog>
  );
}

function RenameDialog({ open, name, onClose }: { open: boolean; name: string; onClose: () => void }) {
  const id = useId();
  const [value, setValue] = useState(name);
  return (
    <ActionDialog
      open={open}
      title="Rename organisation"
      description="Shown to candidates on listings published from now on."
      action="Save name"
      disabled={!value.trim() || value.trim() === name}
      onClose={onClose}
      onConfirm={async () => {
        await unwrap(api.PATCH("/v1/identity/workspace", { body: { name: value.trim() } }));
        await auth.refresh(); // the sidebar and the listings page show the name
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>Organisation name</FieldLabel>
        <Input id={id} autoComplete="organization" maxLength={120} value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
    </ActionDialog>
  );
}

type Asking = { what: "role" | "password" | "remove"; member: Member } | null;

function MemberDialog({ asking, onClose, onMade }: { asking: Asking; onClose: () => void; onMade: (m: Made) => void }) {
  const queryClient = useQueryClient();
  if (!asking) return null;
  const { what, member } = asking;
  const path = { params: { path: { user_id: member.id } } };
  const changed = async (call: Promise<{ error?: unknown; response: Response }>) => {
    await unwrap(call.then((r) => ({ ...r, data: r.response.ok ? true : undefined })));
    await queryClient.invalidateQueries({ queryKey: ["team"] });
  };
  if (what === "role") {
    const to: Role = member.role === "admin" ? "member" : "admin";
    return (
      <ActionDialog
        open
        title={`Change ${member.display_name}'s role to ${to === "admin" ? "admin" : "member"}?`}
        description={to === "admin" ? "Admins can invite and remove members, change roles and rename the organisation." : "The member retains access to listings and candidates but can no longer manage the team."}
        action={to === "admin" ? "Change to admin" : "Change to member"}
        onClose={onClose}
        onConfirm={() => changed(api.PATCH("/v1/identity/team/members/{user_id}", { ...path, body: { role: to } }))}
      />
    );
  }
  if (what === "remove") {
    return (
      <ActionDialog
        open
        destructive
        title={`Remove ${member.display_name}?`}
        description="The member is signed out and loses access within 15 minutes. Their listings, notes and decisions remain with your organisation."
        action="Remove"
        onClose={onClose}
        onConfirm={() => changed(api.DELETE("/v1/identity/team/members/{user_id}", path))}
      />
    );
  }
  return (
    <ActionDialog
      open
      title={`Reset ${member.display_name}'s password?`}
      description="Generates a link for you to send to the member, who then sets a new password. The current password remains valid until then."
      action="Generate link"
      onClose={onClose}
      onConfirm={async () => {
        const made = await unwrap(api.POST("/v1/identity/team/members/{user_id}/password-reset", path));
        const url = `${APP_URLS.manager}/reset-password#${made.token}`;
        const until = dateTime(made.expires_at);
        onMade({
          link: {
            url,
            email: made.email,
            subject: "Set a new Hirevine password",
            body: `Hello ${member.display_name},\n\nUse this link to set a new Hirevine password:\n${url}\n\nThe link can be used once and expires on ${until}.`,
          },
          title: "Send this link to the account owner",
          description: `Send it only to ${made.email}. Anyone who opens it can take control of the account.`,
          hint: `This link is shown only once. It can be used once and expires on ${until}. Generating a new link replaces it.`,
        });
      }}
    />
  );
}

function CancelInvite({ invite }: { invite: Invite }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api.POST("/v1/identity/team/invites/{invite_id}/cancel", { params: { path: { invite_id: invite.id } } }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["team"] }),
  });
  return (
    <Button variant="outline" size="sm" className="max-md:h-11" disabled={cancel.isPending} aria-label={`Cancel the invitation for ${invite.email}`} onClick={() => cancel.mutate()}>
      Cancel
    </Button>
  );
}

/** The organisation's people: who is in it, what they may do, and who has been invited. Its admins only. */
export function TeamPage() {
  const state = useAuth();
  const [inviting, setInviting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [asking, setAsking] = useState<Asking>(null);
  const [made, setMade] = useState<Made | null>(null);
  const team = useQuery({
    queryKey: ["team"],
    queryFn: () => unwrap(api.GET("/v1/identity/team")),
    retry: (n, err) => !(err instanceof ApiError && err.status < 500) && n < 2,
  });
  if (state.status !== "signed-in") return null;
  const { user } = state;
  const organisation = user.workspace?.name ?? "your organisation";
  return (
    <ManagerShell
      title="Team"
      actions={
        team.data ? (
          <Button size="sm" onClick={() => setInviting(true)}>
            <UserPlus aria-hidden /> Invite member
          </Button>
        ) : null
      }
    >
      <div className="flex flex-col gap-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="text-muted-foreground">All members of {organisation} have access to the same listings and candidates.</p>
          {team.data ? (
            <Button variant="outline" size="sm" className="max-md:h-11" onClick={() => setRenaming(true)}>
              Rename organisation
            </Button>
          ) : null}
        </div>
        {team.error ? <Note tone="destructive" title={errorMessage(team.error)}>{team.error instanceof ApiError && team.error.detail ? <p>{team.error.detail}</p> : null}</Note> : null}
        {team.isPending ? (
          <div className="flex flex-col gap-2" role="status" aria-label="Loading your team">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : null}
        {team.data ? (
          <section className="flex flex-col gap-3" aria-labelledby="people">
            <h2 id="people" className="type-section">Members</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden md:table-cell">Joined</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.data.members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="max-w-40 sm:max-w-80">
                      <div className="truncate font-medium">
                        {m.display_name}
                        {m.id === user.id ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                      </div>
                      <div className="truncate text-xs text-muted-foreground" title={m.email}>{m.email}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={m.role === "admin" ? "info" : "outline"}>{ROLES[m.role].label}</Badge>
                        {m.status === "disabled" ? <Badge variant="warning">Suspended by Hirevine</Badge> : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{shortDate(m.joined_at)}</TableCell>
                    <TableCell className="text-right">
                      {m.id === user.id ? null : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="max-md:size-11" aria-label={`Actions for ${m.display_name}`}>
                              <MoreHorizontal aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setAsking({ what: "role", member: m })}>
                              {m.role === "admin" ? "Change to member" : "Change to admin"}
                            </DropdownMenuItem>
                            {m.status === "active" ? (
                              <DropdownMenuItem onSelect={() => setAsking({ what: "password", member: m })}>Reset password</DropdownMenuItem>
                            ) : null}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setAsking({ what: "remove", member: m })}>
                              Remove
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        ) : null}
        {team.data?.invites.length ? (
          <section className="flex flex-col gap-3" aria-labelledby="invited">
            <h2 id="invited" className="type-section">Invited</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden sm:table-cell">Expires</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {team.data.invites.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="max-w-40 truncate font-medium sm:max-w-80" title={i.email}>{i.email}</TableCell>
                    <TableCell>
                      <Badge variant={i.role === "admin" ? "info" : "outline"}>{ROLES[i.role].label}</Badge>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground sm:table-cell">
                      {i.status === "expired" ? <Badge variant="warning">Expired</Badge> : shortDate(i.expires_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <CancelInvite invite={i} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        ) : null}
      </div>
      <InviteDialog open={inviting} organisation={organisation} onClose={() => setInviting(false)} onMade={setMade} />
      <RenameDialog key={organisation} open={renaming} name={organisation} onClose={() => setRenaming(false)} />
      <MemberDialog key={asking ? `${asking.what}-${asking.member.id}` : "none"} asking={asking} onClose={() => setAsking(null)} onMade={setMade} />
      <LinkDialog link={made?.link ?? null} title={made?.title ?? ""} description={made?.description ?? ""} hint={made?.hint ?? ""} onClose={() => setMade(null)} />
    </ManagerShell>
  );
}
