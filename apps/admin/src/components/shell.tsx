import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { BriefcaseBusiness, Building2, Gauge, ScrollText, Sparkles, Users, Workflow } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type Crumb, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";

const Link: LinkComponent = ({ href, className, children }) => {
  const [to, query] = href.split("?", 2);
  const search = query ? Object.fromEntries(new URLSearchParams(query)) : undefined;
  return (
    <RouterLink to={to} search={search as never} className={className}>
      {children}
    </RouterLink>
  );
};

const NAV = [
  { title: "Overview", href: "/", icon: Gauge },
  { title: "Users", href: "/users", icon: Users },
  { title: "Workspaces", href: "/workspaces", icon: Building2 },
  { title: "Listings", href: "/listings", icon: BriefcaseBusiness },
  { title: "AI usage", href: "/ai-usage", icon: Sparkles },
  { title: "Jobs", href: "/jobs", icon: Workflow },
  { title: "Audit log", href: "/audit", icon: ScrollText },
] as const;

/** The admin app's shell: one sidebar entry per area, the user menu and a top bar. */
export function AdminShell({ title, crumbs, actions, children }: { title: string; crumbs?: Crumb[]; actions?: ReactNode; children: ReactNode }) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Admin"
      title={title}
      crumbs={crumbs}
      actions={actions}
      Link={Link}
      nav={NAV.map((n) => ({ ...n, active: n.href === "/" ? path === "/" : path.startsWith(n.href) }))}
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
