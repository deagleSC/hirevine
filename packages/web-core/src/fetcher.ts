// The fetch every API call goes through: bearer token, Idempotency-Key on POST, traceparent, and one
// retry after refreshing when the token was rejected. The retry reuses the same Idempotency-Key.
import type { AuthClient } from "./auth";
import { newTraceparent } from "./trace";

export function authFetch(auth: AuthClient): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const base = new Headers(request.headers);
    if (!base.has("traceparent")) base.set("traceparent", newTraceparent().traceparent);
    if (request.method === "POST" && !base.has("idempotency-key")) base.set("idempotency-key", crypto.randomUUID());
    const send = (token: string | null) => {
      const headers = new Headers(base);
      if (token) headers.set("authorization", `Bearer ${token}`);
      return fetch(new Request(request.clone(), { headers, credentials: "include" }));
    };
    const res = await send(await auth.accessToken());
    if (res.status !== 401) return res;
    const state = await auth.refresh();
    return state.status === "signed-in" ? send(state.accessToken) : res;
  };
}
