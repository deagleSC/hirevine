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

/** For a call that answers 204: resolves when it succeeded, throws its problem otherwise. */
export async function done(p: Answer<unknown>): Promise<void> {
  await unwrap(p.then((r) => (r.response.ok ? { ...r, data: null } : r)));
}

export function isProblem(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code;
}
