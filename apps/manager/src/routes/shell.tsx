import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { BriefcaseBusiness, ChartColumn, Gauge } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { NotificationBell, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { authFetch } from "@hirevine/web-core";
import { refreshSoon, useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";
import { AssistantDock, forgetChats } from "../components/pipeline-assistant";
import { API_URL } from "../env";

export const fetcher = authFetch(auth);

/** Links from the shell and from notifications. A link can carry a query, which the router takes as a
 *  search object; a notification's link also reports the click, so opening it marks it read. */
export const NoteLink: NotificationLink = ({ href, className, children, onClick }) => {
  const [to, query] = href.split("?", 2);
  const search = query ? Object.fromEntries(new URLSearchParams(query)) : undefined;
  return (
    <RouterLink to={to} search={search as never} className={className} onClick={onClick}>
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

/** The manager app's shell: sidebar with Listings, Analytics and Plan, the user menu and a top bar.
 *  `assistant` is a listing: its candidate chat is docked on the right. */
export function ManagerShell({ title, actions, fill, assistant, children }: {
  title: string; actions?: ReactNode; fill?: boolean; assistant?: string; children: ReactNode;
}) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Hiring"
      title={title}
      actions={
        <>
          {actions}
          <Bell />
        </>
      }
      fill={fill || !!assistant}
      Link={Link}
      nav={[
        { title: "Listings", href: "/", icon: BriefcaseBusiness, active: path === "/" || (path.startsWith("/listings") && !path.endsWith("/analytics")) },
        { title: "Analytics", href: "/analytics", icon: ChartColumn, active: path === "/analytics" || path.endsWith("/analytics") },
        { title: "Plan", href: "/plan", icon: Gauge, active: path === "/plan" },
      ]}
      user={{ name: user.display_name, email: user.email, subtitle: user.workspace?.name }}
      onSignOut={() => {
        forgetChats();
        void auth.signOut();
      }}
    >
      {assistant ? (
        <AssistantDock listingId={assistant} owner={user.id}>
          {fill ? children : <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-8">{children}</div>}
        </AssistantDock>
      ) : (
        children
      )}
    </AppShell>
  );
}
