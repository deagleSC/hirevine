import { createRootRoute, createRoute, createRouter, Outlet, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { AuthPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { HomePage } from "./routes/home";

const TAGLINE = "Operations for hirevine.";

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="sign-in"
      role="admin"
      tagline={TAGLINE}
      title="Admin sign-in"
      description="Admin accounts are created by the team, not by sign-up."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: "/" })}
    />
  );
}

function Protected() {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="admin" urls={APP_URLS} onSignedOut={toSignIn}>
      <HomePage />
    </RoleGate>
  );
}

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: Protected }),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn }),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
