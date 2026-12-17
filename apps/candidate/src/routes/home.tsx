import { Link as RouterLink } from "@tanstack/react-router";
import { BriefcaseBusiness, House } from "lucide-react";

import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@hirevine/ui/components/empty";
import { AppShell, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";

const Link: LinkComponent = ({ href, className, children }) => (
  <RouterLink to={href} className={className}>
    {children}
  </RouterLink>
);

export function HomePage() {
  const state = useAuth();
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Candidate"
      title="My applications"
      Link={Link}
      nav={[{ title: "My applications", href: "/", icon: House, active: true }]}
      user={{ name: user.display_name, email: user.email }}
      onSignOut={() => void auth.signOut()}
    >
      <div className="flex flex-col gap-8">
        <h2 className="font-heading text-3xl font-semibold tracking-tight">Hi, {user.display_name}</h2>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BriefcaseBusiness aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No applications yet</EmptyTitle>
            <EmptyDescription>When you apply to a job on Hirevine, every step and its deadline shows up here.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    </AppShell>
  );
}
