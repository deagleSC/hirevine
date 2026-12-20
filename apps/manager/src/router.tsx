import { createRootRoute, createRoute, createRouter, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, type ReactNode } from "react";

import { AuthPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { ListingsPage } from "./routes/listings";
import { NotificationsPage } from "./routes/notifications";
import { PlanPage } from "./routes/plan";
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

// The builder screens carry AI Elements (Markdown rendering) and React Flow: load them when opened.
const ListingEditorPage = lazy(() => import("./routes/listing-editor").then((m) => ({ default: m.ListingEditorPage })));
const NewListingPage = lazy(() => import("./routes/new-listing").then((m) => ({ default: m.NewListingPage })));

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="manager" urls={APP_URLS} onSignedOut={toSignIn}>
      <Suspense fallback={null}>{children}</Suspense>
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

const CandidatesPage = lazy(() => import("./routes/candidates").then((m) => ({ default: m.CandidatesPage })));

const candidatesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId/candidates",
  validateSearch: (s: Record<string, unknown>): { application?: string } =>
    typeof s.application === "string" ? { application: s.application } : {},
  component: function CandidatesRoute() {
    const { listingId } = candidatesRoute.useParams();
    const { application } = candidatesRoute.useSearch();
    return <Protected><CandidatesPage listingId={listingId} applicationId={application} /></Protected>;
  },
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <Protected><ListingsPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/listings/new", component: () => <Protected><NewListingPage /></Protected> }),
  listingRoute,
  candidatesRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/plan", component: () => <Protected><PlanPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/notifications", component: () => <Protected><NotificationsPage /></Protected> }),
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
