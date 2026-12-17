import { useMutation, useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { CircleCheck, House, Loader, Send } from "lucide-react";

import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { AppShell, type LinkComponent } from "@hirevine/ui/blocks/app-shell";
import { Note } from "@hirevine/ui/blocks/note";
import { ApiError, errorMessage } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api, auth } from "../api";

const Link: LinkComponent = ({ href, className, children }) => (
  <RouterLink to={href} className={className}>
    {children}
  </RouterLink>
);

async function unwrap<T>(p: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const { data, response } = await p;
  if (!response.ok || data === undefined) throw await ApiError.from(response);
  return data;
}

/** Sends a platform.pinged event through the outbox, Inngest and the template's consumer, and shows
 *  when it has been applied: once. */
function PlatformCheck() {
  const send = useMutation({ mutationFn: () => unwrap(api.POST("/v1/template/pings")) });
  const pingId = send.data?.id;
  const status = useQuery({
    queryKey: ["ping", pingId],
    enabled: !!pingId,
    queryFn: () => unwrap(api.GET("/v1/template/pings/{ping_id}", { params: { path: { ping_id: pingId! } } })),
    refetchInterval: (q) => (q.state.data?.delivered ? false : 1000),
  });
  const ping = status.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Platform check</CardTitle>
        <CardDescription>Sends a test event from the template service and waits for its consumer to apply it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {send.error ? <Note tone="danger" title={errorMessage(send.error)} /> : null}
        {!pingId ? <p className="text-muted-foreground">No test event sent yet.</p> : null}
        {pingId && !ping?.delivered ? (
          <p className="flex items-center gap-2" role="status">
            <Loader className="size-4 animate-spin" aria-hidden /> Waiting for delivery
          </p>
        ) : null}
        {ping?.delivered ? (
          <div className="flex flex-wrap items-center gap-2" role="status">
            <Badge variant="success">
              <CircleCheck aria-hidden /> Delivered
            </Badge>
            <span>
              Applied <strong data-testid="deliveries">{ping.deliveries}</strong> {ping.deliveries === 1 ? "time" : "times"}
            </span>
            <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{ping.event_id}</code>
          </div>
        ) : null}
      </CardContent>
      <CardFooter>
        <Button onClick={() => send.mutate()} disabled={send.isPending}>
          <Send aria-hidden /> Send a test event
        </Button>
      </CardFooter>
    </Card>
  );
}

export function HomePage() {
  const state = useAuth();
  if (state.status !== "signed-in") return null;
  const { user } = state;
  return (
    <AppShell
      product="Hiring"
      title="Home"
      Link={Link}
      nav={[{ title: "Home", href: "/", icon: House, active: true }]}
      user={{ name: user.display_name, email: user.email, subtitle: user.workspace?.name }}
      onSignOut={() => void auth.signOut()}
    >
      <div className="flex flex-col gap-8">
        <div>
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Welcome, {user.display_name}</h2>
          <p className="mt-1 text-muted-foreground" data-testid="workspace-name">
            {user.workspace?.name}
          </p>
        </div>
        <Note tone="info" title="Listings arrive in the next release">
          You'll paste a job description here and get a five-step hiring pipeline to publish.
        </Note>
        <div className="grid gap-6 lg:grid-cols-2">
          <PlatformCheck />
        </div>
      </div>
    </AppShell>
  );
}
