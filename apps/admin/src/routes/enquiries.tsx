import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useState } from "react";

import { Toggle } from "@hirevine/ui/blocks/toggle";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { unwrap } from "@hirevine/web-core";
import { useDebounced, usePages } from "@hirevine/web-core/pages";

import { api } from "../api";
import { AdminShell } from "../components/shell";
import { ListCard, Nothing, SearchBox } from "../components/states";
import { ENQUIRY_STATUS, type EnquiryStatus } from "../lib/enquiries";

export type EnquiryFilter = EnquiryStatus | "all";

const FILTERS: EnquiryFilter[] = ["new", "contacted", "invited", "closed", "all"];

/** Hiring teams who asked to come on board, from the form on the public site. Support has its own inbox. */
export function EnquiriesPage({ show, onShow }: { show: EnquiryFilter; onShow: (f: EnquiryFilter) => void }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const search = useDebounced(q);
  const enquiries = usePages(
    ["enquiries", "list", show, search],
    (page) => unwrap(api.GET("/v1/admin/enquiries", { params: { query: { q: search, ...(show !== "all" ? { status: show } : {}), ...page } } })),
    { refetchInterval: 60_000 },
  );
  return (
    <AdminShell title="Enquiries" full head={{ description: "Access requests from hiring teams, submitted through the public website. Most recent first." }}>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Toggle label="Show" value={show} onChange={onShow} options={FILTERS.map((f) => ({ value: f, label: f === "all" ? "All" : ENQUIRY_STATUS[f].label }))} />
        <SearchBox label="Search enquiries" placeholder="Company, name or email" value={q} onChange={setQ} />
      </div>
      <ListCard
        {...enquiries}
        label="enquiries"
        empty={
          <Nothing
            art={search ? "search" : "inbox"}
            title={search ? "No matching enquiries" : show === "new" ? "No new enquiries" : "No enquiries"}
            description={search ? "Try a different name or email address." : "New enquiries appear here and are counted next to Enquiries in the sidebar."}
          />
        }
      >
        {(rows) => (
          <>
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
              {rows.map((e) => (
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
          </>
        )}
      </ListCard>
    </AdminShell>
  );
}
