import { describe, expect, it } from "vitest";

import { ago, dateTime, shortDate } from "@hirevine/ui/lib/format";

const now = Date.parse("2026-12-23T14:00:00Z");

describe("dates", () => {
  it("names Indian time, whatever the reader's own zone", () => {
    expect(dateTime("2026-12-23T13:51:00Z", now)).toMatch(/^23 Dec, 7:21\spm IST$/i);
  });

  it("adds the year only when it isn't this one", () => {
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
