import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Inbox, Search } from "lucide-react";
import { useState } from "react";

import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { ENQUIRY_STATUS, type EnquiryStatus } from "../lib/enquiries";
import { useDebounced } from "@hirevine/web-core/pages";

export type EnquiryFilter = EnquiryStatus | "all";

const FILTERS: EnquiryFilter[] = ["new", "contacted", "invited", "closed", "all"];

/** Hiring teams who asked to come on board, from the form on the public site. Support has its own inbox. */
export function EnquiriesPage({ show, onShow }: { show: EnquiryFilter; onShow: (f: EnquiryFilter) => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const list = useInfiniteQuery({
    queryKey: ["enquiries", "list", show, search],
    initialPageParam: undefined as string | undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/admin/enquiries", {
          params: { query: { q: search, ...(show !== "all" ? { status: show } : {}), ...(pageParam ? { cursor: pageParam } : {}) } },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <AdminShell title="Enquiries">
      <div className="flex flex-col gap-6">
        <PageIntro>Hiring teams who asked to use Hirevine, from the form on the public site. Newest first.</PageIntro>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Button key={f} size="sm" variant={show === f ? "selected" : "outline"} aria-pressed={show === f} onClick={() => onShow(f)}>
                {f === "all" ? "All" : ENQUIRY_STATUS[f].label}
              </Button>
            ))}
          </div>
          <InputGroup className="max-w-xs">
            <InputGroupInput aria-label="Search enquiries" placeholder="Company, name or email" value={q} onChange={(e) => setQ(e.target.value)} />
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
          </InputGroup>
        </div>
        <QueryState isPending={list.isPending} error={list.error} label="enquiries" />
        {list.isSuccess && !items.length ? (
          <Nothing
            icon={Inbox}
            title={search ? "No enquiries match" : show === "new" ? "No new enquiries" : "No enquiries here yet"}
            description={search ? "Try another name or address." : "New ones show up here and are counted beside Enquiries in the sidebar."}
          />
        ) : null}
        {items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead className="hidden md:table-cell">From</TableHead>
                <TableHead className="hidden lg:table-cell">Team size</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Sent</TableHead>
                <TableHead>
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((e) => (
                <TableRow key={e.id} className="cursor-pointer" onClick={() => void navigate({ to: "/enquiries/$enquiryId", params: { enquiryId: e.id } })}>
                  <TableCell className="w-1/2 max-w-0">
                    <Link
                      to="/enquiries/$enquiryId"
                      params={{ enquiryId: e.id }}
                      onClick={(ev) => ev.stopPropagation()}
                      className="block truncate rounded-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      {e.company}
                    </Link>
                    <div className="truncate text-xs text-muted-foreground">{e.message}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div>{e.name}</div>
                    <div className="text-xs text-muted-foreground">{e.email}</div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{e.team_size}</TableCell>
                  <TableCell>
                    <Badge variant={ENQUIRY_STATUS[e.status].variant}>{ENQUIRY_STATUS[e.status].label}</Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                    <TimeAgo at={e.created_at} />
                  </TableCell>
                  <TableCell className="w-8">
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {list.hasNextPage ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
              Show more
            </Button>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
