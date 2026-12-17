import { Link as RouterLink } from "@tanstack/react-router";
import { Gauge } from "lucide-react";

import { Card, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { AppShell, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { Note } from "@hirevine/ui/blocks/note";
import { useAuth } from "@hirevine/web-core/react";

import { auth } from "../api";

const Link: LinkComponent = ({ href, className, children }) => (
  <RouterLink to={href} className={className}>
    {children}
  </RouterLink>
);

const AREAS = [
  ["Users and workspaces", "Find an account, see its workspace and role."],
  ["Plan limits", "Grant listings and see each workspace's usage."],
  ["Moderation", "Hide or restore a listing, with a reason."],
  ["Jobs and events", "Failed events, the outbox backlog and replays."],
] as const;

export function HomePage() {
  const state = useAuth();
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Admin"
      title="Overview"
      Link={Link}
      nav={[{ title: "Overview", href: "/", icon: Gauge, active: true }]}
      user={{ name: user.display_name, email: user.email, subtitle: "Admin" }}
      onSignOut={() => void auth.signOut()}
    >
      <div className="flex flex-col gap-8">
        <h2 className="font-heading text-3xl font-semibold tracking-tight">Admin overview</h2>
        <Note tone="info" title="Admin tools arrive with plan limits">
          These areas are built in the plan limits and admin phase. Every admin action will be written to the audit log.
        </Note>
        <div className="grid gap-6 md:grid-cols-2">
          {AREAS.map(([title, description]) => (
            <Card key={title}>
              <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
