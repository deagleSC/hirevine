import { describe, expect, it, vi } from "vitest";

import { AuthClient } from "./auth";
import { authFetch } from "./fetcher";

const user = { id: "u1", email: "a@example.com", display_name: "A", role: "manager", workspace: null };

function tokenResponse(token = "tok-1", expiresIn = 900) {
  return new Response(JSON.stringify({ access_token: token, token_type: "Bearer", expires_in: expiresIn, user }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function problem(status: number, code: string) {
  return new Response(JSON.stringify({ status, code, title: code }), {
    status,
    headers: { "content-type": "application/problem+json" },
  });
}

describe("AuthClient", () => {
  it("keeps the access token in memory after sign-in", async () => {
    const fetchImpl = vi.fn(async () => tokenResponse());
    const auth = new AuthClient("http://api", fetchImpl as unknown as typeof fetch);
    await auth.signIn("a@example.com", "pw");
    expect(auth.current).toMatchObject({ status: "signed-in", accessToken: "tok-1" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api/v1/identity/sign-in");
    expect(init.credentials).toBe("include");
  });

  it("raises the problem code on a failed sign-in", async () => {
    const auth = new AuthClient("http://api", (async () => problem(401, "invalid_credentials")) as typeof fetch);
    await expect(auth.signIn("a@example.com", "bad")).rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("shares one refresh between concurrent callers", async () => {
    const fetchImpl = vi.fn(async () => tokenResponse("tok-2"));
    const auth = new AuthClient("http://api", fetchImpl as unknown as typeof fetch);
    const [a, b] = await Promise.all([auth.accessToken(), auth.accessToken()]);
    expect(a).toBe("tok-2");
    expect(b).toBe("tok-2");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("never refreshes in two tabs at once", async () => {
    let queue: Promise<unknown> = Promise.resolve();
    vi.stubGlobal("navigator", {
      locks: { request: (_: string, run: () => Promise<unknown>) => (queue = queue.then(run)) },
    });
    let running = 0;
    let most = 0;
    const fetchImpl = (async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return tokenResponse();
    }) as typeof fetch;
    try {
      const tabs = [1, 2, 3].map(() => new AuthClient("http://api", fetchImpl));
      const states = await Promise.all(tabs.map((t) => t.refresh()));
      expect(states.map((s) => s.status)).toEqual(["signed-in", "signed-in", "signed-in"]);
      expect(most).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is signed out when the refresh cookie is gone", async () => {
    const auth = new AuthClient("http://api", (async () => problem(401, "session_ended")) as typeof fetch);
    await auth.refresh();
    expect(auth.current.status).toBe("signed-out");
  });
});

describe("authFetch", () => {
  it("adds the bearer token, an Idempotency-Key and a traceparent, and retries once after a 401", async () => {
    let refreshes = 0;
    const auth = new AuthClient("http://api", (async () => tokenResponse(`tok-${++refreshes}`)) as typeof fetch);
    const seen: Request[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (req: Request) => {
      seen.push(req);
      return seen.length === 1 ? problem(401, "token_expired") : new Response("{}", { status: 201 });
    }) as typeof fetch;
    try {
      const res = await authFetch(auth)("http://api/v1/template/pings", { method: "POST" });
      expect(res.status).toBe(201);
    } finally {
      globalThis.fetch = original;
    }
    expect(seen).toHaveLength(2);
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer tok-1");
    expect(seen[1]!.headers.get("authorization")).toBe("Bearer tok-2");
    expect(seen[0]!.headers.get("idempotency-key")).toMatch(/[0-9a-f-]{36}/);
    expect(seen[1]!.headers.get("idempotency-key")).toBe(seen[0]!.headers.get("idempotency-key"));
    expect(seen[0]!.headers.get("traceparent")).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });
});
