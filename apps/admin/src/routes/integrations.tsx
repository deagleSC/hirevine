import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ExternalLink, Gauge, PencilLine, Plug, Radio } from "lucide-react";
import { useRef } from "react";

import { FigureStrip, StatCard } from "@hirevine/ui/blocks/stat-card";
import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";

import { ObservabilityShell } from "../components/observability-shell";
import { useObservability } from "../components/shell";
import { QueryState } from "../components/states";
import { VendorBadge } from "../components/status";
import { VendorFigure } from "../components/vendor-figure";
import { VendorGrid } from "../components/vendor-grid";
import { nearLimit, type Vendor } from "../lib/integrations";

const PLACES = [["status_url", "Status page"], ["dashboard_url", "Open dashboard"]] as const;

/** Everything we know about one integration, and the way to correct a figure. */
function Details({ vendor: v }: { vendor: Vendor }) {
  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex flex-wrap items-center gap-2">{v.name} <VendorBadge vendor={v} /></SheetTitle>
        <SheetDescription>{v.purpose}</SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-1">
        <p className="text-sm text-muted-foreground">{v.health_text}</p>
        <ul aria-label={`Metrics of ${v.name}`} className="flex flex-col gap-5">
          {v.figures.map((f) => <VendorFigure key={f.key} vendor={v} figure={f} />)}
        </ul>
        {v.note ? <p className="text-sm text-muted-foreground">{v.note}.</p> : null}
        {v.missing_setting ? (
          <p className="text-sm text-muted-foreground">
            Live metrics are not enabled. To enable them, configure <code className="font-mono text-xs">{v.missing_setting}</code> on the admin service.
          </p>
        ) : null}
      </div>
      <SheetFooter className="grid grid-cols-2 border-t">
        {PLACES.map(([key, label]) => (
          <Button key={key} asChild variant="outline">
            <a href={v[key]} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden /> {label}<span className="sr-only"> of {v.name} (opens in a new tab)</span>
            </a>
          </Button>
        ))}
      </SheetFooter>
    </>
  );
}

export function IntegrationsPage() {
  const navigate = useNavigate();
  const page = useObservability();
  const vendors = page.data?.vendors ?? [];
  // The address holds which one is open, so an alert, the audit log and the back button can lead to it.
  const hash = useRouterState({ select: (s) => s.location.hash });
  const open = vendors.find((v) => v.key === hash);
  const last = useRef(open); // still shown while the sheet slides away
  if (open) last.current = open;
  const figures = vendors.flatMap((v) => v.figures);
  const live = figures.filter((f) => f.source === "live").length;
  const stale = figures.filter((f) => f.value === null || f.old).length;
  return (
    <ObservabilityShell intro="Every third-party service Hirevine depends on. Select one to see its usage and limits.">
      <QueryState isPending={page.isPending} error={page.data ? null : page.error} label="integrations" />
      {page.data ? (
        <>
          <FigureStrip>
            <StatCard label="Operational" icon={Plug} value={`${vendors.filter((v) => v.health === "ok").length} of ${vendors.length}`} hint="Reported by each provider" />
            <StatCard label="Approaching or at a limit" icon={Gauge} value={vendors.filter(nearLimit).length} hint="80% of a plan limit or more" />
            <StatCard label="Live metrics" icon={Radio} value={`${live} of ${figures.length}`} hint="Read automatically" />
            <StatCard label="Metrics to update" icon={PencilLine} value={stale} hint="Missing or out of date" />
          </FigureStrip>
          <VendorGrid vendors={vendors} />
        </>
      ) : null}
      <Sheet open={!!open} onOpenChange={(o) => { if (!o) void navigate({ to: "/observability/integrations", replace: true, viewTransition: false }); }}>
        <SheetContent className="gap-4 sm:max-w-md">{last.current ? <Details vendor={open ?? last.current} /> : null}</SheetContent>
      </Sheet>
    </ObservabilityShell>
  );
}
