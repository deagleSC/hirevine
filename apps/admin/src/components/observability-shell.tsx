import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { Plug, Rocket, RotateCw } from "lucide-react";
import type { ReactNode } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { PageTabs } from "@hirevine/ui/blocks/page-tabs";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";
import { errorMessage, unwrap, unwrapList } from "@hirevine/web-core";

import { api } from "../api";
import type { AttentionItem } from "./attention";
import { AppLink } from "./link";
import { AdminShell, PageIntro, useObservability } from "./shell";

/** How each of our services answered. The first ask wakes the ones that sleep, which takes a few seconds. */
export const useServices = () =>
  useQuery({
    queryKey: ["observability", "services"],
    queryFn: () => unwrapList(api.GET("/v1/admin/observability/services")),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });

export const attentionItem = (a: Schemas["AdminAttention"]): AttentionItem => ({
  id: `${a.area}/${a.title}/${a.detail}`,
  icon: a.area === "releases" ? Rocket : Plug,
  title: a.title,
  detail: a.detail,
  severe: a.severe,
  action: a.area === "releases" ? "View releases" : "View integration",
  href: a.area === "releases" ? "/observability/releases" : `/observability/integrations#${a.vendor ?? ""}`,
});

/** The four pages of Observability share a heading, their tabs and "Check again". */
export function ObservabilityShell({ intro, children }: { intro: string; children: ReactNode }) {
  const queryClient = useQueryClient();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const page = useObservability();
  const services = useServices();
  const again = useMutation({
    mutationFn: () => unwrap(api.GET("/v1/admin/observability", { params: { query: { again: true } } })),
    onSuccess: (data) => queryClient.setQueryData(["observability"], data),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["observability", "services"] });
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
    },
  });
  const count = (area: string) => page.data?.attention.filter((a) => a.area === area).length;
  const tab = (title: string, href: string, waiting?: number) => ({ title, href, active: path === href, count: waiting, countLabel: "requiring action" });
  return (
    <AdminShell
      title="Observability"
      actions={
        <Button variant="outline" size="sm" disabled={again.isPending} onClick={() => again.mutate()}>
          <RotateCw aria-hidden className={again.isPending ? "animate-spin" : undefined} /> Refresh
        </Button>
      }
      subheader={
        <PageTabs
          label="Observability"
          Link={AppLink}
          tabs={[
            tab("Summary", "/observability"),
            tab("Integrations", "/observability/integrations", count("integrations")),
            tab("Services", "/observability/services", services.data?.filter((s) => s.state === "down" || s.failures).length),
            tab("Releases", "/observability/releases", count("releases")),
          ]}
        />
      }
    >
      <div className="flex flex-col gap-6">
        <PageIntro aside={page.data?.checked_at ? <span className="text-sm text-muted-foreground">Last checked <TimeAgo at={page.data.checked_at} /></span> : null}>
          {intro}
        </PageIntro>
        {again.error ? <Note tone="destructive" title={errorMessage(again.error)} /> : null}
        {children}
      </div>
    </AdminShell>
  );
}
