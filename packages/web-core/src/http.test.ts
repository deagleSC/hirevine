import { expect, it } from "vitest";

import { done, unwrap, unwrapList } from "./http";

const ok = <T>(data: T) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const failed = (error: unknown) => Promise.resolve({ error, response: new Response(null, { status: 409 }) });

it("reads a list as a bare array or as items", async () => {
  expect(await unwrapList(ok([1, 2]))).toEqual([1, 2]);
  expect(await unwrapList(ok({ items: [1, 2], next_cursor: null }))).toEqual([1, 2]);
  expect(await unwrapList(ok({ items: [] as number[], next_cursor: null }))).toEqual([]);
});

it("throws the service's problem with its code, detail and trace", async () => {
  const problem = { code: "version_conflict", title: "Someone else changed this", detail: "Load it again", trace_id: "4bf9" };
  const expected = { status: 409, code: "version_conflict", message: "Someone else changed this", detail: "Load it again", traceId: "4bf9" };
  await expect(unwrap(failed(problem))).rejects.toMatchObject(expected);
  await expect(unwrapList(failed(problem))).rejects.toMatchObject(expected);
  await expect(done(failed(problem))).rejects.toMatchObject(expected);
});

it("accepts an empty answer from a call that returns nothing", async () => {
  await expect(done(Promise.resolve({ response: new Response(null, { status: 204 }) }))).resolves.toBeUndefined();
});
