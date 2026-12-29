import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink, useNavigate, useRouterState } from "@tanstack/react-router";
import { Bell, ChartColumn, FileText, Gauge, LayoutDashboard, Plus, Users } from "lucide-react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { useEffect } from "react";

import { AppShell, type AppShellProps, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { NotificationBell, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { Progress } from "@hirevine/ui/components/progress";
import { authFetch, unwrap } from "@hirevine/web-core";
import { refreshSoon, useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { api, auth } from "../api";
import { FoldSidebar, forgetSidebar, sidebarFor } from "../components/fold-sidebar";
import { AssistantButton, AssistantDock, useAssistant } from "../components/pipeline-assistant";
import { API_URL } from "../env";
import { forgetChats } from "../lib/chats";

export const fetcher = authFetch(auth);

/** Links from the shell and from notifications. A link can carry a query, which the router takes as a
 *  search object; a notification's link also reports the click, so opening it marks it read. */
export const NoteLink: ComponentType<ComponentProps<LinkComponent> & ComponentProps<NotificationLink>> = ({ href, children, ...props }) => {
  const [to, query] = href.split("?", 2);
  const search = query ? Object.fromEntries(new URLSearchParams(query)) : undefined;
  return (
    // Exact: a page's own link says it's the current page, and the links to the pages above it don't.
    <RouterLink to={to} search={search as never} activeOptions={{ exact: true }} {...props}>
      {children}
    </RouterLink>
  );
};
const Link: LinkComponent = NoteLink;

/** New applications and scores arrive live: the bell updates and whatever is on screen refetches (the board,
 *  a candidate's page and reports, listings, analytics). */
function Alerts() {
  const queryClient = useQueryClient();
  const n = useNotifications({
    baseUrl: API_URL || window.location.origin,
    fetch: fetcher,
    onNotification: () =>
      // The builder's conversation is the exception: it's live already, and fetching it is a write.
      refreshSoon(() => void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "thread" })),
  });
  return (
    <NotificationBell
      items={n.items}
      unread={n.unread}
      live={n.live}
      onMarkAllRead={() => void n.markAllRead()}
      onOpen={(item) => (item.read ? undefined : void n.markRead([item.id]))}
      Link={NoteLink}
    />
  );
}

/** How much of the plan's listings are used, always in view. */
function PlanMeter() {
  const u = useQuery({ queryKey: ["plan"], queryFn: () => unwrap(api.GET("/v1/plan/usage")) }).data;
  if (!u) return null;
  return (
    <RouterLink to="/plan" className="block rounded-lg border bg-background p-3 text-xs outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="mb-2 flex justify-between gap-2">
        <span className="font-medium">{u.plan_name} plan</span>
        <span className="text-muted-foreground tabular-nums">{u.listings_used} of {u.listings_quota} listings</span>
      </span>
      <Progress className="h-1.5" value={u.listings_quota ? Math.min(100, (u.listings_used / u.listings_quota) * 100) : 100} aria-label={`${u.listings_used} of ${u.listings_quota} listings used`} />
    </RouterLink>
  );
}

/** The manager app's shell: a sidebar with the app's pages and how much of the plan is used, the user menu and a top bar.
 *  On a listing's pages the sidebar folds to icons when the listing opens.
 *  `assistant` is a listing: its candidate chat sits on the left of the page, or opens from the top bar. */
export function ManagerShell({ title, tabTitle, crumbs, actions, head, subheader, full, fill, assistant, foot, children }: Pick<AppShellProps, "title" | "tabTitle" | "crumbs" | "actions" | "head" | "subheader" | "full" | "fill" | "children"> & {
  assistant?: string;
  /** Pinned under the page, on every screen size. */
  foot?: ReactNode;
}) {
  const state = useAuth();
  const chat = useAssistant();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // From the address, so the loading screen between a listing's pages counts as one of them.
  const listing = path.match(/^\/listings\/([0-9a-f-]{36})/)?.[1];
  const navigate = useNavigate();
  // Any other page ends the visit: the listing folds the sidebar again next time.
  useEffect(() => { if (!listing) forgetSidebar(); }, [listing]);
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product={user.workspace?.name ?? "Hiring"}
      title={title}
      tabTitle={tabTitle}
      crumbs={crumbs}
      head={head}
      actions={
        <>
          {assistant ? <AssistantButton assistant={chat} /> : null}
          {actions}
          <Alerts />
        </>
      }
      subheader={subheader}
      full={full}
      fill={fill}
      beside={(page) => (
        <>
          {listing ? <FoldSidebar key={listing} listingId={listing} /> : null}
          {assistant ? <AssistantDock listingId={assistant} owner={user.id} assistant={chat}>{page}</AssistantDock> : page}
          {foot}
        </>
      )}
      defaultOpen={sidebarFor(listing).open}
      onOpenChange={(open) => { if (listing) sidebarFor(listing).open = open; }}
      Link={Link}
      create={{ title: "New listing", href: "/listings/new", icon: Plus }}
      aside={<PlanMeter />}
      nav={[
        { title: "Home", href: "/", icon: LayoutDashboard, group: "Hiring", active: path === "/" || path.startsWith("/listings") },
        { title: "Analytics", href: "/analytics", icon: ChartColumn, group: "Hiring", active: path === "/analytics" },
        { title: "Reports", href: "/reports", icon: FileText, group: "Hiring", active: path.startsWith("/reports") },
        { title: "Notifications", href: "/notifications", icon: Bell, group: "Workspace", active: path === "/notifications" },
        { title: "Plan", href: "/plan", icon: Gauge, group: "Workspace", active: path === "/plan" },
        ...(user.workspace?.role === "admin" ? [{ title: "Team", href: "/team", icon: Users, group: "Workspace", active: path === "/team" }] : []),
      ]}
      user={{ name: user.display_name, email: user.email }}
      support={{ href: "/support", active: path.startsWith("/support") }}
      onSignOut={() => {
        forgetChats();
        // Leave the page first, so the next person to sign in here isn't sent back to it.
        void navigate({ to: "/sign-in" }).then(() => auth.signOut());
      }}
    >
      {children}
    </AppShell>
  );
}
