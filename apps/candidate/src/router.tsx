import { createRootRoute, createRoute, createRouter, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { AuthPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { HomePage } from "./routes/home";

const TAGLINE = "Apply once, see every step, and get feedback that cites your own work.";

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="sign-in"
      role="candidate"
      tagline={TAGLINE}
      title="Sign in to Hirevine"
      description="Track your applications and next steps."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: "/" })}
      switchLink={
        <>
          New to Hirevine? <Link to="/sign-up" className="text-link hover:opacity-80">Create an account</Link>
        </>
      }
    />
  );
}

function SignUp() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="sign-up"
      role="candidate"
      tagline={TAGLINE}
      title="Create your candidate account"
      description="Free for candidates, always."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: "/" })}
      switchLink={
        <>
          Already have an account? <Link to="/sign-in" className="text-link hover:opacity-80">Sign in</Link>
        </>
      }
    />
  );
}

function Protected() {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="candidate" urls={APP_URLS} onSignedOut={toSignIn}>
      <HomePage />
    </RoleGate>
  );
}

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: Protected }),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn }),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-up", component: SignUp }),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
