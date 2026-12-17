import { Link as RouterLink, useRouterState } from "@tanstack/react-router";
import { BriefcaseBusiness } from "lucide-react";
import type { ReactNode } from "react";

import { AppShell, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";

const Link: LinkComponent = ({ href, className, children }) => (
  <RouterLink to={href} className={className}>
    {children}
  </RouterLink>
);

/** The manager app's shell: sidebar with Listings, the user menu and a top bar. */
export function ManagerShell({ title, actions, fill, children }: {
  title: string; actions?: ReactNode; fill?: boolean; children: ReactNode;
}) {
  const state = useAuth();
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Hiring"
      title={title}
      actions={actions}
      fill={fill}
      Link={Link}
      nav={[{ title: "Listings", href: "/", icon: BriefcaseBusiness, active: path === "/" || path.startsWith("/listings") }]}
      user={{ name: user.display_name, email: user.email, subtitle: user.workspace?.name }}
      onSignOut={() => void auth.signOut()}
    >
      {children}
    </AppShell>
  );
}
