import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, LifeBuoy, Search } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { SUPPORT_TOPICS, SupportStatusBadge, type SupportStatus } from "@hirevine/ui/blocks/support";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { SOURCE } from "../lib/support";
import { useDebounced } from "@hirevine/web-core/pages";

type Source = Schemas["AdminSupportRequest"]["source"];
export type SupportFilter = SupportStatus | "all";

const FILTERS: [SupportFilter, string][] = [
  ["open", "Open"],
  ["answered", "Answered"],
  ["resolved", "Resolved"],
  ["all", "All"],
];

/** The support inbox. Open requests come first, longest wait at the top. */
export function SupportPage({ show, onShow }: { show: SupportFilter; onShow: (f: SupportFilter) => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<Source | "all">("all");
  const search = useDebounced(q);
  const inbox = useInfiniteQuery({
    queryKey: ["support", "list", show, source, search],
    initialPageParam: undefined as string | undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET("/v1/admin/support/requests", {
          params: {
            query: {
              q: search,
              ...(show !== "all" ? { status: show } : {}),
              ...(source !== "all" ? { source } : {}),
              ...(pageParam ? { cursor: pageParam } : {}),
            },
          },
        }),
      ),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = inbox.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = !!search || source !== "all";
  return (
    <AdminShell title="Support">
      <div className="flex flex-col gap-6">
        <PageIntro>Messages from hiring teams, candidates and visitors to the site. Open ones wait on us, longest wait first.</PageIntro>
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {FILTERS.map(([value, label]) => (
              <Button key={value} size="sm" variant={show === value ? "selected" : "outline"} aria-pressed={show === value} onClick={() => onShow(value)}>
                {label}
              </Button>
            ))}
          </div>
          <Select value={source} onValueChange={(v) => setSource(v as Source | "all")}>
            <SelectTrigger className="w-44" aria-label="From">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">From anyone</SelectItem>
              {Object.entries(SOURCE).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <InputGroup className="max-w-xs">
            <InputGroupInput aria-label="Search support" placeholder="Name, email or HV-1001" value={q} onChange={(e) => setQ(e.target.value)} />
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
          </InputGroup>
        </div>
        <QueryState isPending={inbox.isPending} error={inbox.error} label="support requests" />
        {inbox.isSuccess && !items.length ? (
          <Nothing
            icon={LifeBuoy}
            title={filtered ? "No requests match" : show === "open" ? "Nothing is waiting" : "No requests here yet"}
            description={filtered ? "Try another name, address or reference." : "New messages show up here and are counted beside Support in the sidebar."}
          />
        ) : null}
        {items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Request</TableHead>
                <TableHead className="hidden md:table-cell">From</TableHead>
                <TableHead className="hidden lg:table-cell">Topic</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">{show === "open" ? "Waiting since" : "Last activity"}</TableHead>
                <TableHead>
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => void navigate({ to: "/support/$requestId", params: { requestId: r.id } })}>
                  <TableCell className="max-w-0 w-1/2">
                    <Link
                      to="/support/$requestId"
                      params={{ requestId: r.id }}
                      onClick={(e) => e.stopPropagation()}
                      className="block truncate rounded-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    >
                      {r.preview}
                    </Link>
                    <div className="text-xs text-muted-foreground">{r.reference}</div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex items-center gap-2">
                      {r.name || "Unknown"} <Badge variant="outline">{SOURCE[r.source]}</Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">{r.email}</div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">{SUPPORT_TOPICS[r.topic]}</TableCell>
                  <TableCell>
                    <SupportStatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                    <TimeAgo at={show === "open" ? r.waiting_since : r.updated_at} />
                  </TableCell>
                  <TableCell className="w-8">
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        {inbox.hasNextPage ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void inbox.fetchNextPage()} disabled={inbox.isFetchingNextPage}>
              Show more
            </Button>
          </div>
        ) : null}
      </div>
    </AdminShell>
  );
}
