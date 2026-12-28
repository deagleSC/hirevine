import { Link } from "@tanstack/react-router";

import type { Schemas } from "@hirevine/api-client";
import { Badge } from "@hirevine/ui/components/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";

import { actionLabel, dateTime } from "../lib/format";

type Entry = Schemas["AdminAuditEntry"];

function Target({ e }: { e: Entry }) {
  if (e.target_type === "support_request") {
    return (
      <Link to="/support/$requestId" params={{ requestId: e.target_id }} className="text-link hover:opacity-80">
        {typeof e.detail.reference === "string" ? e.detail.reference : "Support request"}
      </Link>
    );
  }
  if (e.target_type === "enquiry") {
    return (
      <Link to="/enquiries/$enquiryId" params={{ enquiryId: e.target_id }} className="text-link hover:opacity-80">
        Enquiry
      </Link>
    );
  }
  if (e.target_type === "roadmap_card") {
    return (
      <Link to="/engineering/roadmap" className="text-link hover:opacity-80">
        {typeof e.detail.title === "string" ? e.detail.title : "Roadmap card"}
      </Link>
    );
  }
  if (e.target_type === "vendor") {
    return (
      <Link to="/engineering/observability" className="text-link capitalize hover:opacity-80">
        {e.target_id}
      </Link>
    );
  }
  if (e.target_type === "invite" && e.actor_kind === "admin") {
    return (
      <Link to="/invites" className="text-link hover:opacity-80">
        Invitation
      </Link>
    );
  }
  if (e.target_type === "workspace" || (e.workspace_id && (e.target_type !== "user" || e.actor_kind === "manager"))) {
    return (
      <Link to="/workspaces/$workspaceId" params={{ workspaceId: e.workspace_id ?? e.target_id }} className="text-link hover:opacity-80">
        {e.target_type === "workspace" ? "Organisation" : `${e.target_type[0]?.toUpperCase()}${e.target_type.slice(1)}`}
      </Link>
    );
  }
  return <span className="capitalize">{e.target_type}</span>;
}

/** Audit entries, newest first: when, who, what, on which record and why. Read-only. */
export function AuditTable({ items, compact }: { items: Entry[]; compact?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Action</TableHead>
          <TableHead className="hidden md:table-cell">By</TableHead>
          <TableHead className="hidden sm:table-cell">On</TableHead>
          {compact ? null : <TableHead className="hidden lg:table-cell">Reason</TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((e) => (
          <TableRow key={e.id}>
            <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(e.at)}</TableCell>
            <TableCell className="font-medium">{actionLabel(e.action)}</TableCell>
            <TableCell className="hidden md:table-cell">
              {e.actor_kind === "system" ? <Badge variant="secondary">System</Badge> : (e.actor_email ?? (e.actor_kind === "manager" ? "Hiring team" : "Admin"))}
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <Target e={e} />
            </TableCell>
            {compact ? null : <TableCell className="hidden max-w-sm truncate lg:table-cell" title={e.reason}>{e.reason}</TableCell>}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
