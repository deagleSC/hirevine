import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search, Users } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { AdminShell, PageHeading } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { shortDate } from "../lib/format";
import { unwrap } from "../lib/http";
import { useDebounced } from "../lib/use-debounced";

type User = Schemas["AdminUser"];

const ROLE = { manager: "Manager", candidate: "Candidate", admin: "Admin" } as const;

function StatusAction({ user }: { user: User }) {
  const queryClient = useQueryClient();
  const me = useAuth();
  const change = useMutation({
    mutationFn: (reason: string) =>
      user.status === "active"
        ? unwrap(api.POST("/v1/admin/users/{user_id}/suspend", { params: { path: { user_id: user.id } }, body: { reason } }))
        : unwrap(api.POST("/v1/admin/users/{user_id}/reinstate", { params: { path: { user_id: user.id } }, body: { reason } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
  if (user.role === "admin" || (me.status === "signed-in" && me.user.id === user.id)) return null;
  return user.status === "active" ? (
    <ReasonDialog
      trigger={<Button variant="outline" size="sm">Suspend</Button>}
      title={`Suspend ${user.display_name}?`}
      description="They are signed out everywhere and can't sign in until reinstated. Their listings and applications stay as they are."
      confirmLabel="Suspend account"
      destructive
      onConfirm={(reason) => change.mutateAsync(reason)}
    />
  ) : (
    <ReasonDialog
      trigger={<Button variant="outline" size="sm">Reinstate</Button>}
      title={`Reinstate ${user.display_name}?`}
      description="They can sign in again straight away."
      confirmLabel="Reinstate account"
      onConfirm={(reason) => change.mutateAsync(reason)}
    />
  );
}

export function UsersPage() {
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const users = useQuery({
    queryKey: ["users", query],
    // Keep the rows while a new search loads, so an open dialog in a row isn\'t unmounted.
    placeholderData: keepPreviousData,
    queryFn: () => unwrap(api.GET("/v1/admin/users", { params: { query: { q: query } } })),
  });
  return (
    <AdminShell title="Users">
      <div className="flex flex-col gap-6">
        <PageHeading title="Users" description="Find an account by name or email. Suspending one ends its sessions." />
        <InputGroup className="max-w-md">
          <InputGroupInput aria-label="Search users" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
        </InputGroup>
        <QueryState isPending={users.isPending} error={users.error} label="users" />
        {users.data?.length === 0 ? <Nothing icon={Users} title="No one matches" description="Try part of their email address." /> : null}
        {users.data?.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Workspace</TableHead>
                <TableHead className="hidden sm:table-cell">Joined</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.data.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.display_name}</TableCell>
                  <TableCell className="hidden md:table-cell">{u.email}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{ROLE[u.role]}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={u.status === "active" ? "success" : "warning"}>{u.status === "active" ? "Active" : "Suspended"}</Badge>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {u.workspace_id ? (
                      <Link to="/workspaces/$workspaceId" params={{ workspaceId: u.workspace_id }} className="text-link hover:opacity-80">
                        {u.workspace_name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{shortDate(u.created_at)}</TableCell>
                  <TableCell className="text-right">
                    <StatusAction user={u} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </div>
    </AdminShell>
  );
}
