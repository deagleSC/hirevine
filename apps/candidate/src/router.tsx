import { createRootRoute, createRoute, createRouter, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, type ReactNode } from "react";

import { Skeleton } from "@hirevine/ui/components/skeleton";
import { supportTopic, type SupportTopic } from "@hirevine/ui/blocks/support";
import { safeRedirect, validateAuthSearch } from "@hirevine/web-core";
import { pageSearch } from "@hirevine/web-core/pages";
import { AuthPage, CrashScreen, NotFoundScreen, ResetPasswordPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { ApplicationPage } from "./routes/application";
import { HomePage } from "./routes/home";
import { JobBoardPage, JobPage, type JobSearch } from "./routes/jobs";
import { NotificationsPage } from "./routes/notifications";
import { PreferencesPage } from "./routes/preferences";
import { CandidateShell } from "./routes/shell";
import { SupportPage, SupportRequestPage } from "./routes/support";

// Each task downloads when it's opened: the interview alone carries a voice library larger than the rest of the app.
const ApplyPage = lazy(() => import("./routes/apply").then((m) => ({ default: m.ApplyPage })));
const AssessmentPage = lazy(() => import("./routes/assessment").then((m) => ({ default: m.AssessmentPage })));
const InterviewPage = lazy(() => import("./routes/interview").then((m) => ({ default: m.InterviewPage })));
const TakeHomePage = lazy(() => import("./routes/takehome").then((m) => ({ default: m.TakeHomePage })));

const TAGLINE = "Track every stage of your application and receive feedback based on your own work.";

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const navigate = useNavigate();
  const { redirect } = signInRoute.useSearch();
  return (
    <AuthPage
      mode="sign-in"
      role="candidate"
      tagline={TAGLINE}
      title="Sign in to Hirevine"
      description="Track your applications and next steps."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: safeRedirect(redirect) })}
      switchLink={
        <>
          New to Hirevine?{" "}
          <Link to="/sign-up" search={{ redirect }} className="text-link hover:opacity-80">
            Create an account
          </Link>
        </>
      }
    />
  );
}

function SignUp() {
  const navigate = useNavigate();
  const { redirect } = signUpRoute.useSearch();
  return (
    <AuthPage
      mode="sign-up"
      role="candidate"
      tagline={TAGLINE}
      title="Create a candidate account"
      description="Free for candidates."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: safeRedirect(redirect) })}
      switchLink={
        <>
          Already have an account?{" "}
          <Link to="/sign-in" search={{ redirect }} className="text-link hover:opacity-80">
            Sign in
          </Link>
        </>
      }
    />
  );
}

/** While a page's code downloads: the shell stays, so nothing flashes to an empty screen. */
function Loading() {
  return (
    <CandidateShell title="Loading">
      <div className="flex flex-col gap-3" role="status" aria-label="Loading the page">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40" />
      </div>
    </CandidateShell>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(
    () => void navigate({ to: "/sign-in", search: { redirect: window.location.pathname } }),
    [navigate],
  );
  return (
    <RoleGate role="candidate" urls={APP_URLS} onSignedOut={toSignIn}>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </RoleGate>
  );
}

const signInRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn, validateSearch: validateAuthSearch });
const signUpRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-up", component: SignUp, validateSearch: validateAuthSearch });

const jobsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/jobs",
  validateSearch: (s: Record<string, unknown>): JobSearch & { page?: number } => ({
    ...(typeof s.q === "string" && s.q ? { q: s.q } : {}),
    ...(typeof s.city === "string" && s.city ? { city: s.city } : {}),
    ...pageSearch(s),
  }),
  component: function Jobs() {
    const { q, city } = jobsRoute.useSearch();
    return <JobBoardPage q={q} city={city} />;
  },
});

const jobRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/jobs/$listingId",
  component: function Job() {
    const { listingId } = jobRoute.useParams();
    return <JobPage listingId={listingId} />;
  },
});

const applyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/jobs/$listingId/apply",
  component: function Apply() {
    const { listingId } = applyRoute.useParams();
    return (
      <Protected>
        <ApplyPage listingId={listingId} />
      </Protected>
    );
  },
});

const applicationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/applications/$applicationId",
  component: function Application() {
    const { applicationId } = applicationRoute.useParams();
    return (
      <Protected>
        <ApplicationPage key={applicationId} applicationId={applicationId} />
      </Protected>
    );
  },
});

const assessmentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/applications/$applicationId/assessment",
  component: function Assessment() {
    const { applicationId } = assessmentRoute.useParams();
    return (
      <Protected>
        <AssessmentPage applicationId={applicationId} />
      </Protected>
    );
  },
});

const takeHomeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/applications/$applicationId/take-home",
  component: function TakeHome() {
    const { applicationId } = takeHomeRoute.useParams();
    return (
      <Protected>
        <TakeHomePage applicationId={applicationId} />
      </Protected>
    );
  },
});

const interviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/applications/$applicationId/interview",
  component: function Interview() {
    const { applicationId } = interviewRoute.useParams();
    return (
      <Protected>
        <InterviewPage applicationId={applicationId} />
      </Protected>
    );
  },
});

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
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => (
      <Protected>
        <HomePage />
      </Protected>
    ),
  }),
  supportRoute,
  supportRequestRoute,
  createRoute({ getParentRoute: () => rootRoute, path: "/reset-password", component: () => <ResetPasswordPage tagline={TAGLINE} marketingUrl={APP_URLS.marketing} /> }),
  signInRoute,
  signUpRoute,
  jobsRoute,
  jobRoute,
  applyRoute,
  applicationRoute,
  assessmentRoute,
  takeHomeRoute,
  interviewRoute,
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/notifications",
    component: () => (
      <Protected>
        <NotificationsPage />
      </Protected>
    ),
  }),
]);

export const router = createRouter({
  routeTree,
  // The marker beside the current page slides to the next one (packages/ui/src/styles/motion.css).
  defaultViewTransition: true,
  defaultNotFoundComponent: () => <NotFoundScreen homeHref="/jobs" homeLabel="View open roles" />,
  defaultErrorComponent: ({ error }) => <CrashScreen error={error} homeHref="/jobs" homeLabel="View open roles" />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
