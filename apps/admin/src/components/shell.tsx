import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { Activity, BookOpen, ChartNoAxesColumn, BriefcaseBusiness, Building2, Gauge, Inbox, KanbanSquare, LifeBuoy, ScrollText, Sparkles, Ticket, Users, Workflow } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type Crumb, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { useAuth } from "@hirevine/web-core/react";
import { unwrap } from "@hirevine/web-core";

import { api, auth } from "../api";

const Link: LinkComponent = ({ href, children, ...rest }) => {
  const [to, query] = href.split("?", 2);
  const search = query ? Object.fromEntries(new URLSearchParams(query)) : undefined;
  return (
    <RouterLink to={to} search={search as never} {...rest}>
      {children}
    </RouterLink>
  );
};

const NAV = [
  { title: "Overview", href: "/", icon: Gauge },
  { title: "Support", href: "/support", icon: LifeBuoy },
  { title: "Enquiries", href: "/enquiries", icon: Inbox },
  { title: "Site visits", href: "/site", icon: ChartNoAxesColumn },
  { title: "Users", href: "/users", icon: Users },
  { title: "Organisations", href: "/workspaces", icon: Building2 },
  { title: "Invites", href: "/invites", icon: Ticket },
  { title: "Listings", href: "/listings", icon: BriefcaseBusiness },
  { title: "AI usage", href: "/ai-usage", icon: Sparkles },
  { title: "Jobs", href: "/jobs", icon: Workflow },
  { title: "Audit log", href: "/audit", icon: ScrollText },
  { title: "Roadmap", href: "/engineering/roadmap", icon: KanbanSquare, group: "Engineering" },
  { title: "Docs", href: "/engineering/docs", icon: BookOpen, group: "Engineering" },
  { title: "Observability", href: "/engineering/observability", icon: Activity, group: "Engineering" },
] as const;

/** How many support requests wait on us, kept fresh on every admin page. */
export function useSupportWaiting() {
  const state = useAuth();
  const summary = useQuery({
    queryKey: ["support", "summary"],
    queryFn: () => unwrap(api.GET("/v1/admin/support/summary")),
    refetchInterval: 30_000,
    enabled: state.status === "signed-in",
  });
  return summary.data?.open ?? 0;
}

/** How many enquiries from hiring teams nobody has followed up yet. */
function useNewEnquiries() {
  const state = useAuth();
  const summary = useQuery({
    queryKey: ["enquiries", "summary"],
    queryFn: () => unwrap(api.GET("/v1/admin/enquiries/summary")),
    refetchInterval: 60_000,
    enabled: state.status === "signed-in",
  });
  return summary.data?.new ?? 0;
}

/** Vendor health and limits, recent deployments and workflow runs. The server keeps each vendor's answer for five
 *  minutes, so asking from every page costs little, and a limit shows in the sidebar wherever an admin is. */
export function useObservability() {
  const state = useAuth();
  return useQuery({
    queryKey: ["observability"],
    queryFn: () => unwrap(api.GET("/v1/admin/observability")),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    enabled: state.status === "signed-in",
  });
}

/** The admin app's shell: one sidebar entry per area, the user menu and a top bar. */
export function AdminShell({ title, crumbs, actions, fill, children }: { title: string; crumbs?: Crumb[]; actions?: ReactNode; fill?: boolean; children: ReactNode }) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const counts: Record<string, { count: number; countLabel: string }> = {
    "/support": { count: useSupportWaiting(), countLabel: "waiting on us" },
    "/enquiries": { count: useNewEnquiries(), countLabel: "new" },
    "/engineering/observability": { count: useObservability().data?.problems.length ?? 0, countLabel: "need a look" },
  };
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Admin"
      title={title}
      crumbs={crumbs}
      actions={actions}
      fill={fill}
      Link={Link}
      nav={NAV.map((n) => ({ ...n, active: n.href === "/" ? path === "/" : path.startsWith(n.href), ...counts[n.href] }))}
      user={{ name: user.display_name, email: user.email, subtitle: "Admin" }}
      onSignOut={() => void auth.signOut()}
    >
      {children}
    </AppShell>
  );
}

/** A line of context under the page's title, with the page's filters beside it. */
export function PageIntro({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <p className="text-muted-foreground">{children}</p>
      {aside}
    </div>
  );
}
