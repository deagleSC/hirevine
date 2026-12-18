import { ApiError } from "@hirevine/web-core";

type Problem = { code?: string; title?: string; detail?: string };

/** Returns the body of a successful openapi-fetch call, or throws its problem+json as an ApiError.
 *  openapi-fetch has already read the body into `error`, so the problem comes from there. */
export async function unwrap<T>(p: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, error, response } = await p;
  if (response.ok && data !== undefined) return data;
  if (error && typeof error === "object") {
    const e = error as Problem;
    return Promise.reject(new ApiError(response.status, e.code ?? "http_error", e.title ?? (response.statusText || "Request failed"), e.detail));
  }
  throw await ApiError.from(response);
}

export function isProblem(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code;
}

/** For a call that answers 204: resolves when it succeeded, throws its problem otherwise. */
export async function done(p: Promise<{ data?: unknown; error?: unknown; response: Response }>): Promise<void> {
  await unwrap(p.then((r) => (r.response.ok ? { ...r, data: null } : r)));
}
