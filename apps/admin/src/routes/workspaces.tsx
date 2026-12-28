import { Link, useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useState } from "react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { UsageMeter } from "@hirevine/ui/blocks/stat-card";
import { unwrap } from "@hirevine/web-core";
import { ShowMore, useDebounced, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { inr, shortDate } from "../lib/format";

export function WorkspacesPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const query = useDebounced(q);
  const { list, rows } = usePages(
    ["workspaces", query],
    (page) => unwrap(api.GET("/v1/admin/workspaces", { params: { query: { q: query, ...page } } })),
    { keepPrevious: true },
  );
  return (
    <AdminShell title="Organisations">
      <div className="flex flex-col gap-6">
        <PageIntro>Plan usage for each organisation: listings, applicant limit and AI spend today.</PageIntro>
        <InputGroup className="max-w-md">
          <InputGroupInput aria-label="Search organisations" placeholder="Name or a member's email address" value={q} onChange={(e) => setQ(e.target.value)} />
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
        </InputGroup>
        <QueryState isPending={list.isPending} error={list.error} label="organisations" />
        {rows?.length === 0 ? <Nothing title="No matching organisations" description="Search by organisation name or a member's email address." /> : null}
        {rows?.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Organisation</TableHead>
                <TableHead className="hidden md:table-cell">Admin</TableHead>
                <TableHead className="w-48">Listings</TableHead>
                <TableHead className="hidden sm:table-cell">Applicant limit</TableHead>
                <TableHead className="hidden lg:table-cell">AI today</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => (
                <TableRow
                  key={w.id}
                  className="cursor-pointer"
                  onClick={() => void navigate({ to: "/workspaces/$workspaceId", params: { workspaceId: w.id } })}
                >
                  <TableCell className="font-medium">
                    <Link
                      to="/workspaces/$workspaceId"
                      params={{ workspaceId: w.id }}
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      {w.name}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div>{w.admin_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {w.admin_email}
                      {w.people > 1 ? ` and ${w.people - 1} more` : ""}
                    </div>
                  </TableCell>
                  <TableCell>
                    {w.listings_quota !== null && w.listings_quota !== undefined ? (
                      <UsageMeter meter={{ used: w.listings_used ?? 0, limit: w.listings_quota, unit: "listings" }} />
                    ) : (
                      <span className="text-muted-foreground">Not available</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden tabular-nums sm:table-cell">{w.applicant_cap ?? "–"}</TableCell>
                  <TableCell className="hidden tabular-nums lg:table-cell">{inr(w.ai_spent_today_inr)}</TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{shortDate(w.created_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        <ShowMore list={list} />
      </div>
    </AdminShell>
  );
}
