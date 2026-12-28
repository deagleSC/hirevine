import { ApiError } from "./errors";

type Problem = { code?: string; title?: string; detail?: string; trace_id?: string };
type Answer<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

/** Returns the body of a successful openapi-fetch call, or throws its problem+json as an ApiError.
 *  openapi-fetch has already read the body into `error`, so the problem comes from there. */
export async function unwrap<T>(p: Answer<T>): Promise<T> {
  const { data, error, response } = await p;
  if (response.ok && data !== undefined) return data;
  if (error && typeof error === "object") {
    const e = error as Problem;
    throw new ApiError(response.status, e.code ?? "http_error", e.title ?? (response.statusText || "Request failed"), e.detail, e.trace_id);
  }
  throw await ApiError.from(response);
}

/** The rows of a list. Services are moving from a bare array to `{ items }`, and an app can be live before or after
 *  the service it calls, so this reads both. Once every list has `items`, use `unwrap`. */
export async function unwrapList<T>(p: Answer<T[] | { items: T[] }>): Promise<T[]> {
  const body = await unwrap(p);
  return Array.isArray(body) ? body : body.items;
}

export type Page<T> = { items: T[]; next_cursor: string | null };

/** One page of a list, with the cursor for the next. A bare array, as `unwrapList` explains, is the last page. */
export async function unwrapPage<T>(p: Answer<T[] | Page<T>>): Promise<Page<T>> {
  const body = await unwrap(p);
  return Array.isArray(body) ? { items: body, next_cursor: null } : body;
}

/** Every row of a list that pages, for the few screens that need all of them at once. */
export async function unwrapAll<T>(load: (query: { cursor?: string; limit: number }) => Answer<T[] | Page<T>>): Promise<T[]> {
  const rows: T[] = [];
  let cursor: string | null = null;
  do {
    const page: Page<T> = await unwrapPage(load({ limit: 100, ...(cursor ? { cursor } : {}) }));
    rows.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return rows;
}

/** The same for a list with numbered pages. */
export async function unwrapNumbered<T>(load: (query: { page: number; page_size: number }) => Answer<{ items: T[]; total: number }>): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { items, total } = await unwrap(load({ page, page_size: 100 }));
    rows.push(...items);
    // By page, not by rows: a list that shrinks meanwhile would otherwise never reach its first total.
    if (page * 100 >= total) return rows;
  }
}

/** For a call that answers 204: resolves when it succeeded, throws its problem otherwise. */
export async function done(p: Answer<unknown>): Promise<void> {
  await unwrap(p.then((r) => (r.response.ok ? { ...r, data: null } : r)));
}

export function isProblem(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code;
}
