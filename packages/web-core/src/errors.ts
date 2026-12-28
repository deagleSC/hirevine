/** An application/problem+json error from a service (RFC 9457), with its stable `code`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    title: string,
    readonly detail?: string,
    readonly traceId?: string,
  ) {
    super(title);
    this.name = "ApiError";
  }

  static async from(res: Response, traceId?: string): Promise<ApiError> {
    try {
      const body = (await res.json()) as { code?: string; title?: string; detail?: string; trace_id?: string };
      return new ApiError(res.status, body.code ?? "http_error", body.title ?? res.statusText, body.detail, body.trace_id ?? traceId);
    } catch {
      return new ApiError(res.status, "http_error", res.statusText || "Request failed", undefined, traceId);
    }
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) return "Unable to reach Hirevine. Check your connection and try again.";
  return "An unexpected error occurred. Please try again.";
}
