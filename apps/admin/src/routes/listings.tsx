import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { Toggle } from "@hirevine/ui/blocks/toggle";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";
import { useDebounced, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { ListingStatus, ModerateButton } from "../components/moderate";
import { AdminShell } from "../components/shell";
import { ListCard, Nothing, SearchBox } from "../components/states";
import { shortDate } from "../lib/format";

type Show = "all" | "hidden";

export function ListingsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const query = useDebounced(q);
  const listings = usePages(["listings", query, show], (page) =>
    unwrap(api.GET("/v1/admin/listings", { params: { query: { q: query, ...(show === "hidden" ? { hidden: true } : {}), ...page } } })));
  return (
    <AdminShell
      title="Listings"
      full
      head={{ description: "Hide listings that breach Hirevine's policies. The hiring team is notified of the reason, and the listing can be restored." }}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Toggle label="Filter listings" value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "hidden", label: "Hidden" }]} />
        <SearchBox label="Search listings" placeholder="Role or company" value={q} onChange={setQ} />
      </div>
      <ListCard
        {...listings}
        label="listings"
        empty={<Nothing art={query ? "search" : "inbox"} title={show === "hidden" ? "No hidden listings" : "No matching listings"} description="Only published and closed listings can be moderated." />}
      >
        {(rows) => (
          <>
            <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead className="hidden md:table-cell">Company</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden lg:table-cell">Published</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((l) => (
                  <TableRow
                    key={l.id}
                    className="cursor-pointer"
                    onClick={() => void navigate({ to: "/workspaces/$workspaceId", params: { workspaceId: l.workspace_id } })}
                  >
                    <TableCell className="font-medium">
                      <Link
                        to="/workspaces/$workspaceId"
                        params={{ workspaceId: l.workspace_id }}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      >
                        {l.title || "Untitled listing"}
                      </Link>
                      {l.hidden_reason ? <div className="text-xs font-normal text-muted-foreground">Hidden: {l.hidden_reason}</div> : null}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{l.company}</TableCell>
                    <TableCell>
                      <ListingStatus listing={l} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{l.published_at ? shortDate(l.published_at) : "–"}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      {l.status !== "draft" ? <ModerateButton listing={l} /> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
          </>
        )}
      </ListCard>
    </AdminShell>
  );
}
