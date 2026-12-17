import { describe, expect, it } from "vitest";

import { parseSse } from "./notifications";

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
