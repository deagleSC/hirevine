import { expect, test } from "vitest";

import { csv } from "./csv";

test("quotes what needs it and leaves empty cells empty", () => {
  expect(csv([["Role", "Applicants"], ['Engineer, "Payments"', 4], ["Two\nlines", null]])).toBe(
    '\uFEFFRole,Applicants\r\n"Engineer, ""Payments""",4\r\n"Two\nlines",\r\n',
  );
});

test("text can't run as a formula, and negative numbers stay numbers", () => {
  expect(csv([["=HYPERLINK(1)", "+1", "-1", "@a", -3]])).toBe("\uFEFF'=HYPERLINK(1),'+1,'-1,'@a,-3\r\n");
});
