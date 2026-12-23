import { describe, expect, it } from "vitest";

import { safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  it("keeps a path in this app, with its query", () => {
    expect(safeRedirect("/listings/1/candidates/2?tab=details")).toBe("/listings/1/candidates/2?tab=details");
  });

  it.each([undefined, "", "https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)"])(
    "goes home for %s",
    (r) => expect(safeRedirect(r)).toBe("/"),
  );
});
