import { createRootRoute, createRoute, createRouter, Outlet, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { supportTopic, type SupportTopic } from "@hirevine/ui/blocks/support";
import { safeRedirect, validateAuthSearch } from "@hirevine/web-core";
import { pageSearch } from "@hirevine/web-core/pages";
import { AuthPage, CrashScreen, NotFoundScreen, ResetPasswordPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { ListingEditorPage, NewListingPage } from "./lib/pages";
import { SORTS, STAGE_ORDER, type Filter, type Sort } from "./lib/queue";
import type { CandidatesSearch } from "./routes/candidates";
import { ListingsPage } from "./routes/listings";
import { NotificationsPage } from "./routes/notifications";
import { ManagerShell } from "./routes/shell";
import { SignUpPage } from "./routes/sign-up";
import { SupportPage, SupportRequestPage } from "./routes/support";

const TAGLINE = ["Every applicant assessed.", "Every decision explained."] as const;

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const { history } = useRouter();
  const search = signInRoute.useSearch();
  return (
    <AuthPage
      mode="sign-in"
      role="manager"
      tagline={TAGLINE}
      title="Welcome back"
      description="Sign in with your email and password."
      marketingUrl={APP_URLS.marketing}
      onDone={() => history.push(safeRedirect(search.redirect))}
      switchLink={<Button asChild variant="ghost"><a href={`${APP_URLS.marketing}/hiring-teams#contact`}>Request access</a></Button>}
    />
  );
}

/** While a page's code downloads: the shell stays, so nothing flashes to an empty screen. */
function Loading() {
  return (
    <ManagerShell title="Loading">
      <div className="flex flex-col gap-3" role="status" aria-label="Loading the page">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40" />
      </div>
    </ManagerShell>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => {
    const { pathname, search } = window.location;
    void navigate({ to: "/sign-in", search: pathname === "/" ? {} : { redirect: pathname + search } });
  }, [navigate]);
  return (
    <RoleGate role="manager" urls={APP_URLS} onSignedOut={toSignIn}>
      <Suspense fallback={<Loading />}>{children}</Suspense>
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
  validateSearch: (s: Record<string, unknown>): CandidatesSearch & { application?: string; select?: string; export?: string; page?: number } => ({
    ...pageSearch(s),
    ...(typeof s.export === "string" && s.export ? { export: s.export } : {}),
    ...(typeof s.q === "string" && s.q ? { q: s.q } : {}),
    ...(s.show === "waiting" || STAGE_ORDER.includes(s.show as never) ? { show: s.show as Filter } : {}),
    ...(typeof s.sort === "string" && s.sort in SORTS ? { sort: s.sort as Sort } : {}),
    ...(typeof s.application === "string" ? { application: s.application } : {}),
    ...(typeof s.select === "string" && s.select ? { select: s.select } : {}),
  }),
  // Older notifications open a candidate with ?application=…: they have their own page now.
  beforeLoad: ({ params, search }) => {
    if (search.application) {
      throw redirect({
        to: "/listings/$listingId/candidates/$applicationId",
        params: { listingId: params.listingId, applicationId: search.application },
        replace: true,
      });
    }
  },
  component: function CandidatesRoute() {
    const { listingId } = candidatesRoute.useParams();
    const { application: _, export: exported, page: __, ...search } = candidatesRoute.useSearch();
    return <Protected><CandidatesPage key={listingId} listingId={listingId} exported={exported} {...search} /></Protected>;
  },
});

const CandidatePage = lazy(() => import("./routes/candidate").then((m) => ({ default: m.CandidatePage })));
const TABS = ["resume_analysis", "take_home", "online_assessment", "ai_interview", "details"] as const;

const candidateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId/candidates/$applicationId",
  validateSearch: (s: Record<string, unknown>): { tab?: (typeof TABS)[number] } =>
    TABS.includes(s.tab as never) ? { tab: s.tab as (typeof TABS)[number] } : {},
  component: function CandidateRoute() {
    const { listingId, applicationId } = candidateRoute.useParams();
    const { tab } = candidateRoute.useSearch();
    return <Protected><CandidatePage key={applicationId} listingId={listingId} applicationId={applicationId} tab={tab} /></Protected>;
  },
});

const OutcomePage = lazy(() => import("./routes/outcome").then((m) => ({ default: m.OutcomePage })));
const OutcomeCandidatePage = lazy(() => import("./routes/outcome").then((m) => ({ default: m.OutcomeCandidatePage })));

const outcomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId/outcome",
  component: function OutcomeRoute() {
    const { listingId } = outcomeRoute.useParams();
    return <Protected><OutcomePage listingId={listingId} /></Protected>;
  },
});

const outcomeCandidateRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId/outcome/$applicationId",
  component: function OutcomeCandidateRoute() {
    const { listingId, applicationId } = outcomeCandidateRoute.useParams();
    return <Protected><OutcomeCandidatePage key={applicationId} listingId={listingId} applicationId={applicationId} /></Protected>;
  },
});

const AnalyticsPage = lazy(() => import("./routes/analytics").then((m) => ({ default: m.AnalyticsPage })));
const ListingAnalyticsPage = lazy(() => import("./routes/analytics").then((m) => ({ default: m.ListingAnalyticsPage })));

const listingAnalyticsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/listings/$listingId/analytics",
  component: function ListingAnalyticsRoute() {
    const { listingId } = listingAnalyticsRoute.useParams();
    return <Protected><ListingAnalyticsPage key={listingId} listingId={listingId} /></Protected>;
  },
});

const ReportsPage = lazy(() => import("./routes/reports").then((m) => ({ default: m.ReportsPage })));
const ReportPage = lazy(() => import("./routes/reports").then((m) => ({ default: m.ReportPage })));

const reportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reports/$reportId",
  component: function ReportRoute() {
    const { reportId } = reportRoute.useParams();
    return <Protected><ReportPage key={reportId} reportId={reportId} /></Protected>;
  },
});

const signInRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn, validateSearch: validateAuthSearch });
const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sign-up",
  component: function SignUp() {
    const navigate = useNavigate();
    return <SignUpPage tagline={TAGLINE} onDone={() => void navigate({ to: "/" })} />;
  },
});
const TeamPage = lazy(() => import("./routes/team").then((m) => ({ default: m.TeamPage })));
const PlanPage = lazy(() => import("./routes/plan").then((m) => ({ default: m.PlanPage })));
const PlatformPage = lazy(() => import("./routes/platform").then((m) => ({ default: m.PlatformPage })));
const PreferencesPage = lazy(() => import("./routes/preferences").then((m) => ({ default: m.PreferencesPage })));

const supportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/support",
  validateSearch: (s: Record<string, unknown>): { topic?: SupportTopic } => {
    const topic = supportTopic(s.topic);
    return topic ? { topic } : {};
  },
  component: function Support() {
    const { topic } = supportRoute.useSearch();
    return (
      <Protected>
        <SupportPage topic={topic} />
      </Protected>
    );
  },
});

const supportRequestRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/support/$requestId",
  component: function SupportRequest() {
    const { requestId } = supportRequestRoute.useParams();
    return (
      <Protected>
        <SupportRequestPage key={requestId} requestId={requestId} />
      </Protected>
    );
  },
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: "/preferences", component: () => <Protected><PreferencesPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => <Protected><ListingsPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/listings/new", component: () => <Protected><NewListingPage /></Protected> }),
  listingRoute,
  candidatesRoute,
  candidateRoute,
  outcomeRoute,
  outcomeCandidateRoute,
  listingAnalyticsRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/analytics", component: () => <Protected><AnalyticsPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/reports", component: () => <Protected><ReportsPage /></Protected> }),
  reportRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/plan", component: () => <Protected><PlanPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/notifications", component: () => <Protected><NotificationsPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/platform", component: () => <Protected><PlatformPage /></Protected> }),
  supportRoute,
  supportRequestRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/team", component: () => <Protected><TeamPage /></Protected> }),
  createRoute({ getParentRoute: () => rootRoute, path: "/reset-password", component: () => <ResetPasswordPage tagline={TAGLINE} marketingUrl={APP_URLS.marketing} /> }),
  signInRoute,
  signUpRoute,
]);

export const router = createRouter({
  routeTree,
  // The marker beside the current page slides to the next one (packages/ui/src/styles/motion.css).
  defaultViewTransition: true,
  defaultNotFoundComponent: () => <NotFoundScreen homeHref="/" homeLabel="Go to Home" />,
  defaultErrorComponent: ({ error }) => <CrashScreen error={error} homeHref="/" homeLabel="Go to Home" />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
