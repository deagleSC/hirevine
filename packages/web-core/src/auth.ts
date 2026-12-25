// The auth client: the access token lives in memory only; the refresh token is an httpOnly cookie the
// identity service sets on /v1/identity. A reload restores the session with one refresh call.
import type { TokenResponse, User } from "@hirevine/api-client";

import { ApiError } from "./errors";
import { newTraceparent } from "./trace";

export type Role = User["role"];
export type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "signed-in"; user: User; accessToken: string; expiresAt: number };

type Listener = (state: AuthState) => void;

const REFRESH_EARLY_MS = 60_000;
const REFRESH_LOCK = "hirevine-session-refresh";

/** One refresh at a time across tabs. Tabs share the refresh cookie, and each refresh replaces it: two at once
 *  would send the same cookie twice, which the server treats as theft and ends the session. */
function acrossTabs<T>(run: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  return locks ? (locks.request(REFRESH_LOCK, run) as Promise<T>) : run();
}

export interface SignUpInput {
  email: string;
  password: string;
  displayName: string;
  role: "manager" | "candidate";
  /** From an invite's link. A hiring account can't open without one. */
  inviteCode?: string;
}

export class AuthClient {
  private state: AuthState = { status: "loading" };
  private listeners = new Set<Listener>();
  private refreshing: Promise<AuthState> | null = null;

  constructor(
    readonly apiUrl: string,
    private readonly fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {}

  get current(): AuthState {
    return this.state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(state: AuthState) {
    this.state = state;
    for (const fn of this.listeners) fn(state);
  }

  private async post(path: string, body?: unknown): Promise<Response> {
    return this.fetchImpl(`${this.apiUrl}${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json", traceparent: newTraceparent().traceparent },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private accept(data: TokenResponse): AuthState {
    const state: AuthState = {
      status: "signed-in",
      user: data.user,
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1000,
    };
    this.set(state);
    return state;
  }

  async signIn(email: string, password: string): Promise<User> {
    const res = await this.post("/v1/identity/sign-in", { email, password });
    if (!res.ok) throw await ApiError.from(res);
    return (this.accept((await res.json()) as TokenResponse) as { user: User }).user;
  }

  async signUp(input: SignUpInput): Promise<User> {
    const res = await this.post("/v1/identity/sign-up", {
      email: input.email,
      password: input.password,
      display_name: input.displayName,
      role: input.role,
      invite_code: input.inviteCode ?? null,
    });
    if (!res.ok) throw await ApiError.from(res);
    return (this.accept((await res.json()) as TokenResponse) as { user: User }).user;
  }

  /** Choose a new password with a one-time link. The account is signed out everywhere, here included. */
  async resetPassword(token: string, password: string): Promise<void> {
    const res = await this.post("/v1/identity/password-reset", { token, password });
    if (!res.ok) throw await ApiError.from(res);
    if (this.state.status === "signed-in") await this.signOut();
  }

  /** One refresh at a time: concurrent callers share the same request, and other tabs wait their turn. */
  refresh(): Promise<AuthState> {
    this.refreshing ??= (async () => {
      try {
        const res = await acrossTabs(() => this.post("/v1/identity/refresh"));
        if (!res.ok) {
          this.set({ status: "signed-out" });
          return this.state;
        }
        return this.accept((await res.json()) as TokenResponse);
      } catch {
        // Network failure: keep a signed-in state if we had one, otherwise signed out.
        if (this.state.status === "loading") this.set({ status: "signed-out" });
        return this.state;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  async signOut(): Promise<void> {
    try {
      await this.post("/v1/identity/sign-out");
    } finally {
      this.set({ status: "signed-out" });
    }
  }

  /** A valid access token, refreshing first when it is about to expire. */
  async accessToken(): Promise<string | null> {
    let s = this.state;
    if (s.status !== "signed-in" || s.expiresAt - Date.now() < REFRESH_EARLY_MS) s = await this.refresh();
    return s.status === "signed-in" ? s.accessToken : null;
  }
}
