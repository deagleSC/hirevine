import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FileText, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Spinner } from "@hirevine/ui/components/spinner";
import { cn } from "@hirevine/ui/lib/utils";
import { ApiError, errorMessage, unwrap, unwrapList } from "@hirevine/web-core";

import { api } from "../api";
import { CONSENT_VERSION, NOTICE } from "../lib/consent";
import { date } from "../lib/format";
import { CandidateShell } from "./shell";

type Resume = Schemas["Resume"];
const MAX_BYTES = 10 * 1024 * 1024;
const NOTICE_PERIODS = [
  { value: "0", label: "Immediate" },
  { value: "15", label: "15 days" },
  { value: "30", label: "30 days" },
  { value: "60", label: "60 days" },
  { value: "90", label: "90 days" },
];

/** Upload: ask for a link, send the file straight to storage, then have it checked. */
async function uploadResume(file: File): Promise<Resume> {
  const start = await unwrap(api.POST("/v1/screening/resumes", { body: { filename: file.name, size_bytes: file.size, content_type: file.type } }));
  const put = await fetch(start.upload.url, { method: start.upload.method, headers: start.upload.headers, body: file });
  if (!put.ok) throw await ApiError.from(put);
  return unwrap(api.POST("/v1/screening/resumes/{resume_id}/complete", { params: { path: { resume_id: start.resume.id } } }));
}

const lakhs = (raw: string) => {
  const n = Number(raw.replace(/,/g, ""));
  return raw.trim() && Number.isFinite(n) ? n : null;
};

function CtcField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const n = lakhs(value);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} inputMode="decimal" placeholder="18.5" value={value} onChange={(e) => onChange(e.target.value)} />
      <FieldDescription>
        {n !== null && n > 1000
          ? `This appears to be in rupees and will be saved as ${(n / 100000).toFixed(2)} lakhs per annum.`
          : "In lakhs per annum (LPA). Optional."}
      </FieldDescription>
    </Field>
  );
}

export function ApplyPage({ listingId }: { listingId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ids = { form: useId(), file: useId(), cur: useId(), exp: useId(), notice: useId(), city: useId(), consent: useId() };
  const fileInput = useRef<HTMLInputElement>(null);
  const [resume, setResume] = useState<Resume | null>(null);
  const [form, setForm] = useState({ current: "", expected: "", notice: "", city: "", relocate: "" });
  const [consent, setConsent] = useState(false);

  const job = useQuery({
    queryKey: ["board", "job", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/public/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const previous = useQuery({ queryKey: ["resumes"], queryFn: () => unwrapList(api.GET("/v1/screening/resumes/mine")) });
  const upload = useMutation({
    mutationFn: uploadResume,
    onSuccess: (r) => {
      if (r.status === "ready") setResume(r);
      void queryClient.invalidateQueries({ queryKey: ["resumes"] });
    },
  });
  const submit = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/application/applications", {
        body: {
          listing_id: listingId,
          resume_id: resume!.id,
          consent: { ai_processing: true, version: CONSENT_VERSION },
          current_ctc_lpa: lakhs(form.current),
          expected_ctc_lpa: lakhs(form.expected),
          notice_period_days: form.notice ? (Number(form.notice) as 0 | 15 | 30 | 60 | 90) : null,
          current_city: form.city,
          willing_to_relocate: form.relocate ? form.relocate === "yes" : null,
        },
      })),
    onSuccess: (app) => {
      void queryClient.invalidateQueries({ queryKey: ["applications"] });
      void navigate({ to: "/applications/$applicationId", params: { applicationId: app.id } });
    },
  });

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      upload.reset();
      setResume(null);
      upload.mutate(file); // the service gives the reason
      return;
    }
    setResume(null);
    upload.mutate(file);
  };
  const rejected = upload.data?.status === "rejected" ? upload.data.reason : null;
  const latest = previous.data?.[0];
  const ready = !!resume && consent && !submit.isPending;

  return (
    <CandidateShell
      title="Apply"
      tabTitle={job.data ? `Apply for ${job.data.title}` : undefined}
      back={{ title: [job.data?.title || "Job", job.data?.company].filter(Boolean).join(" · "), href: `/jobs/${listingId}` }}
      head={{ description: resume ? "Add your details, then send your application" : "Start with your resume" }}
      foot={
        <>
          <p className={cn("text-sm text-muted-foreground", ready && "max-sm:hidden")} role="status">
            {!resume ? "Add your resume to continue." : !consent ? "Accept the notice to continue." : "Ready to send."}
          </p>
          <Button type="submit" form={ids.form} className="max-sm:flex-1" disabled={!ready || job.data?.open === false}>
            {submit.isPending ? <Spinner /> : null} Send application
          </Button>
        </>
      }
    >
      <form
        id={ids.form}
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) submit.mutate();
        }}
      >
        {job.data && !job.data.open ? <Note tone="warning" title="This job is no longer accepting applications" /> : null}
        <section aria-label="Your resume" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3 panel px-4 py-3" data-testid={resume ? "resume-ready" : undefined}>
            <FileText className="size-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-medium">{resume ? resume.filename : "Your resume"}</h2>
              <p className="text-xs text-muted-foreground">{resume ? "Checked and ready to send" : "PDF or Word (.docx), up to 10 MB. Scanned documents are not supported."}</p>
            </div>
            <input
              ref={fileInput}
              id={ids.file}
              aria-label="Resume file"
              tabIndex={-1}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              data-testid="resume-input"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {resume ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setResume(null)}>Replace</Button>
            ) : (
              <div className="flex min-w-0 flex-wrap gap-2 max-sm:w-full max-sm:flex-col">
                {latest ? (
                  <Button type="button" variant="outline" className="min-w-0" onClick={() => setResume(latest)}>
                    <span className="truncate">Use {latest.filename} ({date(latest.created_at)})</span>
                  </Button>
                ) : null}
                <Button type="button" variant="outline" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
                  {upload.isPending ? <Spinner /> : <Upload aria-hidden />} {upload.isPending ? "Checking your file" : "Upload resume"}
                </Button>
              </div>
            )}
          </div>
          {rejected ? <Note tone="destructive" title="This file cannot be used">{rejected}</Note> : null}
          {upload.error ? <Note tone="destructive" title={errorMessage(upload.error)} /> : null}
        </section>

        <FieldGroup className="grid gap-4 md:grid-cols-2">
          <CtcField id={ids.cur} label="Current CTC" value={form.current} onChange={(current) => setForm({ ...form, current })} />
          <CtcField id={ids.exp} label="Expected CTC" value={form.expected} onChange={(expected) => setForm({ ...form, expected })} />
          <Field>
            <FieldLabel htmlFor={ids.notice}>Notice period</FieldLabel>
            <Select value={form.notice} onValueChange={(notice) => setForm({ ...form, notice })}>
              <SelectTrigger id={ids.notice}>
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {NOTICE_PERIODS.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={ids.city}>Current city</FieldLabel>
            <Input id={ids.city} value={form.city} maxLength={80} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          <FieldSet className="md:col-span-2">
            <FieldLegend variant="label">Willing to relocate?</FieldLegend>
            <RadioGroup value={form.relocate} onValueChange={(relocate) => setForm({ ...form, relocate })} className="flex gap-6">
              {[["yes", "Yes"], ["no", "No"]].map(([value, label]) => (
                <Field key={value} orientation="horizontal" className="w-auto">
                  <RadioGroupItem value={value!} id={`${ids.city}-${value}`} />
                  <FieldLabel htmlFor={`${ids.city}-${value}`} className="font-normal">{label}</FieldLabel>
                </Field>
              ))}
            </RadioGroup>
            <FieldDescription>These details are optional. The hiring team sees them, and they are never used in scoring.</FieldDescription>
          </FieldSet>
        </FieldGroup>

        <Note tone="info" title={NOTICE.title}>
          <ul className="flex max-w-prose list-disc flex-col gap-1.5 pl-4">
            {NOTICE.points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Note>
        <Field orientation="horizontal">
          <Checkbox id={ids.consent} checked={consent} onCheckedChange={(v) => setConsent(v === true)} data-testid="consent" />
          <FieldLabel htmlFor={ids.consent} className="font-normal">
            I have read this notice and consent to AI processing of my application.
          </FieldLabel>
        </Field>
        {submit.error ? <Note tone="destructive" title={errorMessage(submit.error)}>{submit.error instanceof ApiError ? submit.error.detail : null}</Note> : null}
      </form>
    </CandidateShell>
  );
}
