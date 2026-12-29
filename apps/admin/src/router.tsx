import { createRootRoute, createRoute, createRouter, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, type ComponentType, type ReactNode } from "react";

import { Skeleton } from "@hirevine/ui/components/skeleton";
import { pageSearch } from "@hirevine/web-core/pages";
import { AuthPage, CrashScreen, NotFoundScreen, RoleGate } from "@hirevine/web-core/screens";

import { AdminShell } from "./components/shell";
import { APP_URLS } from "./env";
import { AuditPage } from "./routes/audit";
import { EnquiriesPage, type EnquiryFilter } from "./routes/enquiries";
import { EnquiryPage } from "./routes/enquiry";
import { HomePage } from "./routes/home";
import { IntegrationsPage } from "./routes/integrations";
import { InvitesPage } from "./routes/invites";
import { ListingsPage } from "./routes/listings";
import { ObservabilityPage } from "./routes/observability";
import { PreferencesPage } from "./routes/preferences";
import { ReleasesPage } from "./routes/releases";
import { ServicesPage } from "./routes/services";
import { SupportPage, type SupportFilter } from "./routes/support";
import { SupportRequestPage } from "./routes/support-request";
import { UsersPage } from "./routes/users";
import { WorkspacePage } from "./routes/workspace";
import { WorkspacesPage } from "./routes/workspaces";

// The pages that draw charts, whose library is most of what they weigh.
const AiUsagePage = lazy(() => import("./routes/ai-usage").then((m) => ({ default: m.AiUsagePage })));
const SitePage = lazy(() => import("./routes/site").then((m) => ({ default: m.SitePage })));

const TAGLINE = ["Operations for Hirevine.", "For administrators only."] as const;

const rootRoute = createRootRoute({ component: Outlet });

function SignIn() {
  const navigate = useNavigate();
  return (
    <AuthPage
      mode="sign-in"
      role="admin"
      tagline={TAGLINE}
      title="Admin sign-in"
      description="Administrator accounts are created by the Hirevine team."
      marketingUrl={APP_URLS.marketing}
      onDone={() => void navigate({ to: "/" })}
    />
  );
}

/** While a page's code downloads: the shell stays, so nothing flashes to an empty screen. */
function Loading() {
  return (
    <AdminShell title="Loading">
      <div className="flex flex-col gap-3" role="status" aria-label="Loading the page">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40" />
      </div>
    </AdminShell>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="admin" urls={APP_URLS} onSignedOut={toSignIn}>
      <Suspense fallback={<Loading />}>{children}</Suspense>
    </RoleGate>
  );
}

const page = (path: string, Page: ComponentType) =>
  createRoute({ getParentRoute: () => rootRoute, path, component: () => <Protected><Page /></Protected> });

const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/workspaces/$workspaceId",
  component: function WorkspaceRoute() {
    const { workspaceId } = workspaceRoute.useParams();
    return <Protected><WorkspacePage key={workspaceId} workspaceId={workspaceId} /></Protected>;
  },
});

const auditRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/audit",
  validateSearch: (s: Record<string, unknown>): { action?: string; page?: number } => ({ ...(typeof s.action === "string" ? { action: s.action } : {}), ...pageSearch(s) }),
  component: function AuditRoute() {
    const { action } = auditRoute.useSearch();
    const navigate = useNavigate();
    return (
      <Protected>
        <AuditPage action={action ?? "all"} onAction={(a) => void navigate({ to: "/audit", search: a === "all" ? {} : { action: a } })} />
      </Protected>
    );
  },
});

const SUPPORT_FILTERS: SupportFilter[] = ["answered", "resolved", "all"];

const supportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/support",
  validateSearch: (s: Record<string, unknown>): { show?: SupportFilter; page?: number } => ({
    ...(SUPPORT_FILTERS.includes(s.show as never) ? { show: s.show as SupportFilter } : {}),
    ...pageSearch(s),
  }),
  component: function SupportRoute() {
    const { show } = supportRoute.useSearch();
    const navigate = useNavigate();
    return (
      <Protected>
        <SupportPage show={show ?? "open"} onShow={(f) => void navigate({ to: "/support", search: f === "open" ? {} : { show: f } })} />
      </Protected>
    );
  },
});

const supportRequestRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/support/$requestId",
  component: function SupportRequestRoute() {
    const { requestId } = supportRequestRoute.useParams();
    return <Protected><SupportRequestPage key={requestId} requestId={requestId} /></Protected>;
  },
});

const ENQUIRY_FILTERS: EnquiryFilter[] = ["contacted", "invited", "closed", "all"];

const enquiriesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/enquiries",
  validateSearch: (s: Record<string, unknown>): { show?: EnquiryFilter; page?: number } => ({
    ...(ENQUIRY_FILTERS.includes(s.show as never) ? { show: s.show as EnquiryFilter } : {}),
    ...pageSearch(s),
  }),
  component: function EnquiriesRoute() {
    const { show } = enquiriesRoute.useSearch();
    const navigate = useNavigate();
    return (
      <Protected>
        <EnquiriesPage show={show ?? "new"} onShow={(f) => void navigate({ to: "/enquiries", search: f === "new" ? {} : { show: f } })} />
      </Protected>
    );
  },
});

const enquiryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/enquiries/$enquiryId",
  component: function EnquiryRoute() {
    const { enquiryId } = enquiryRoute.useParams();
    return <Protected><EnquiryPage key={enquiryId} enquiryId={enquiryId} /></Protected>;
  },
});

const siteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/site",
  validateSearch: (s: Record<string, unknown>): { week?: string } =>
    typeof s.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.week) ? { week: s.week } : {},
  component: function SiteRoute() {
    const { week } = siteRoute.useSearch();
    const navigate = useNavigate();
    return (
      <Protected>
        <SitePage week={week} onWeek={(next) => void navigate({ to: "/site", search: next ? { week: next } : {} })} />
      </Protected>
    );
  },
});

// Old addresses, in bookmarks and in links people have shared.
const moved = (path: string, to: "/observability" | "/observability/services") =>
  createRoute({ getParentRoute: () => rootRoute, path, beforeLoad: () => { throw redirect({ to, replace: true }); } });

const routeTree = rootRoute.addChildren([
  page("/preferences", PreferencesPage),
  page("/", HomePage),
  supportRoute,
  supportRequestRoute,
  enquiriesRoute,
  enquiryRoute,
  siteRoute,
  page("/users", UsersPage),
  page("/workspaces", WorkspacesPage),
  workspaceRoute,
  page("/invites", InvitesPage),
  page("/listings", ListingsPage),
  page("/ai-usage", AiUsagePage),
  auditRoute,
  page("/observability", ObservabilityPage),
  page("/observability/integrations", IntegrationsPage),
  page("/observability/services", ServicesPage),
  page("/observability/releases", ReleasesPage),
  moved("/jobs", "/observability/services"),
  moved("/engineering/observability", "/observability"),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn }),
]);

export const router = createRouter({
  routeTree,
  // The marker beside the current page slides to the next one (packages/ui/src/styles/motion.css).
  defaultViewTransition: true,
  defaultNotFoundComponent: () => <NotFoundScreen homeHref="/" homeLabel="Go to overview" />,
  defaultErrorComponent: ({ error }) => <CrashScreen error={error} homeHref="/" homeLabel="Go to overview" />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
