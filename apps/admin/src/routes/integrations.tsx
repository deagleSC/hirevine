import { useRouterState } from "@tanstack/react-router";
import { ChevronDown, Gauge, PencilLine, Plug, Radio } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { StatCard } from "@hirevine/ui/blocks/stat-card";
import { Button } from "@hirevine/ui/components/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { cn } from "@hirevine/ui/lib/utils";

import { ObservabilityShell } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { Out, StatusBadge } from "../components/status";
import { FigureLine, VendorFigure } from "../components/vendor-figure";
import { byCategory, headline, inTrouble, nearLimit, type Vendor } from "../lib/integrations";

function Integration({ vendor: v, open, onOpen, linked }: { vendor: Vendor; open: boolean; onOpen: (open: boolean) => void; linked: boolean }) {
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Only the page's own scroller: scrollIntoView would also move the shell around it and hide the top bar on a phone.
    const scroller = row.current?.closest<HTMLElement>(".overflow-y-auto");
    if (!linked || !row.current || !scroller) return;
    scroller.scrollTop += row.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 32;
  }, [linked]);
  const figure = headline(v);
  return (
    <li ref={row} id={v.key} className="border-b last:border-b-0">
      <Collapsible open={open} onOpenChange={onOpen}>
        <CollapsibleTrigger
          className={cn(
            "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-4 text-left outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset md:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.25fr)_auto] md:px-6",
            inTrouble(v) && "bg-warning/40",
          )}
        >
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{v.name}</span>
            <span className="truncate text-sm text-muted-foreground">{v.purpose}</span>
          </span>
          <StatusBadge status={v.health} />
          <span className="max-md:col-span-2 max-md:row-start-2">{figure ? <FigureLine vendor={v} figure={figure} /> : null}</span>
          <ChevronDown aria-hidden className={cn("size-4 text-muted-foreground transition-transform max-md:hidden", open && "rotate-180")} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="flex flex-col gap-4 border-t bg-muted/30 px-4 py-4 md:px-6">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
              <p className="text-muted-foreground">{v.health_text}</p>
              <p className="flex flex-wrap gap-x-4">
                <Out href={v.dashboard_url}>Dashboard<span className="sr-only"> of {v.name}</span></Out>
                <Out href={v.status_url}>Status page<span className="sr-only"> of {v.name}</span></Out>
              </p>
            </div>
            <ul aria-label={`Metrics of ${v.name}`} className="grid gap-x-10 gap-y-5 lg:grid-cols-2">
              {v.figures.map((f) => <VendorFigure key={f.key} vendor={v} figure={f} />)}
            </ul>
            {v.note ? <p className="text-sm text-muted-foreground">{v.note}.</p> : null}
            {v.missing_setting ? (
              <p className="text-sm text-muted-foreground">
                Live metrics are off. To turn them on, set <code className="font-mono text-xs">{v.missing_setting}</code> on the admin service.
              </p>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

export function IntegrationsPage() {
  const page = useObservability();
  const vendors = page.data?.vendors ?? [];
  const linked = useRouterState({ select: (s) => s.location.hash });
  // What someone opened or closed. Until they do, a linked integration is open.
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const isOpen = (v: Vendor) => opened[v.key] ?? v.key === linked;
  const allOpen = vendors.length > 0 && vendors.every(isOpen);
  const figures = vendors.flatMap((v) => v.figures);
  const live = figures.filter((f) => f.source === "live").length;
  const stale = figures.filter((f) => f.value === null || f.old).length;
  return (
    <ObservabilityShell intro="Every third-party service Hirevine depends on, with its status and usage against plan limits.">
      <QueryState isPending={page.isPending} error={page.data ? null : page.error} label="integrations" />
      {page.data ? (
        <>
          <div className="motion-list grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Operational" icon={Plug} value={`${vendors.filter((v) => v.health === "ok").length} of ${vendors.length}`} hint="Reported by each provider" />
            <StatCard label="Near or at a limit" icon={Gauge} value={vendors.filter(nearLimit).length} hint="80% of a plan limit or more" />
            <StatCard label="Live metrics" icon={Radio} value={`${live} of ${figures.length}`} hint="Read automatically" />
            <StatCard label="Metrics to update" icon={PencilLine} value={stale} hint="Missing or out of date" />
          </div>
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setOpened(Object.fromEntries(vendors.map((v) => [v.key, !allOpen])))}>
              {allOpen ? "Collapse all" : "Expand all"}
            </Button>
          </div>
          {byCategory(vendors).map(([category, rows]) => (
            <section key={category} aria-label={category} className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{category}</h2>
              <ul className="overflow-hidden rounded-xl border bg-card text-card-foreground">
                {rows.map((v) => (
                  <Integration key={v.key} vendor={v} open={isOpen(v)} onOpen={(open) => setOpened((o) => ({ ...o, [v.key]: open }))} linked={v.key === linked} />
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : null}
    </ObservabilityShell>
  );
}
