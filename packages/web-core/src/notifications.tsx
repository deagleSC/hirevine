// In-app notifications: the first page from the API, then live updates over the notification service's
// SSE stream. EventSource can't send the bearer token, so the stream is read with fetch. When streaming
// fails three times in a row the hook falls back to polling every 30 seconds, and keeps trying to stream.
import { useCallback, useEffect, useRef, useState } from "react";

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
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
  /** Called for each notification that arrives live, so a screen can refresh what it shows. */
  onNotification?: (n: AppNotification) => void;
  enabled?: boolean;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [live, setLive] = useState(true);
  const onNote = useRef(onNotification);
  onNote.current = onNotification;
  const base = baseUrl.replace(/\/$/, "");

  const load = useCallback(async () => {
    const res = await fetcher(`${base}/v1/notification/notifications?limit=15`);
    if (!res.ok) return;
    const page = (await res.json()) as { items: AppNotification[]; unread: number };
    setItems(page.items);
    setUnread(page.unread);
  }, [base, fetcher]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let failures = 0;
    let poll: ReturnType<typeof setInterval> | undefined;
    const controller = new AbortController();

    const stream = async () => {
      while (!stopped) {
        try {
          const res = await fetcher(`${base}/v1/notification/stream`, { signal: controller.signal, headers: { accept: "text/event-stream" } });
          if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
          failures = 0;
          setLive(true);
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

  return { items, unread, live, markAllRead, reload: load };
}
