import { createRootRoute, createRoute, createRouter, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";

import { AuthPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { ListingEditorPage } from "./routes/listing-editor";
import { ListingsPage } from "./routes/listings";
import { NewListingPage } from "./routes/new-listing";
import { PlatformPage } from "./routes/platform";

const TAGLINE = "Hiring that shows its work.";

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="sign-in"
      role="manager"
      tagline={TAGLINE}
      title="Sign in to Hirevine"
      description="For hiring managers and their teams."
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
      role="manager"
      tagline={TAGLINE}
      title="Create your hiring account"
      description="Free for 2 listings. No card needed."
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

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="manager" urls={APP_URLS} onSignedOut={toSignIn}>
      {children}
    </RoleGate>
  );
}

const listingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId",
  component: function ListingRoute() {
    const { listingId } = listingRoute.useParams();
    // Keyed so moving between listings starts each editor fresh.
    return <Protected><ListingEditorPage key={listingId} listingId={listingId} /></Protected>;
  },
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <Protected><ListingsPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/listings/new", component: () => <Protected><NewListingPage /></Protected> }),
  listingRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/platform", component: () => <Protected><PlatformPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn }),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-up", component: SignUp }),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
