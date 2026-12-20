import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Markdown } from "@hirevine/ui/blocks/markdown";
import { Button } from "@hirevine/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { unwrap } from "../lib/http";
import { SENIORITY, type Listing } from "../lib/pipeline";

type Fields = Pick<Listing, "title" | "location" | "seniority" | "summary" | "description">;
type Flag = Schemas["FlagOut"];

const FIELD_LABEL: Record<string, string> = { title: "Title", description: "Description", summary: "Summary", location: "Location" };

function pick(l: Listing): Fields {
  return { title: l.title, location: l.location, seniority: l.seniority, summary: l.summary, description: l.description };
}

function ConfirmFlag({ listing, flag, onClose }: { listing: Listing; flag: Flag | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [reason, setReason] = useState("");
  const confirm = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/listing/listings/{listing_id}/policy/confirm", {
        params: { path: { listing_id: listing.id } },
        body: { key: flag!.key, reason },
      })),
    onSuccess: (data) => {
      queryClient.setQueryData(["listing", listing.id], data);
      setReason("");
      onClose();
    },
  });
  return (
    <Dialog open={!!flag} onOpenChange={(o) => { if (!o) { confirm.reset(); onClose(); } }}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); confirm.mutate(); }} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Keep this requirement?</DialogTitle>
            <DialogDescription>
              “{flag?.quote}” can screen people out for {flag?.category_label.toLowerCase()}. Say why the job needs it. Your
              reason is kept with the listing.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={id}>Why the role needs it</FieldLabel>
            <Textarea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} minLength={10} maxLength={500} required />
            <FieldDescription>At least 10 characters.</FieldDescription>
          </Field>
          {confirm.error ? <Note tone="danger" title={errorMessage(confirm.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={reason.trim().length < 10 || confirm.isPending}>Keep it</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The listing's own fields, and the JD lines the policy check flagged. */
/** The details as candidates see them, once candidates have applied and they can't change. */
function LockedDetails({ listing }: { listing: Listing }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4">
      <div className="flex flex-col gap-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Title</dt>
            <dd className="font-medium">{listing.title}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Location</dt>
            <dd>{listing.location || "Not set"}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground">Seniority</dt>
            <dd>{listing.seniority ? listing.seniority[0]!.toUpperCase() + listing.seniority.slice(1) : "Not set"}</dd>
          </div>
        </dl>
        {listing.summary ? (
          <section className="flex flex-col gap-1">
            <h3 className="text-sm text-muted-foreground">Summary</h3>
            <p className="text-sm">{listing.summary}</p>
          </section>
        ) : null}
        <section className="flex flex-col gap-2">
          <h3 className="text-sm text-muted-foreground">Description</h3>
          <Markdown>{listing.description}</Markdown>
        </section>
      </div>
    </div>
  );
}

export function ListingDetails({ listing }: { listing: Listing }) {
  const queryClient = useQueryClient();
  const ids = { title: useId(), location: useId(), seniority: useId(), summary: useId(), description: useId() };
  const [form, setForm] = useState<Fields>(() => pick(listing));
  const [confirming, setConfirming] = useState<Flag | null>(null);
  const saved = JSON.stringify(pick(listing));
  useEffect(() => setForm(JSON.parse(saved) as Fields), [saved]);
  const dirty = JSON.stringify(form) !== saved;

  const save = useMutation({
    mutationFn: () =>
      unwrap(api.PATCH("/v1/listing/listings/{listing_id}", { params: { path: { listing_id: listing.id } }, body: form })),
    onSuccess: (data) => {
      queryClient.setQueryData(["listing", listing.id], data);
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
  });
  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setForm((f) => ({ ...f, [k]: v }));
  const open = listing.policy.open;

  if (listing.locked || listing.status !== "draft") return <LockedDetails listing={listing} />;
  return (
    <>
    <form
      className="flex min-h-0 flex-1 flex-col"
      aria-label="Listing details"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="flex flex-col gap-6">
          {open.length ? (
            <section aria-labelledby="flags-heading" className="flex flex-col gap-3">
              <h3 id="flags-heading" className="flex items-center gap-2 font-heading text-base font-semibold">
                <ShieldAlert className="size-4 text-warning-foreground" aria-hidden /> {open.length === 1 ? "1 line to check" : `${open.length} lines to check`}
              </h3>
              <p className="text-sm text-muted-foreground">
                These can screen people out for who they are rather than what they can do. Edit the text, or keep the line
                with a reason. You can publish once each is resolved.
              </p>
              <ul className="flex flex-col gap-2">
                {open.map((f) => (
                  <li key={f.key} className="flex flex-col gap-2 rounded-lg border p-3" data-testid="policy-flag">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <Badge variant="warning">{f.category_label}</Badge>
                      <span className="text-muted-foreground">In the {FIELD_LABEL[f.field]?.toLowerCase() ?? f.field}</span>
                    </div>
                    <blockquote className="border-l-2 pl-3 text-sm">“{f.quote}”</blockquote>
                    <p className="text-sm text-muted-foreground">{f.reason}{f.suggestion ? ` ${f.suggestion}` : ""}</p>
                    <div>
                      <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(f)}>
                        Keep with a reason
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={ids.title}>Title</FieldLabel>
              <Input id={ids.title} value={form.title} maxLength={120} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={ids.location}>Location</FieldLabel>
                <Input id={ids.location} value={form.location} onChange={(e) => set("location", e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor={ids.seniority}>Seniority</FieldLabel>
                <Select value={form.seniority ?? ""} onValueChange={(v) => set("seniority", v as Fields["seniority"])}>
                  <SelectTrigger id={ids.seniority}><SelectValue placeholder="Not set" /></SelectTrigger>
                  <SelectContent>
                    {SENIORITY.map((s) => (
                      <SelectItem key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={ids.summary}>Summary</FieldLabel>
              <Textarea id={ids.summary} rows={2} value={form.summary} onChange={(e) => set("summary", e.target.value)} />
              <FieldDescription>One or two lines shown on the job board.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.description}>Description</FieldLabel>
              <Textarea id={ids.description} rows={12} value={form.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
          </FieldGroup>
          {listing.policy.confirmed.length ? (
            <section aria-labelledby="kept-heading" className="flex flex-col gap-2">
              <h3 id="kept-heading" className="font-heading text-sm font-semibold">Kept with a reason</h3>
              <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                {listing.policy.confirmed.map((c) => (
                  <li key={c.key}>“{c.quote}”: {c.reason}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-end gap-2 border-t px-4 py-3">
        {save.error ? <p className="mr-auto text-sm text-destructive">{errorMessage(save.error)}</p> : null}
        {save.isSuccess && !dirty ? <p className="mr-auto text-sm text-muted-foreground" role="status">Saved.</p> : null}
        <Button type="button" variant="ghost" disabled={!dirty} onClick={() => setForm(pick(listing))}>Discard</Button>
        <Button type="submit" disabled={!dirty || save.isPending}>Save details</Button>
      </div>
    </form>
    {/* Outside the form: React bubbles the dialog's submit through the portal to its parents. */}
    <ConfirmFlag listing={listing} flag={confirming} onClose={() => setConfirming(null)} />
    </>
  );
}
