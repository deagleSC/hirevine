import { ApiError } from "@hirevine/web-core";

/** Returns the body of a successful openapi-fetch call, or throws its problem+json as an ApiError. */
export async function unwrap<T>(p: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, response } = await p;
  if (!response.ok || data === undefined) throw await ApiError.from(response);
  return data;
}

export function isProblem(err: unknown, code: string): err is ApiError {
  return err instanceof ApiError && err.code === code;
}
