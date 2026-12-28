import { expect, it } from "vitest";

import { done, unwrap, unwrapAll, unwrapList, unwrapNumbered, unwrapPage } from "./http";

const ok = <T>(data: T) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });
const failed = (error: unknown) => Promise.resolve({ error, response: new Response(null, { status: 409 }) });

it("reads a list as a bare array or as items", async () => {
  expect(await unwrapList(ok([1, 2]))).toEqual([1, 2]);
  expect(await unwrapList(ok({ items: [1, 2], next_cursor: null }))).toEqual([1, 2]);
  expect(await unwrapList(ok({ items: [] as number[], next_cursor: null }))).toEqual([]);
});

it("reads a page, and takes a bare array as the last one", async () => {
  expect(await unwrapPage(ok({ items: [1], next_cursor: "a" }))).toEqual({ items: [1], next_cursor: "a" });
  expect(await unwrapPage(ok([1, 2]))).toEqual({ items: [1, 2], next_cursor: null });
});

it("follows the pages to the end when a screen needs every row", async () => {
  const asked: unknown[] = [];
  const rows = await unwrapAll((query) => {
    asked.push(query);
    return ok(query.cursor ? { items: [3], next_cursor: null } : { items: [1, 2], next_cursor: "a" });
  });
  expect(rows).toEqual([1, 2, 3]);
  expect(asked).toEqual([{ limit: 100 }, { limit: 100, cursor: "a" }]);
});

it("reads every numbered page", async () => {
  const asked: number[] = [];
  const all = Array.from({ length: 250 }, (_, i) => i);
  const load = (rows: number[]) => ({ page, page_size }: { page: number; page_size: number }) => {
    asked.push(page);
    return ok({ items: rows.slice((page - 1) * page_size, page * page_size), total: rows.length });
  };
  expect(await unwrapNumbered(load(all))).toEqual(all);
  expect(await unwrapNumbered(load([]))).toEqual([]);
  expect(asked).toEqual([1, 2, 3, 1]);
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
