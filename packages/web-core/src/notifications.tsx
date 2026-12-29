// In-app notifications: the first page from the API, then live updates over the notification service's
// SSE stream. EventSource can't send the bearer token, so the stream is read with fetch. When streaming
// fails three times in a row the hook falls back to polling every 30 seconds, and keeps trying to stream.
import { useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarClock, Check, CheckCheck, Clock, Download, FileText, Lock, LogOut, Mail, MessageSquare, Mic, Plus, Send, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import type { NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyArt, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";

import { ApiError } from "./errors";
import { type NumberedPage, usePages } from "./pages";

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
  /** The last event counted in (a rolled-up notification moves up on each one). */
  updated_at?: string;
  /** How many events a rolled-up notification counts. */
  count?: number;
}

/** Refresh a screen after a notification: at once, and again shortly after, because the service that owns
 *  the data hears about the same event on its own and can be a moment behind the notification. */
export function refreshSoon(refresh: () => void, laterMs = 4_000) {
  refresh();
  setTimeout(refresh, laterMs);
}

/** Whether a page of notifications has one that isn't in `seen` (or has counted another event since). */
export function hasNew(seen: Map<string, string>, items: AppNotification[]): AppNotification | undefined {
  return items.find((n) => seen.get(n.id) !== (n.updated_at ?? n.created_at) && !n.read);
}

const POLL_MS = 30_000;
const RETRY_MS = 3_000;

/** Parse SSE text into events. Returns the events and whatever incomplete text is left. */
export function parseSse(buffer: string): { events: { event: string; data: string }[]; rest: string } {
  const events: { event: string; data: string }[] = [];
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length) events.push({ event, data: data.join("\n") });
  }
  return { events, rest };
}

export function useNotifications({ baseUrl, fetch: fetcher, onNotification, enabled = true }: {
  baseUrl: string;
  fetch: typeof fetch;
  /** Called when notifications arrive, live or by polling, so a screen can refresh what it shows. */
  onNotification?: (n: AppNotification) => void;
  enabled?: boolean;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(true);
  const onNote = useRef(onNotification);
  onNote.current = onNotification;
  const seen = useRef<Map<string, string> | null>(null);
  const base = baseUrl.replace(/\/$/, "");

  const load = useCallback(async () => {
    const res = await fetcher(`${base}/v1/notification/notifications?limit=15`);
    if (!res.ok) return;
    const page = (await res.json()) as { items: AppNotification[]; unread: number };
    setItems(page.items);
    setUnread(page.unread);
    // What came in while the stream was down (between reconnects, or while polling).
    const fresh = seen.current ? hasNew(seen.current, page.items) : undefined;
    seen.current = new Map(page.items.map((n) => [n.id, n.updated_at ?? n.created_at]));
    if (fresh) onNote.current?.(fresh);
  }, [base, fetcher]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let failures = 0;
    let connected = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const controller = new AbortController();

    const stream = async () => {
      while (!stopped) {
        try {
          const res = await fetcher(`${base}/v1/notification/stream`, { signal: controller.signal, headers: { accept: "text/event-stream" } });
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          failures = 0;
          setLive(true);
          if (connected) void load();
          connected = true;
          if (poll) {
            clearInterval(poll);
            poll = undefined;
          }
          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buffer = "";
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            const parsed = parseSse(buffer + value);
            buffer = parsed.rest;
            for (const e of parsed.events) {
              if (e.event === "unread") setUnread((JSON.parse(e.data) as { unread: number }).unread);
              if (e.event === "notification") {
                const n = JSON.parse(e.data) as AppNotification;
                setItems((prev) => [n, ...prev.filter((p) => p.id !== n.id)].slice(0, 30));
                seen.current?.set(n.id, n.updated_at ?? n.created_at);
                onNote.current?.(n);
              }
            }
          }
        } catch {
          if (stopped) return;
          failures += 1;
          if (failures >= 3 && !poll) {
            setLive(false);
            poll = setInterval(() => void load(), POLL_MS);
          }
        }
        // The server ends each stream after a few minutes; reconnect (slower while it keeps failing).
        await new Promise((ok) => setTimeout(ok, failures >= 3 ? POLL_MS * 2 : RETRY_MS));
      }
    };

    void load();
    void stream();
    return () => {
      stopped = true;
      controller.abort();
      if (poll) clearInterval(poll);
    };
  }, [base, fetcher, load, enabled]);

  /** Mark some notifications read, such as the one just opened. */
  const markRead = useCallback(async (ids: string[]) => {
    const wanted = new Set(ids);
    let changed = 0;
    setItems((prev) =>
      prev.map((n) => {
        if (!wanted.has(n.id) || n.read) return n;
        changed += 1;
        return { ...n, read: true };
      }),
    );
    if (changed) setUnread((u) => Math.max(0, u - changed));
    const res = await fetcher(`${base}/v1/notification/notifications/read`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (res.ok) setUnread(((await res.json()) as { unread: number }).unread);
  }, [base, fetcher]);

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    const res = await fetcher(`${base}/v1/notification/notifications/read`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    if (res.ok) setUnread(((await res.json()) as { unread: number }).unread);
  }, [base, fetcher]);

  return { items, unread, live, markRead, markAllRead, reload: load };
}

type Mark = { icon: LucideIcon; tone: string };
const TONES = {
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  neutral: "bg-quiet text-foreground",
};
/** What each kind of news looks like at a glance. A kind that isn't here gets the bell. */
const MARKS: Record<string, Mark> = {
  application_new: { icon: Users, tone: TONES.info },
  application_received: { icon: FileText, tone: TONES.info },
  application_withdrawn: { icon: LogOut, tone: TONES.neutral },
  stage_invited: { icon: Clock, tone: TONES.warning },
  stage_extended: { icon: CalendarClock, tone: TONES.info },
  stage_scored: { icon: Check, tone: TONES.success },
  stage_needs_review: { icon: TriangleAlert, tone: TONES.warning },
  takehome_submitted: { icon: FileText, tone: TONES.info },
  interview_submitted: { icon: Mic, tone: TONES.info },
  outcome_ready: { icon: Send, tone: TONES.success },
  outcome_released: { icon: Mail, tone: TONES.success },
  export_ready: { icon: Download, tone: TONES.success },
  support_replied: { icon: MessageSquare, tone: TONES.info },
  support_received: { icon: MessageSquare, tone: TONES.info },
  listing_cap_reached: { icon: TriangleAlert, tone: TONES.warning },
  listing_closed: { icon: Lock, tone: TONES.neutral },
  listing_hidden: { icon: TriangleAlert, tone: TONES.warning },
  listing_restored: { icon: Check, tone: TONES.success },
  quota_granted: { icon: Plus, tone: TONES.success },
  ai_budget_reached: { icon: TriangleAlert, tone: TONES.warning },
};
const OTHER: Mark = { icon: Bell, tone: TONES.neutral };

type NotificationList = NumberedPage<AppNotification> & { unread: number };

/** The notifications page: everything, newest activity first, a page at a time, or only what is unread. Opening one
 *  marks it read. `children` puts the controls and the list in the app's own shell. */
export function NotificationsScreen({ baseUrl, fetch: fetcher, Link, emptyText, children }: {
  baseUrl: string;
  fetch: typeof fetch;
  Link: NotificationLink;
  emptyText: string;
  children: (parts: { controls: ReactNode; list: ReactNode }) => ReactNode;
}) {
  const base = baseUrl.replace(/\/$/, "");
  const queryClient = useQueryClient();
  const [show, setShow] = useState<"all" | "unread">("all");
  const { list, rows, pager } = usePages<AppNotification>(["notifications", show], async ({ page, limit }) => {
    const q = new URLSearchParams({ page: String(page), limit: String(limit), ...(show === "unread" ? { unread_only: "true" } : {}) });
    const res = await fetcher(`${base}/v1/notification/notifications?${q}`);
    if (!res.ok) throw await ApiError.from(res);
    return (await res.json()) as NotificationList;
  }, { pageSize: 20 });
  const unread = (list.data as NotificationList | undefined)?.unread ?? 0;
  const read = async (body: { ids?: string[] }) => {
    await fetcher(`${base}/v1/notification/notifications/read`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };
  const controls = (
    <div className="flex items-center gap-2">
      <Toggle label="Show" value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "unread", label: unread ? `Unread ${unread}` : "Unread" }]} />
      <Button variant="ghost" size="sm" disabled={!unread} onClick={() => void read({})}>
        <CheckCheck aria-hidden /> <span className="max-sm:sr-only">Mark all as read</span>
      </Button>
    </div>
  );
  const body = (
    <TableCard foot={pager.total ? <TablePager {...pager} label="Pages of notifications" /> : null}>
      {list.isPending ? (
        <div className="flex flex-col gap-2 p-4" role="status" aria-label="Loading notifications">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : list.isError ? (
        <div className="p-4"><Note tone="destructive" title="Unable to load your notifications">Please try again in a minute.</Note></div>
      ) : !rows?.length ? (
        <Empty variant="bare">
          <EmptyArt kind="inbox" />
          <EmptyHeader>
            <EmptyTitle>{show === "unread" ? "Nothing unread" : "No notifications yet"}</EmptyTitle>
            <EmptyDescription>{show === "unread" ? "You have read everything." : emptyText}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="min-h-0 flex-1 divide-y overflow-y-auto" data-testid="notification-list">
          {rows.map((n) => {
            const mark = MARKS[n.kind] ?? OTHER;
            return (
              <li key={n.id}>
                <Link href={n.link} onClick={() => (n.read ? undefined : void read({ ids: [n.id] }))}
                  className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
                  <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4", mark.tone)}><mark.icon /></span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("text-sm", n.read ? "font-medium" : "font-semibold")}>
                      {n.title}
                      {n.read ? null : <span className="sr-only"> (unread)</span>}
                    </span>
                    {n.body ? <span className="line-clamp-2 text-sm text-muted-foreground">{n.body}</span> : null}
                  </span>
                  <TimeAgo at={n.updated_at ?? n.created_at} className="shrink-0 text-xs text-muted-foreground" />
                  <span aria-hidden className={cn("size-2 shrink-0 rounded-full", !n.read && "bg-primary")} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </TableCard>
  );
  return children({ controls, list: body });
}
