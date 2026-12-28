import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink, useNavigate, useRouterState } from "@tanstack/react-router";
import { BriefcaseBusiness, ChartColumn, FileText, Gauge, Users } from "lucide-react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { useEffect } from "react";

import { AppShell, type Crumb, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { NotificationBell, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile";
import { cn } from "@hirevine/ui/lib/utils";
import { authFetch } from "@hirevine/web-core";
import { refreshSoon, useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";
import { FoldSidebar, forgetSidebar, sidebarFor } from "../components/fold-sidebar";
import { AssistantDock } from "../components/pipeline-assistant";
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
function Bell() {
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

/** The manager app's shell: sidebar with Listings, Analytics, Reports, Plan and an admin's Team, the user menu and a top bar.
 *  On a listing's pages the sidebar folds to icons when the listing opens.
 *  `assistant` is a listing: its candidate chat sits on the left of the page, or opens from the corner.
 *  `pinActions` moves the actions to a bar at the bottom of the screen on phones, where the top bar has no room. */
export function ManagerShell({ title, tabTitle, crumbs, actions, subheader, pinActions, fill, assistant, children }: {
  title: string; tabTitle?: string; crumbs?: Crumb[]; actions?: ReactNode; subheader?: ReactNode; pinActions?: boolean; fill?: boolean; assistant?: string; children: ReactNode;
}) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  // From the address, so the loading screen between a listing's pages counts as one of them.
  const listing = path.match(/^\/listings\/([0-9a-f-]{36})/)?.[1];
  const navigate = useNavigate();
  const pinned = useIsMobile() && !!pinActions && !!actions;
  // Any other page ends the visit: the listing folds the sidebar again next time.
  useEffect(() => { if (!listing) forgetSidebar(); }, [listing]);
  if (state.status !== "signed-in") return null;
  const { user } = state;
  const whole = fill || !!assistant || pinned;
  // The shell stops padding and scrolling the page once something sits beside or below it.
  const page = whole && !fill ? <div className={cn("min-h-0 flex-1 overflow-y-auto p-4 md:p-8", assistant && "pb-20 md:pb-20")}>{children}</div> : children;
  return (
    <AppShell
      product="Hiring"
      title={title}
      tabTitle={tabTitle}
      crumbs={crumbs}
      actions={
        <>
          {pinned ? null : actions}
          <Bell />
        </>
      }
      subheader={subheader}
      fill={whole}
      defaultOpen={sidebarFor(listing).open}
      onOpenChange={(open) => { if (listing) sidebarFor(listing).open = open; }}
      Link={Link}
      nav={[
        { title: "Listings", href: "/", icon: BriefcaseBusiness, active: path === "/" || path.startsWith("/listings") },
        { title: "Analytics", href: "/analytics", icon: ChartColumn, active: path === "/analytics" },
        { title: "Reports", href: "/reports", icon: FileText, active: path.startsWith("/reports") },
        { title: "Plan", href: "/plan", icon: Gauge, active: path === "/plan" },
        ...(user.workspace?.role === "admin" ? [{ title: "Team", href: "/team", icon: Users, active: path === "/team" }] : []),
      ]}
      user={{ name: user.display_name, email: user.email, subtitle: user.workspace?.name }}
      support={{ href: "/support", active: path.startsWith("/support") }}
      onSignOut={() => {
        forgetChats();
        // Leave the page first, so the next person to sign in here isn't sent back to it.
        void navigate({ to: "/sign-in" }).then(() => auth.signOut());
      }}
    >
      {listing ? <FoldSidebar key={listing} listingId={listing} /> : null}
      {assistant ? (
        <AssistantDock listingId={assistant} owner={user.id}>
          {page}
        </AssistantDock>
      ) : (
        page
      )}
      {pinned ? (
        // The candidate chat's round button floats over the bar's right end, so leave it room.
        <div className={cn("flex min-h-20 shrink-0 flex-wrap items-center gap-2 border-t bg-background px-4 py-3 [&>a]:grow [&>button]:grow", assistant && "pr-20")}>{actions}</div>
      ) : null}
    </AppShell>
  );
}
