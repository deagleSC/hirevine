import { createRootRoute, createRoute, createRouter, Outlet, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, type ReactNode } from "react";

import { AuthPage, NotFoundScreen, RoleGate } from "@hirevine/web-core/screens";

import { AdminShell } from "./components/shell";
import { QueryState } from "./components/states";
import { APP_URLS } from "./env";
import { AiUsagePage } from "./routes/ai-usage";
import { AuditPage } from "./routes/audit";
import { EnquiriesPage, type EnquiryFilter } from "./routes/enquiries";
import { EnquiryPage } from "./routes/enquiry";
import { HomePage } from "./routes/home";
import { InvitesPage } from "./routes/invites";
import { JobsPage } from "./routes/jobs";
import { ListingsPage } from "./routes/listings";
import { SitePage } from "./routes/site";
import { SupportPage, type SupportFilter } from "./routes/support";
import { SupportRequestPage } from "./routes/support-request";
import { UsersPage } from "./routes/users";
import { WorkspacePage } from "./routes/workspace";
import { WorkspacesPage } from "./routes/workspaces";

// The Engineering section loads when it's opened: most visits to this app never need it.
const RoadmapPage = lazy(() => import("./routes/roadmap").then((m) => ({ default: m.RoadmapPage })));
const ObservabilityPage = lazy(() => import("./routes/observability").then((m) => ({ default: m.ObservabilityPage })));
const DocsPage = lazy(() => import("./routes/docs").then((m) => ({ default: m.DocsPage })));
const DocPage = lazy(() => import("./routes/doc").then((m) => ({ default: m.DocPage })));

const Heavy = ({ children }: { children: ReactNode }) => (
  <Suspense fallback={<AdminShell title="Engineering"><QueryState isPending error={null} label="this page" /></AdminShell>}>{children}</Suspense>
);

const TAGLINE = "Operations for Hirevine.";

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

function Protected({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const toSignIn = useCallback(() => void navigate({ to: "/sign-in" }), [navigate]);
  return (
    <RoleGate role="admin" urls={APP_URLS} onSignedOut={toSignIn}>
      {children}
    </RoleGate>
  );
}

const page = (path: string, Page: () => ReactNode) =>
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
  validateSearch: (s: Record<string, unknown>): { action?: string } => (typeof s.action === "string" ? { action: s.action } : {}),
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
  validateSearch: (s: Record<string, unknown>): { show?: SupportFilter } =>
    SUPPORT_FILTERS.includes(s.show as never) ? { show: s.show as SupportFilter } : {},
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
  validateSearch: (s: Record<string, unknown>): { show?: EnquiryFilter } =>
    ENQUIRY_FILTERS.includes(s.show as never) ? { show: s.show as EnquiryFilter } : {},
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

const docRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/engineering/docs/read/$",
  component: function DocRoute() {
    const { _splat } = docRoute.useParams();
    return <Protected><Heavy><DocPage key={_splat} path={_splat ?? ""} /></Heavy></Protected>;
  },
});

const docsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/engineering/docs",
  validateSearch: (s: Record<string, unknown>): { q?: string } => (typeof s.q === "string" && s.q ? { q: s.q } : {}),
  component: function DocsRoute() {
    const { q } = docsRoute.useSearch();
    const navigate = useNavigate();
    return (
      <Protected>
        <Heavy>
          <DocsPage q={q ?? ""} onSearch={(next) => void navigate({ to: "/engineering/docs", search: next ? { q: next } : {}, replace: true })} />
        </Heavy>
      </Protected>
    );
  },
});

const routeTree = rootRoute.addChildren([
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
  page("/jobs", JobsPage),
  auditRoute,
  page("/engineering/roadmap", () => <Heavy><RoadmapPage /></Heavy>),
  docsRoute,
  docRoute,
  page("/engineering/observability", () => <Heavy><ObservabilityPage /></Heavy>),
  createRoute({ getParentRoute: () => rootRoute, path: "/sign-in", component: SignIn }),
]);

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <NotFoundScreen homeHref="/" homeLabel="Go to the overview" />,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
