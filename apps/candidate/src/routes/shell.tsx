import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { Bell, Building2, ListTodo, Menu, Search, ShieldCheck } from "lucide-react";

import type { LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { NotificationBell, type NotificationLink } from "@hirevine/ui/blocks/notification-bell";
import { ThemeToggle } from "@hirevine/ui/blocks/theme-toggle";
import { TopShell, type TopShellProps } from "@hirevine/ui/blocks/top-shell";
import { Button } from "@hirevine/ui/components/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@hirevine/ui/components/dropdown-menu";
import type { User } from "@hirevine/api-client";
import { authFetch } from "@hirevine/web-core";
import { refreshSoon, useNotifications } from "@hirevine/web-core/notifications";
import { useAuth } from "@hirevine/web-core/react";

import { API_URL, APP_URLS } from "../env";
import { auth } from "../api";

export const fetcher = authFetch(auth);

/** The router's link, or a plain one to another site. */
export const Link: LinkComponent = ({ href, className, children, ...rest }) => {
  if (href.startsWith("http")) return <a href={href} className={className} {...rest}>{children}</a>;
  const [to, query] = href.split("?", 2);
  return (
    <RouterLink to={to} search={(query ? Object.fromEntries(new URLSearchParams(query)) : undefined) as never} className={className} {...rest}>
      {children}
    </RouterLink>
  );
};

/** Notification links: a router link that also reports the click, so opening one marks it read. */
export const NoteLink: NotificationLink = ({ href, className, children, onClick }) => (
  <RouterLink to={href} className={className} onClick={onClick}>
    {children}
  </RouterLink>
);

type CandidateShellProps = Omit<TopShellProps, "nav" | "homeHref" | "account" | "end" | "Link">;

function SignedInShell({ user, ...page }: CandidateShellProps & { user: User }) {
  const queryClient = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const n = useNotifications({
    baseUrl: API_URL || window.location.origin,
    fetch: fetcher,
    // Whatever is on screen: the tracker, a stage's page or the outcome.
    onNotification: () => refreshSoon(() => void queryClient.invalidateQueries()),
  });
  return (
    <TopShell
      Link={Link}
      nav={[
        { title: "Jobs", href: "/jobs", icon: Search, active: path.startsWith("/jobs") },
        { title: "Applications", href: "/", icon: ListTodo, active: path === "/" || path.startsWith("/applications") },
        { title: "Notifications", short: "Inbox", href: "/notifications", icon: Bell, active: path === "/notifications", count: n.unread, phoneOnly: true },
      ]}
      end={
        // On a phone, notifications are a tab.
        <span className="max-md:hidden">
          <NotificationBell
            items={n.items}
            unread={n.unread}
            live={n.live}
            onMarkAllRead={() => void n.markAllRead()}
            onOpen={(item) => (item.read ? undefined : void n.markRead([item.id]))}
            Link={NoteLink}
          />
        </span>
      }
      account={{
        user: { name: user.display_name, email: user.email },
        preferencesHref: "/preferences",
        support: { href: "/support", active: path.startsWith("/support") },
        onSignOut: () => void auth.signOut(),
      }}
      {...page}
    />
  );
}

/** The candidate app's shell: Jobs and Applications in the top bar, or in a tab bar on phones, and notifications. */
export function CandidateShell(props: CandidateShellProps) {
  const state = useAuth();
  if (state.status !== "signed-in") return null;
  return <SignedInShell user={state.user} {...props} />;
}

const SITE = [
  { title: "Jobs", href: "/jobs", icon: Search },
  { title: "For hiring teams", href: `${APP_URLS.marketing}/hiring-teams`, icon: Building2 },
  { title: "Responsible AI", href: `${APP_URLS.marketing}/responsible-ai`, icon: ShieldCheck },
];

/** Public pages (the job board and job pages): the candidate shell when signed in as a candidate, otherwise the site's
 *  own links and a way to sign in. */
export function PublicShell(props: CandidateShellProps) {
  const state = useAuth();
  if (state.status === "signed-in" && state.user.role === "candidate") return <CandidateShell {...props} />;
  return (
    <TopShell
      Link={Link}
      homeHref="/jobs"
      nav={SITE.map((n) => ({ ...n, active: n.href === "/jobs" }))}
      end={
        <>
          <ThemeToggle />
          {state.status === "loading" ? null : (
            <>
              <Button asChild variant="ghost">
                <RouterLink to="/sign-in">Sign in</RouterLink>
              </Button>
              <Button asChild variant="outline" className="max-md:hidden">
                <a href={`${APP_URLS.marketing}/hiring-teams`}>Post a role</a>
              </Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Menu"><Menu aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              {SITE.map((n) => (
                <DropdownMenuItem key={n.href} asChild>
                  <Link href={n.href}><n.icon aria-hidden /> {n.title}</Link>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
      {...props}
    />
  );
}
