import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Progress } from "@hirevine/ui/components/progress";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { unwrap } from "../lib/http";

type Vendor = Schemas["AdminVendor"];
type Figure = Schemas["AdminVendorFigure"];

const amount = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: n < 100 ? 2 : 0 });

function used({ value, limit, unit }: Figure) {
  if (value === null) return limit === null ? "Not set" : `Not set, limit ${amount(limit)} ${unit}`;
  return `${amount(value)}${limit === null ? "" : ` of ${amount(limit)}`} ${unit}`;
}

const LEVEL: Record<Figure["level"], { bar: string; text: string; word: string | null }> = {
  ok: { bar: "[&>[data-slot=progress-indicator]]:bg-muted-foreground", text: "", word: null },
  unknown: { bar: "", text: "", word: null },
  warning: { bar: "[&>[data-slot=progress-indicator]]:bg-warning-foreground", text: "text-warning-foreground", word: "Close to the limit" },
  over: { bar: "[&>[data-slot=progress-indicator]]:bg-danger-foreground", text: "text-danger-foreground", word: "At the limit" },
};

/** Types in a figure from the vendor's own dashboard, or the limit our plan has. */
function FigureDialog({ vendor, figure }: { vendor: Vendor; figure: Figure }) {
  const id = useId();
  const queryClient = useQueryClient();
  const live = figure.source === "live";
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [limit, setLimit] = useState("");
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.PUT("/v1/admin/observability/vendors/{vendor}/figures/{figure}", {
        params: { path: { vendor: vendor.key, figure: figure.key } },
        body: { value: value.trim() ? Number(value) : null, limit: limit.trim() ? Number(limit) : null },
      })),
    onSuccess: (data) => {
      queryClient.setQueryData(["observability"], data);
      setOpen(false);
    },
  });
  const start = (next: boolean) => {
    if (next) {
      setValue(!live && figure.value !== null ? String(figure.value) : "");
      setLimit(figure.own_limit !== null ? String(figure.own_limit) : "");
      save.reset();
    }
    setOpen(next);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  return (
    <Dialog open={open} onOpenChange={start}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="shrink-0">
          <Pencil aria-hidden />
          <span className="sr-only">Set {vendor.name}: {figure.label}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{figure.label}</DialogTitle>
            <DialogDescription>
              {live ? "We read this figure ourselves. You can set the limit our plan has." : (
                <>
                  Copy it from <a href={vendor.dashboard_url} target="_blank" rel="noreferrer" className="text-link">{vendor.name}&apos;s dashboard</a>.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {live ? null : (
              <Field>
                <FieldLabel htmlFor={`${id}-value`}>Used ({figure.unit})</FieldLabel>
                <Input id={`${id}-value`} type="number" inputMode="decimal" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)} />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor={`${id}-limit`}>Limit ({figure.unit})</FieldLabel>
              <Input id={`${id}-limit`} type="number" inputMode="decimal" min={0} step="any" placeholder={figure.own_limit === null && figure.limit !== null ? String(figure.limit) : ""} value={limit} onChange={(e) => setLimit(e.target.value)} />
              <FieldDescription>Leave it empty to use the free plan&apos;s.</FieldDescription>
            </Field>
          </FieldGroup>
          {save.error ? <Note tone="danger" title={errorMessage(save.error)} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One limit: how much of it is used, as words and a bar, and where the figure came from. */
export function VendorFigure({ vendor, figure: f }: { vendor: Vendor; figure: Figure }) {
  const level = LEVEL[f.level];
  const share = f.value !== null && f.limit ? Math.min(100, (f.value / f.limit) * 100) : null;
  return (
    <li className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
          <span>{f.label}</span>
          <span className={cn("tabular-nums", level.text, f.value === null && "text-muted-foreground")}>
            {used(f)}
          </span>
        </div>
        {share !== null ? <Progress value={share} aria-label={`${vendor.name}: ${f.label}`} className={cn("h-1.5 bg-muted", level.bar)} /> : null}
        <p className="text-xs text-muted-foreground">
          {level.word ? <span className={cn("font-medium", level.text)}>{level.word}. </span> : null}
          {f.source === "live" && f.at ? <>Live, <TimeAgo at={f.at} />. </> : null}
          {f.source === "typed" && f.at ? <>Typed in <TimeAgo at={f.at} />{f.old ? ", so it needs updating" : ""}. </> : null}
          {f.error ? `The last check failed: ${f.error.charAt(0).toLowerCase()}${f.error.slice(1)}. ` : null}
          {f.note ? `${f.note}.` : null}
        </p>
      </div>
      <FigureDialog vendor={vendor} figure={f} />
    </li>
  );
}
