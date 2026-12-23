import { describe, expect, it } from "vitest";

import { type AppNotification, hasNew, parseSse } from "./notifications";

describe("parseSse", () => {
  it("splits complete events and keeps the rest", () => {
    const { events, rest } = parseSse('retry: 3000\n\nevent: unread\ndata: {"unread":2}\n\n: keep-alive\n\nevent: notif');
    expect(events).toEqual([{ event: "unread", data: '{"unread":2}' }]);
    expect(rest).toBe("event: notif");
  });

  it("joins multi-line data", () => {
    expect(parseSse("data: a\ndata: b\n\n").events).toEqual([{ event: "message", data: "a\nb" }]);
  });
});

describe("hasNew", () => {
  const note = (id: string, at: string, read = false): AppNotification => ({ id, kind: "k", title: "", body: "", link: "", read, created_at: "t0", updated_at: at });

  it("finds unread notifications that weren't there or counted another event", () => {
    const seen = new Map([["a", "t1"], ["b", "t1"]]);
    expect(hasNew(seen, [note("a", "t1"), note("b", "t1")])).toBeUndefined();
    expect(hasNew(seen, [note("a", "t2"), note("b", "t1")])?.id).toBe("a");
    expect(hasNew(seen, [note("c", "t1")])?.id).toBe("c");
    expect(hasNew(seen, [note("c", "t1", true)])).toBeUndefined();
  });
});
