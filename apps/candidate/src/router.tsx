import { createRootRoute, createRoute, createRouter, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useCallback, type ReactNode } from "react";

import { supportTopic, type SupportTopic } from "@hirevine/ui/blocks/support";
import { safeRedirect, validateAuthSearch } from "@hirevine/web-core";
import { AuthPage, NotFoundScreen, ResetPasswordPage, RoleGate } from "@hirevine/web-core/screens";

import { APP_URLS } from "./env";
import { ApplicationPage } from "./routes/application";
import { ApplyPage } from "./routes/apply";
import { AssessmentPage } from "./routes/assessment";
import { HomePage } from "./routes/home";
import { InterviewPage } from "./routes/interview";
import { JobBoardPage, JobPage } from "./routes/jobs";
import { NotificationsPage } from "./routes/notifications";
import { SupportPage, SupportRequestPage } from "./routes/support";
import { TakeHomePage } from "./routes/takehome";

const TAGLINE = "Apply once, see every step, and get feedback that cites your own work.";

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
      title="Create your candidate account"
      description="Free for candidates, always."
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

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(
    () => void navigate({ to: "/sign-in", search: { redirect: window.location.pathname } }),
    [navigate],
  );
  return (
    <RoleGate role="candidate" urls={APP_URLS} onSignedOut={toSignIn}>
      {children}
    </RoleGate>
  );
}

const signInRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn, validateSearch: validateAuthSearch });
const signUpRoute = createRoute({ getParentRoute: () => rootRoute, path: "/sign-up", component: SignUp, validateSearch: validateAuthSearch });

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
        <ApplicationPage applicationId={applicationId} />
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
  createRoute({ getParentRoute: () => rootRoute, path: "/jobs", component: JobBoardPage }),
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
  defaultNotFoundComponent: () => <NotFoundScreen homeHref="/jobs" homeLabel="See open roles" />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
