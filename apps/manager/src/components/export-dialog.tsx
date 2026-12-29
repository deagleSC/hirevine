import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@hirevine/ui/components/dialog";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { toast } from "@hirevine/ui/components/sonner";
import { Spinner } from "@hirevine/ui/components/spinner";
import { ApiError, downloadFile, errorMessage, unwrap } from "@hirevine/web-core";

import { api } from "../api";

type Export = Schemas["Export"];
type Format = Export["format"];

/** The most reports one export holds (the service's own limit). */
const MAX_REPORTS = 50;

/** What the server said, with how to put it right when it said that too. */
const problem = (err: unknown) => [errorMessage(err), err instanceof ApiError ? err.detail : ""].filter(Boolean).join(". ");

async function save(file: Pick<Export, "id" | "filename" | "format">) {
  const blob = await unwrap(api.GET("/v1/outcome/exports/{export_id}/file", { params: { path: { export_id: file.id } }, parseAs: "blob" }));
  downloadFile(file.filename ?? `candidates.${file.format}`, blob as unknown as Blob);
}

const INCLUDE = [
  { id: "evidence", label: "Scores and evidence", about: "Every criterion with the lines it is based on", on: true, list: false },
  { id: "notes", label: "Decision and team notes", about: "Your decision, its reason and the timeline", on: true, list: true },
  { id: "transcript", label: "Full interview transcript", about: "Adds about 6 pages", on: false, list: false },
  { id: "hide_names", label: "Hide name and contact details", about: "Shows candidates by number, for an unbiased second opinion", on: false, list: true },
] as const;

export interface ExportScope {
  /** Who it covers: "3 selected in Resume analysis". */
  about: string;
  count: number;
  /** One candidate's own page: the choice is a PDF or a CSV, not reports or a list. */
  one?: boolean;
  /** Their application IDs, asked for only when the export starts. */
  ids: () => Promise<string[]>;
}

function ExportForm({ listingId, scope, onClose }: { listingId: string; scope: ExportScope; onClose: () => void }) {
  const id = useId();
  const queryClient = useQueryClient();
  const many = scope.count > MAX_REPORTS;
  const [format, setFormat] = useState<Format>(many ? "csv" : "pdf");
  const [include, setInclude] = useState(() => new Set<string>(INCLUDE.filter((i) => i.on).map((i) => i.id)));
  const start = useMutation({
    mutationFn: async () => {
      const made = await unwrap(api.POST("/v1/outcome/listings/{listing_id}/exports", {
        params: { path: { listing_id: listingId } },
        body: {
          format,
          application_ids: await scope.ids(),
          evidence: include.has("evidence"),
          notes: include.has("notes"),
          transcript: include.has("transcript"),
          hide_names: include.has("hide_names"),
        },
      }));
      if (made.status === "ready") await save(made);
      return made;
    },
    onSuccess: (made) => {
      queryClient.setQueryData(["export", made.id], made);
      if (made.status === "ready") toast.success("Export downloaded");
      else toast.success("Preparing your reports", { description: "You'll get a notification with the download. You can leave this page." });
      onClose();
    },
  });
  const formats: { id: Format; title: string; about: string }[] = [
    { id: "pdf", title: scope.one ? "PDF" : "Reports", about: scope.one ? "A report to read or print" : many ? `Select up to ${MAX_REPORTS} candidates for reports` : "One PDF per candidate, in a zip file" },
    { id: "csv", title: scope.one ? "CSV" : "List", about: scope.one ? "One row with scores, for a spreadsheet" : "One CSV row per candidate, with scores" },
  ];
  const people = `${scope.count} report${scope.count === 1 ? "" : "s"}`;
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{scope.one ? "Export report" : "Export candidates"}</DialogTitle>
        <DialogDescription>{scope.about}</DialogDescription>
      </DialogHeader>
      <RadioGroup value={format} onValueChange={(v) => setFormat(v as Format)} aria-label="Format" className="grid grid-cols-2 gap-3">
        {formats.map((f) => (
          <label key={f.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-60 has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/10">
            <RadioGroupItem value={f.id} disabled={f.id === "pdf" && many} aria-labelledby={`${id}-${f.id}`} aria-describedby={`${id}-${f.id}-about`} className="mt-0.5" />
            <span className="flex flex-col gap-0.5">
              <span id={`${id}-${f.id}`} className="font-medium">{f.title}</span>
              <span id={`${id}-${f.id}-about`} className="text-xs text-muted-foreground">{f.about}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Include</legend>
        <div className="divide-y">
          {INCLUDE.filter((i) => i.list || format === "pdf").map((i) => (
            <label key={i.id} className="flex cursor-pointer items-start gap-3 py-2.5 text-sm">
              <Checkbox className="mt-0.5" checked={include.has(i.id)} aria-labelledby={`${id}-${i.id}`} aria-describedby={`${id}-${i.id}-about`}
                onCheckedChange={(on) => setInclude((s) => {
                  const n = new Set(s);
                  if (on) n.add(i.id);
                  else n.delete(i.id);
                  return n;
                })} />
              <span className="flex flex-col gap-0.5">
                <span id={`${id}-${i.id}`} className="font-medium">{i.label}</span>
                <span id={`${id}-${i.id}-about`} className="text-xs text-muted-foreground">{i.about}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {start.error ? <Note tone="destructive" title={problem(start.error)} /> : null}
      <DialogFooter>
        <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
        <Button disabled={start.isPending} onClick={() => start.mutate()}>
          {start.isPending ? <Spinner /> : <Download aria-hidden />}
          {scope.one ? `Download ${format.toUpperCase()}` : format === "csv" ? "Download list" : `Export ${people}`}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** Exports candidate reports as PDFs, or a list of scores as a CSV. One file downloads at once; several reports are
 *  prepared in the background, and a notification brings the manager back to the download. */
export function ExportDialog({ listingId, scope, onClose }: { listingId: string; scope: ExportScope | null; onClose: () => void }) {
  // Kept while the dialog closes, so its words don't vanish mid-animation.
  const [shown, setShown] = useState<{ scope: ExportScope; key: number } | null>(null);
  if (scope && scope !== shown?.scope) setShown({ scope, key: (shown?.key ?? 0) + 1 });
  return (
    <Dialog open={scope !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      {shown ? <ExportForm key={shown.key} listingId={listingId} scope={shown.scope} onClose={onClose} /> : null}
    </Dialog>
  );
}

/** What the notification about a finished export opens: the download. */
export function ExportReady({ exportId, onDismiss }: { exportId: string; onDismiss: () => void }) {
  const q = useQuery({
    queryKey: ["export", exportId],
    queryFn: () => unwrap(api.GET("/v1/outcome/exports/{export_id}", { params: { path: { export_id: exportId } } })),
    refetchInterval: (s) => (s.state.data?.status === "preparing" ? 3000 : false),
  });
  const download = useMutation({ mutationFn: save });
  const e = q.data;
  const error = q.error ?? download.error;
  if (error) return <Note tone="destructive" title={problem(error)} action={<Button size="sm" variant="outline" onClick={onDismiss}>Dismiss</Button>} />;
  if (!e) return null;
  if (e.status === "ready") {
    return (
      <Note tone="success" title={`${e.candidates} report${e.candidates === 1 ? " is" : "s are"} ready`}
        action={
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={download.isPending} onClick={() => download.mutate(e, { onSuccess: onDismiss })}>
              {download.isPending ? <Spinner /> : <Download aria-hidden />} Download
            </Button>
            <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
          </div>
        }>
        The file is available for 24 hours.
      </Note>
    );
  }
  if (e.status === "preparing") return <Note tone="info" title={`Preparing ${e.candidates} reports`}>You'll get a notification when they are ready to download.</Note>;
  return (
    <Note tone="warning" title={e.status === "expired" ? "This download has expired" : "The export did not finish"}
      action={<Button size="sm" variant="outline" onClick={onDismiss}>Dismiss</Button>}>
      Export the candidates again.
    </Note>
  );
}
