import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BriefcaseBusiness, Search } from "lucide-react";
import { useState } from "react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { unwrapList } from "@hirevine/web-core";

import { api } from "../api";
import { ListingStatus, ModerateButton } from "../components/moderate";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { shortDate } from "../lib/format";
import { useDebounced } from "../lib/use-debounced";

type Show = "all" | "hidden";

export function ListingsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const query = useDebounced(q);
  const listings = useQuery({
    queryKey: ["listings", query, show],
    // Keep the rows while a new search loads, so an open dialog in a row isn\'t unmounted.
    placeholderData: keepPreviousData,
    queryFn: () =>
      unwrapList(api.GET("/v1/admin/listings", { params: { query: { q: query, ...(show === "hidden" ? { hidden: true } : {}) } } })),
  });
  return (
    <AdminShell title="Listings">
      <Tabs value={show} onValueChange={(v) => setShow(v as Show)} className="gap-6">
        <PageIntro>Hide a listing that breaks the rules. The hiring team is told why, and it can be restored.</PageIntro>
        <div className="flex flex-wrap items-center gap-4">
          <InputGroup className="max-w-md">
            <InputGroupInput aria-label="Search listings" placeholder="Role or company" value={q} onChange={(e) => setQ(e.target.value)} />
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
          </InputGroup>
          <TabsList aria-label="Which listings">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="hidden">Hidden</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value={show} className="flex flex-col gap-6">
          <QueryState isPending={listings.isPending} error={listings.error} label="listings" />
          {listings.data?.length === 0 ? (
            <Nothing icon={BriefcaseBusiness} title={show === "hidden" ? "No hidden listings" : "No listings match"} description="Only published and closed listings can be moderated." />
          ) : null}
          {listings.data?.length ? (
            <Table>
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
                {listings.data.map((l) => (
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
            </Table>
          ) : null}
        </TabsContent>
      </Tabs>
    </AdminShell>
  );
}
