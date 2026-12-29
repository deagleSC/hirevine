import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { SUPPORT_TOPICS, SupportStatusBadge, type SupportStatus } from "@hirevine/ui/blocks/support";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";
import { useDebounced, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell } from "../components/shell";
import { ListCard, Nothing, SearchBox } from "../components/states";
import { SOURCE } from "../lib/support";

type Source = Schemas["AdminSupportRequest"]["source"];
export type SupportFilter = SupportStatus | "all";

const FILTERS: [SupportFilter, string][] = [
  ["open", "Open"],
  ["answered", "Answered"],
  ["resolved", "Resolved"],
  ["all", "All"],
];

/** The support inbox. Open requests come first, longest wait at the top. A new message shows as it arrives. */
export function SupportPage({ show, onShow }: { show: SupportFilter; onShow: (f: SupportFilter) => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [source, setSource] = useState<Source | "all">("all");
  const search = useDebounced(q);
  const inbox = usePages(
    ["support", "list", show, source, search],
    (page) =>
      unwrap(
        api.GET("/v1/admin/support/requests", {
          params: { query: { q: search, ...(show !== "all" ? { status: show } : {}), ...(source !== "all" ? { source } : {}), ...page } },
        }),
      ),
    { refetchInterval: 30_000 },
  );
  const filtered = !!search || source !== "all";
  return (
    <AdminShell title="Support" full head={{ description: "Requests from hiring teams, candidates and website visitors. Open requests are awaiting a response, longest wait first." }}>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Toggle label="Show" value={show} onChange={onShow} options={FILTERS.map(([value, label]) => ({ value, label }))} />
          <Select value={source} onValueChange={(v) => setSource(v as Source | "all")}>
            <SelectTrigger className="w-44" aria-label="From">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All requesters</SelectItem>
              {Object.entries(SOURCE).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        <SearchBox label="Search support" placeholder="Name, email or HV-1001" value={q} onChange={setQ} />
      </div>
      <ListCard
        {...inbox}
        label="support requests"
        empty={
          <Nothing
            art={filtered ? "search" : "inbox"}
            title={filtered ? "No matching requests" : show === "open" ? "No open requests" : "No requests"}
            description={filtered ? "Try a different name, email address or reference." : "New requests appear here and are counted next to Support in the sidebar."}
          />
        }
      >
        {(rows) => (
          <>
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
              {rows.map((r) => (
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
                    <SupportStatusBadge ours status={r.status} />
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
          </>
        )}
      </ListCard>
    </AdminShell>
  );
}
