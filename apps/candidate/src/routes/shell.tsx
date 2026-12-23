import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { House, Search } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type Crumb, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { HirevineMark } from "@hirevine/ui/blocks/hirevine-mark";
import { NotificationBell, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { Button } from "@hirevine/ui/components/button";
import { useTabTitle } from "@hirevine/ui/hooks/use-tab-title";
import { authFetch } from "@hirevine/web-core";
import { refreshSoon, useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { API_URL } from "../env";
import { auth } from "../api";

export const fetcher = authFetch(auth);

export const Link: LinkComponent = ({ href, className, children }) => (
  <RouterLink to={href} className={className}>
    {children}
  </RouterLink>
);

/** Notification links: a router link that also reports the click, so opening one marks it read. */
export const NoteLink: NotificationLink = ({ href, className, children, onClick }) => (
  <RouterLink to={href} className={className} onClick={onClick}>
    {children}
  </RouterLink>
);

function Bell() {
  const queryClient = useQueryClient();
  const n = useNotifications({
    baseUrl: API_URL || window.location.origin,
    fetch: fetcher,
    // Whatever is on screen: the tracker, a stage's page or the outcome.
    onNotification: () => refreshSoon(() => void queryClient.invalidateQueries()),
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

/** The candidate app's shell: My applications and Find jobs, notifications in the top bar. */
export function CandidateShell({ title, tabTitle, crumbs, actions, children, fill }: { title: string; tabTitle?: string; crumbs?: Crumb[]; actions?: ReactNode; children: ReactNode; fill?: boolean }) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Candidate"
      title={title}
      tabTitle={tabTitle}
      crumbs={crumbs}
      Link={Link}
      fill={fill}
      actions={
        <>
          {actions}
          <Bell />
        </>
      }
      nav={[
        { title: "My applications", href: "/", icon: House, active: path === "/" || path.startsWith("/applications") },
        { title: "Find jobs", href: "/jobs", icon: Search, active: path.startsWith("/jobs") },
      ]}
      user={{ name: user.display_name, email: user.email }}
      onSignOut={() => void auth.signOut()}
    >
      {children}
    </AppShell>
  );
}

/** Public pages (the job board and job pages): the candidate shell when signed in as a candidate,
 *  otherwise a top bar with sign-in. */
export function PublicShell({ title, tabTitle, crumbs, children }: { title: string; tabTitle?: string; crumbs?: Crumb[]; children: ReactNode }) {
  const state = useAuth();
  useTabTitle(tabTitle ?? title);
  if (state.status === "signed-in" && state.user.role === "candidate") {
    return <CandidateShell title={title} tabTitle={tabTitle} crumbs={crumbs}>{children}</CandidateShell>;
  }
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 md:px-8">
        <RouterLink to="/jobs" className="flex items-center gap-2">
          <HirevineMark size={28} className="rounded-md" />
          <span className="font-heading font-semibold">Hirevine</span>
          <span className="text-sm text-muted-foreground">Jobs</span>
        </RouterLink>
        <div className="ml-auto flex items-center gap-2">
          {state.status === "loading" ? null : (
            <>
              <Button asChild variant="ghost" size="sm">
                <RouterLink to="/sign-in">Sign in</RouterLink>
              </Button>
              <Button asChild size="sm">
                <RouterLink to="/sign-up">Create account</RouterLink>
              </Button>
            </>
          )}
        </div>
      </header>
      <main className="flex-1 p-4 md:p-8">
        <h1 className="sr-only">{title}</h1>
        {children}
      </main>
    </div>
  );
}
