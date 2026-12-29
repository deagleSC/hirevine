import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { Activity, BriefcaseBusiness, Building2, ChartNoAxesColumn, Gauge, Inbox, LifeBuoy, ScrollText, Sparkles, Ticket, Users } from "lucide-react";

import { AppShell, type AppShellProps, type NavItem } from "@hirevine/ui/blocks/app-shell";
import { authFetch, unwrap } from "@hirevine/web-core";
import { useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { api, auth } from "../api";
import { API_URL } from "../env";
import { AppLink } from "./link";

const fetcher = authFetch(auth);

const CUSTOMERS = "Customers";
const PLATFORM = "Platform";
const NAV = [
  { title: "Overview", href: "/", icon: Gauge },
  { title: "Observability", href: "/observability", icon: Activity },
  { title: "Support", href: "/support", icon: LifeBuoy, group: CUSTOMERS },
  { title: "Enquiries", href: "/enquiries", icon: Inbox, group: CUSTOMERS },
  { title: "Organisations", href: "/workspaces", icon: Building2, group: CUSTOMERS },
  { title: "Users", href: "/users", icon: Users, group: CUSTOMERS },
  { title: "Invitations", href: "/invites", icon: Ticket, group: CUSTOMERS },
  { title: "Listings", href: "/listings", icon: BriefcaseBusiness, group: PLATFORM },
  { title: "AI usage", href: "/ai-usage", icon: Sparkles, group: PLATFORM },
  { title: "Site visits", href: "/site", icon: ChartNoAxesColumn, group: PLATFORM },
  { title: "Audit log", href: "/audit", icon: ScrollText, group: PLATFORM },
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
export function useNewEnquiries() {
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

/** The admin app's shell: one sidebar entry per area, the user menu and a top bar. A new message in Support arrives live. */
export function AdminShell(props: Pick<AppShellProps, "title" | "tabTitle" | "crumbs" | "actions" | "head" | "full" | "fill" | "children">) {
  const state = useAuth();
  const queryClient = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const waiting = useSupportWaiting();
  const enquiries = useNewEnquiries();
  const alerts = useObservability().data?.attention.length ?? 0;
  useNotifications({
    baseUrl: API_URL || window.location.origin,
    fetch: fetcher,
    enabled: state.status === "signed-in",
    onNotification: () => void queryClient.invalidateQueries({ queryKey: ["support"] }),
  });
  const counts: Record<string, Pick<NavItem, "count" | "countLabel">> = {
    "/support": { count: waiting, countLabel: "awaiting a reply" },
    "/enquiries": { count: enquiries, countLabel: "new" },
    "/observability": { count: alerts, countLabel: "requiring action" },
  };
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Admin"
      Link={AppLink}
      nav={NAV.map((n) => ({ ...n, active: n.href === "/" ? path === "/" : path.startsWith(n.href), ...counts[n.href] }))}
      user={{ name: user.display_name, email: user.email, subtitle: "Admin" }}
      onSignOut={() => void auth.signOut()}
      {...props}
    />
  );
}
