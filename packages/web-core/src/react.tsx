import { useSyncExternalStore, createContext, useContext, useEffect, type ReactNode } from "react";

import type { AuthClient, AuthState } from "./auth";

const AuthContext = createContext<AuthClient | null>(null);

/** Restores the session on load (one refresh call) and shares the auth client. */
export function AuthProvider({ client, children }: { client: AuthClient; children: ReactNode }) {
  useEffect(() => {
    if (client.current.status === "loading") void client.refresh();
  }, [client]);
  return <AuthContext.Provider value={client}>{children}</AuthContext.Provider>;
}

export function useAuthClient(): AuthClient {
  const client = useContext(AuthContext);
  if (!client) throw new Error("useAuthClient needs an <AuthProvider>");
  return client;
}

export function useAuth(): AuthState {
  const client = useAuthClient();
  return useSyncExternalStore(
    (fn) => client.subscribe(fn),
    () => client.current,
    () => client.current,
  );
}
