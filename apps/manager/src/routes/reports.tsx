import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Download, ListChecks, Printer, Trash2 } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { ReportBody } from "@hirevine/ui/blocks/report";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@hirevine/ui/components/dialog";
import { Empty, EmptyArt, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Field, FieldError, FieldLabel } from "@hirevine/ui/components/field";
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { Input } from "@hirevine/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@hirevine/ui/components/table";
import { ApiError, done, downloadCsv, errorMessage, unwrap, unwrapAll } from "@hirevine/web-core";
import { usePages } from "@hirevine/web-core/pages";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { dateTime } from "../lib/format";
import { decisionRows, fileName, type Kind, KIND_IDS, KINDS, periodLabel, periodOf, periodProblem, type Preset, PRESETS, reportRows, type SavedReport, today } from "../lib/reports";
import { useListingTitles } from "../lib/titles";
import { ManagerShell } from "./shell";

// Reports for the organisation: generate one for a period, and reopen, export or print the saved ones. A saved report
// keeps the numbers it had when it was generated.

/** What the server said, with how to put it right when it said that too. */
const problem = (err: unknown) => [errorMessage(err), err instanceof ApiError ? err.detail : ""].filter(Boolean).join(". ");

/** Which listings to count: all of them, or the ones ticked. Null is all. */
function ListingPicker({ value, onChange }: { value: string[] | null; onChange: (ids: string[] | null) => void }) {
  const id = useId();
  const listings = useQuery({
    queryKey: ["listings", "published"],
    enabled: value !== null,
    queryFn: async () =>
      (await unwrapAll((query) => api.GET("/v1/listing/listings", { params: { query } }))).filter((l) => l.published_at != null),
  });
  return (
    <Field>
      <FieldLabel htmlFor={id}>Listings</FieldLabel>
      <Select value={value ? "some" : "all"} onValueChange={(v) => onChange(v === "all" ? null : [])}>
        <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All listings</SelectItem>
          <SelectItem value="some">Selected listings</SelectItem>
        </SelectContent>
      </Select>
      {value ? (
        <fieldset className="max-h-56 overflow-y-auto rounded-lg border p-1">
          <legend className="sr-only">Listings to include</legend>
          {listings.isPending ? <Skeleton className="m-2 h-6" /> : null}
          {listings.error ? <p className="p-2 text-sm">{errorMessage(listings.error)}</p> : null}
          {listings.data?.length === 0 ? <p className="p-2 text-sm text-muted-foreground">No published listings.</p> : null}
          {listings.data?.map((l) => (
            <label key={l.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-card md:min-h-9">
              <Checkbox checked={value.includes(l.id)} onCheckedChange={(on) => onChange(on ? [...value, l.id] : value.filter((x) => x !== l.id))} />
              {l.title || "Untitled listing"}
            </label>
          ))}
        </fieldset>
      ) : null}
    </Field>
  );
}

function NewReport() {
  const id = useId();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<Kind>("hiring_summary");
  const [preset, setPreset] = useState<Preset>("last_30");
  const [custom, setCustom] = useState(() => periodOf("last_30"));
  const [listings, setListings] = useState<string[] | null>(null);
  const period = preset === "custom" ? custom : periodOf(preset);
  const wrong = periodProblem(period);
  const generate = useMutation({
    mutationFn: () => unwrap(api.POST("/v1/analytics/reports", { body: { kind, ...period, listing_ids: listings } })),
    onSuccess: (report) => {
      queryClient.setQueryData(["report", report.id], report);
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
      void navigate({ to: "/reports/$reportId", params: { reportId: report.id } });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    generate.mutate();
  };
  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <fieldset>
        <legend className="mb-3 type-section">Report type</legend>
        <RadioGroup value={kind} onValueChange={(v) => setKind(v as Kind)} className="gap-0 rows">
          {KIND_IDS.map((k) => (
            <label key={k} className="flex cursor-pointer items-start gap-3 px-5 py-4 transition-shadow hover:bg-muted/60 has-data-[state=checked]:bg-muted">
              <RadioGroupItem value={k} aria-labelledby={`${id}-${k}`} aria-describedby={`${id}-${k}-about`} className="mt-0.5" />
              <span className="flex flex-col gap-0.5 text-sm">
                <span id={`${id}-${k}`} className="font-medium">{KINDS[k].title}</span>
                <span id={`${id}-${k}-about`} className="text-muted-foreground">{KINDS[k].about}</span>
              </span>
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <div className="flex flex-col gap-5 self-start panel p-5 lg:mt-9">
        <Field>
          <FieldLabel htmlFor={`${id}-period`}>Period</FieldLabel>
          <Select value={preset} onValueChange={(v) => {
            if (v === "custom") setCustom(period);
            setPreset(v as Preset);
          }}>
            <SelectTrigger id={`${id}-period`} className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(PRESETS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          {preset === "custom" ? null : <p className="text-sm text-muted-foreground">{periodLabel({ start_day: period.start, end_day: period.end })}</p>}
        </Field>
        {preset === "custom" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor={`${id}-start`}>Start date</FieldLabel>
              <Input id={`${id}-start`} type="date" max={today()} value={custom.start} onChange={(e) => setCustom({ ...custom, start: e.target.value })} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-end`}>End date</FieldLabel>
              <Input id={`${id}-end`} type="date" max={today()} value={custom.end} onChange={(e) => setCustom({ ...custom, end: e.target.value })} />
            </Field>
            {wrong ? <FieldError className="col-span-2">{wrong}</FieldError> : null}
          </div>
        ) : null}
        <ListingPicker value={listings} onChange={setListings} />
        {generate.error ? <Note tone="destructive" title={problem(generate.error)} /> : null}
        <Button type="submit" disabled={generate.isPending || !!wrong || listings?.length === 0}>
          {generate.isPending ? <Spinner /> : null}
          Generate report
        </Button>
      </div>
    </form>
  );
}

function SavedReports() {
  const { list, rows, pager } = usePages(["reports"], (query) => unwrap(api.GET("/v1/analytics/reports", { params: { query } })), { pageSize: 10 });
  const auth = useAuth();
  const me = auth.status === "signed-in" ? auth.user.id : null;
  return (
    <section aria-labelledby="saved-reports" className="flex flex-col gap-4">
      <h2 id="saved-reports" className="type-section">Saved reports</h2>
      {list.error ? <Note tone="destructive" title={errorMessage(list.error)} /> : null}
      {list.isPending ? <Skeleton className="h-32" /> : null}
      {rows?.length === 0 ? (
        <Empty>
          <EmptyArt kind="grow" />
          <EmptyHeader>
            <EmptyTitle>No saved reports</EmptyTitle>
            <EmptyDescription>Generated reports are saved here and available to everyone in your organisation.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}
      {rows?.length ? (
        <TableCard foot={<TablePager {...pager} label="Pages of reports" />}>
        <Table fill>
          <TableHeader>
            <TableRow>
              <TableHead>Report</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Listings</TableHead>
              <TableHead>Generated</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  <Link to="/reports/$reportId" params={{ reportId: r.id }} className="text-link hover:opacity-80">{KINDS[r.kind].title}</Link>
                </TableCell>
                <TableCell>{periodLabel(r)}</TableCell>
                <TableCell>{r.listing_ids ? `${r.listing_ids.length} selected` : "All"}</TableCell>
                <TableCell className="text-muted-foreground">{dateTime(r.created_at)}{me && r.created_by === me ? " by you" : ""}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </TableCard>
      ) : null}
    </section>
  );
}

export function ReportsPage() {
  return (
    <ManagerShell title="Reports" head={{ description: "Generate a report for a period, and reopen the ones your team saved." }}>
      <div className="flex flex-col gap-8">
        <NewReport />
        <SavedReports />
      </div>
    </ManagerShell>
  );
}

/** Paper is white, so a page printed from the dark theme is printed in the light one. */
function usePrintInLight() {
  useEffect(() => {
    const root = document.documentElement;
    let dark = false;
    const before = () => {
      dark = root.classList.contains("dark");
      if (dark) root.classList.replace("dark", "light");
    };
    const after = () => {
      if (dark) root.classList.replace("light", "dark");
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
}

function DeleteReport({ report }: { report: SavedReport }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => done(api.DELETE("/v1/analytics/reports/{report_id}", { params: { path: { report_id: report.id } } })),
    onSuccess: () => {
      void navigate({ to: "/reports" });
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
  });
  return (
    <Dialog onOpenChange={() => remove.reset()}>
      <DialogTrigger asChild>
        <Button variant="ghost"><Trash2 aria-hidden /> Delete</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this report?</DialogTitle>
          <DialogDescription>This removes the report for everyone in your organisation. A new report for the same period may show different figures.</DialogDescription>
        </DialogHeader>
        {remove.error ? <Note tone="destructive" title={errorMessage(remove.error)} /> : null}
        <DialogFooter>
          <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
          <HoldButton action="Delete report" onConfirm={() => remove.mutate()} busy={remove.isPending} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DecisionLog({ report }: { report: SavedReport }) {
  const [empty, setEmpty] = useState(false);
  const download = useMutation({
    mutationFn: async () => {
      const path = { report_id: report.id };
      const log = await unwrapAll((query) => api.GET("/v1/analytics/reports/{report_id}/decisions", { params: { path, query: { ...query, limit: 500 } } }));
      setEmpty(log.length === 0);
      if (!log.length) return;
      const ids = [...new Set(log.map((d) => d.listing_id))];
      const titles: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 100) {
        const { items } = await unwrap(api.GET("/v1/listing/listings", { params: { query: { ids: ids.slice(i, i + 100) } } }));
        for (const l of items) titles[l.id] = l.title;
      }
      downloadCsv(fileName(report, "-log"), decisionRows(log, titles));
    },
  });
  return (
    <div className="flex flex-col items-start gap-3 panel p-5 print:hidden">
      <div className="text-sm">
        <p className="font-medium">Decision log</p>
        <p className="text-muted-foreground">A record of every decision in this period, for audit and compliance review. The log reflects current data and excludes candidates who have deleted their accounts.</p>
      </div>
      <Button variant="outline" size="sm" disabled={download.isPending} onClick={() => download.mutate()}>
        {download.isPending ? <Spinner /> : <ListChecks aria-hidden />}
        Download log
      </Button>
      <div role="status" className={empty ? "text-sm" : "sr-only"}>{empty ? "No decisions were made in this period." : null}</div>
      {download.error ? <Note tone="destructive" title={errorMessage(download.error)} /> : null}
    </div>
  );
}

export function ReportPage({ reportId }: { reportId: string }) {
  usePrintInLight();
  const auth = useAuth();
  const organisation = (auth.status === "signed-in" && auth.user.workspace?.name) || "";
  const query = useQuery({
    queryKey: ["report", reportId],
    staleTime: Infinity, // a saved report never changes
    queryFn: () => unwrap(api.GET("/v1/analytics/reports/{report_id}", { params: { path: { report_id: reportId } } })),
  });
  const r = query.data;
  const named = r?.content.tables.flatMap((t) => (t.columns[0]?.unit === "listing" ? t.rows.map((row) => String(row[0])) : []));
  const titles = useListingTitles(r ? [...(named ?? []), ...(r.listing_ids ?? [])] : undefined);
  return (
    <ManagerShell
      title={r ? KINDS[r.kind].title : "Report"}
      tabTitle={r ? `${KINDS[r.kind].title}, ${periodLabel(r)}` : undefined}
      crumbs={[{ title: "Reports", href: "/reports" }]}
      head={{ description: r ? [organisation, periodLabel(r)].filter(Boolean).join(", ") : null, actions:
        r ? (
          <>
            <DeleteReport report={r} />
            <Button variant="outline" onClick={() => downloadCsv(fileName(r), reportRows(r, titles, organisation))}>
              <Download aria-hidden /> CSV
            </Button>
            <Button onClick={() => window.print()}>
              <Printer aria-hidden /> Print or save PDF
            </Button>
          </>
        ) : undefined,
      }}
    >
      {query.error ? <Note tone="destructive" title={errorMessage(query.error)} /> : null}
      {query.isPending ? (
        <div className="flex flex-col gap-6" role="status" aria-label="Loading the report">
          <Skeleton className="h-12 w-72" />
          <Skeleton className="h-40" />
          <Skeleton className="h-72" />
        </div>
      ) : null}
      {r ? (
        <article className="mx-auto flex max-w-5xl flex-col gap-8">
          <header className="flex flex-col gap-1">
            <p className="hidden font-heading text-2xl font-semibold print:block">{KINDS[r.kind].title}</p>
            <p className="hidden text-lg font-medium print:block">{[organisation, periodLabel(r)].filter(Boolean).join(", ")}</p>
            <p className="text-sm text-muted-foreground">
              {r.listing_ids ? r.listing_ids.map((l) => titles[l] ?? "Listing").join(", ") : "All listings"}. Generated {dateTime(r.created_at)}.
            </p>
          </header>
          {r.kind === "ai_decisions" ? <DecisionLog report={r} /> : null}
          <ReportBody content={r.content} titles={titles} />
        </article>
      ) : null}
    </ManagerShell>
  );
}
