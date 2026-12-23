// In-app notifications: the first page from the API, then live updates over the notification service's
// SSE stream. EventSource can't send the bearer token, so the stream is read with fetch. When streaming
// fails three times in a row the hook falls back to polling every 30 seconds, and keeps trying to stream.
import { Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { NotificationItem, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { Skeleton } from "@hirevine/ui/components/skeleton";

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

/** Every notification, a page at a time, for the notifications page. */
export function useNotificationPages({ baseUrl, fetch: fetcher, pageSize = 20 }: {
  baseUrl: string;
  fetch: typeof fetch;
  pageSize?: number;
}) {
  const base = baseUrl.replace(/\/$/, "");
  const [items, setItems] = useState<AppNotification[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(async (after: string | null) => {
    const q = new URLSearchParams({ limit: String(pageSize) });
    if (after) q.set("cursor", after);
    const res = await fetcher(`${base}/v1/notification/notifications?${q}`);
    if (!res.ok) throw new Error(`notifications ${res.status}`);
    return (await res.json()) as { items: AppNotification[]; unread: number; next_cursor: string | null };
  }, [base, fetcher, pageSize]);

  const reload = useCallback(async () => {
    try {
      const page = await fetchPage(null);
      setItems(page.items);
      setCursor(page.next_cursor);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, [fetchPage]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const more = useCallback(async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPage(cursor);
      setItems((prev) => [...prev, ...page.items.filter((n) => !prev.some((p) => p.id === n.id))]);
      setCursor(page.next_cursor);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, fetchPage]);

  /** Keep the page in step with the bell: read marks and live arrivals. */
  const sync = useCallback((live: AppNotification[]) => {
    setItems((prev) => {
      const byId = new Map(live.map((n) => [n.id, n]));
      const merged = prev.map((n) => byId.get(n.id) ?? n);
      const fresh = live.filter((n) => !prev.some((p) => p.id === n.id));
      return [...fresh, ...merged].sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at));
    });
  }, []);

  const setRead = useCallback((ids: string[] | "all") => {
    setItems((prev) => prev.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, read: true } : n)));
  }, []);

  return { items, status, hasMore: !!cursor, loadingMore, more, reload, sync, setRead };
}

/** The notifications page: everything, newest activity first, a page at a time. Opening one marks it read. */
export function NotificationsScreen({ baseUrl, fetch: fetcher, Link, emptyText }: {
  baseUrl: string;
  fetch: typeof fetch;
  Link: NotificationLink;
  emptyText: string;
}) {
  const pages = useNotificationPages({ baseUrl, fetch: fetcher });
  const base = baseUrl.replace(/\/$/, "");
  const post = (body: unknown) =>
    fetcher(`${base}/v1/notification/notifications/read`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const unread = pages.items.some((n) => !n.read);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Notifications</h2>
          <p className="text-muted-foreground">Opening a notification marks it read.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!unread}
          onClick={() => {
            pages.setRead("all");
            void post({});
          }}
        >
          <CheckCheck aria-hidden /> Mark all read
        </Button>
      </div>
      {pages.status === "loading" ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading notifications">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : null}
      {pages.status === "error" ? <Note tone="danger" title="Couldn't load your notifications">Try again in a minute.</Note> : null}
      {pages.status === "ready" && !pages.items.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bell aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No notifications yet</EmptyTitle>
            <EmptyDescription>{emptyText}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {pages.items.length ? (
        <ul className="flex flex-col overflow-hidden rounded-lg border" data-testid="notification-list">
          {pages.items.map((n) => (
            <li key={n.id} className="border-b last:border-b-0">
              <NotificationItem
                n={n}
                Link={Link}
                onOpen={(item) => {
                  if (item.read) return;
                  pages.setRead([item.id]);
                  void post({ ids: [item.id] });
                }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {pages.hasMore ? (
        <div>
          <Button variant="outline" size="sm" onClick={() => void pages.more()} disabled={pages.loadingMore}>
            Show more
          </Button>
        </div>
      ) : null}
    </div>
  );
}
