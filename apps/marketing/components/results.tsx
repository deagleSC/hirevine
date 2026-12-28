import { DrawOnce } from "@/components/draw-once";
import { RESULTS, type Result } from "@/lib/site";

/** The number above says it all, so the chart is decoration for a screen reader. */
function Chart({ chart }: { chart: Result["chart"] }) {
  if (chart.kind === "meter") {
    return (
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted shadow-well">
        <div className="draw h-full rounded-full bg-primary" style={{ width: `${chart.share * 100}%` }} />
      </div>
    );
  }
  return (
    <div aria-hidden className="flex flex-wrap gap-1">
      {Array.from({ length: chart.total }, (_, i) => (
        <span key={i} className={i < chart.filled ? "draw size-2 rounded-full bg-primary" : "size-2 rounded-full border border-muted-foreground"} />
      ))}
    </div>
  );
}

/** Current eval results, each with a small chart. */
export function Results() {
  return (
    <DrawOnce className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
      {RESULTS.map((r) => (
        <div key={r.label} className="flex flex-col gap-3">
          <p className="type-number">{r.value}</p>
          <div className="flex min-h-5 flex-col justify-center"><Chart chart={r.chart} /></div>
          <p className="text-sm font-medium">{r.label}</p>
          <p className="text-sm text-muted-foreground">{r.note}</p>
        </div>
      ))}
    </DrawOnce>
  );
}
