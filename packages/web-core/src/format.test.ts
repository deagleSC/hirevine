import { describe, expect, it } from "vitest";

import { ago, dateTime, duration, shortDate, timeLeft } from "@hirevine/ui/lib/format";

const now = Date.parse("2026-12-23T14:00:00Z");

describe("dates", () => {
  it("names Indian time, whatever the reader's own zone", () => {
    expect(dateTime("2026-12-23T13:51:00Z", now)).toMatch(/^23 Dec, 7:21\spm IST$/i);
  });

  it("adds the year only when it is not this one", () => {
    expect(shortDate("2026-01-05T06:00:00Z", now)).toBe("5 Jan");
    expect(shortDate("2025-01-05T06:00:00Z", now)).toBe("5 Jan 2025");
  });

  it("is relative within a week, then a date", () => {
    expect(ago("2026-12-23T13:55:00Z", now)).toBe("5 min ago");
    expect(ago("2026-12-22T13:00:00Z", now)).toBe("yesterday");
    expect(ago("2026-12-19T14:00:00Z", now)).toBe("4 days ago");
    expect(ago("2026-12-10T14:00:00Z", now)).toBe("10 Dec");
  });
});

describe("time for a task", () => {
  it("rounds down, so it never promises more than there is", () => {
    expect(timeLeft("2026-12-27T13:00:00Z", now)).toBe("3 days left");
    expect(timeLeft("2026-12-25T13:59:00Z", now)).toBe("47 hours left");
    expect(timeLeft("2026-12-23T15:10:00Z", now)).toBe("1 hour left");
    expect(timeLeft("2026-12-23T14:00:20Z", now)).toBe("1 minute remaining");
    expect(timeLeft("2026-12-23T13:00:00Z", now)).toBe("Time limit reached");
  });

  it("uses hours only when they are whole", () => {
    expect([duration(20), duration(60), duration(90), duration(240)]).toEqual(["20 minutes", "1 hour", "90 minutes", "4 hours"]);
  });
});
