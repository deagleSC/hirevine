import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FileText, ShieldCheck, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { AppPane } from "@hirevine/ui/blocks/app-pane";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Checkbox } from "@hirevine/ui/components/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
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
  const ids = { file: useId(), cur: useId(), exp: useId(), notice: useId(), city: useId(), consent: useId() };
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
    <CandidateShell title="Apply" tabTitle={job.data ? `Apply for ${job.data.title}` : undefined} crumbs={[{ title: "Find jobs", href: "/jobs" }, { title: job.data?.title || "Job", href: `/jobs/${listingId}` }]} fill task>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) submit.mutate();
        }}
      >
        <AppPane
          foot={
            <>
              <p className="text-sm text-muted-foreground" role="status">{!resume ? "Upload your resume to continue." : !consent ? "Accept the notice to continue." : "Ready to submit."}</p>
              <Button type="submit" className="max-sm:w-full" disabled={!ready || job.data?.open === false}>
                {submit.isPending ? <Spinner /> : null} Submit application
              </Button>
            </>
          }
        >
        {job.isPending ? <Skeleton className="h-10 w-80" /> : null}
        {job.data ? (
          <div>
            <h2 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">{job.data.title}</h2>
            <p className="text-muted-foreground">{[job.data.company, job.data.location].filter(Boolean).join(" · ")}</p>
          </div>
        ) : null}
        {job.data && !job.data.open ? <Note tone="warning" title="This job is no longer accepting applications" /> : null}

        <Card>
          <CardHeader>
            <CardTitle>Your resume</CardTitle>
            <CardDescription>PDF or Word (.docx), up to 10 MB. Scanned documents are not supported.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {resume ? (
              <div className="flex items-center gap-3 rounded-md bg-muted px-3 py-2 text-sm" data-testid="resume-ready">
                <FileText className="size-4" aria-hidden />
                <span className="font-medium">{resume.filename}</span>
                <span className="text-muted-foreground">ready</span>
                <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={() => setResume(null)}>
                  Change
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 max-sm:flex-col max-sm:items-stretch">
                <input
                  ref={fileInput}
                  id={ids.file}
                  aria-label="Resume file"
                  tabIndex={-1}
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  className="sr-only"
                  data-testid="resume-input"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
                <Button type="button" variant="outline" onClick={() => fileInput.current?.click()} disabled={upload.isPending}>
                  {upload.isPending ? <Spinner /> : <Upload aria-hidden />} {upload.isPending ? "Verifying your file" : "Upload resume"}
                </Button>
                {latest ? (
                  <Button type="button" variant="secondary" className="min-w-0" onClick={() => setResume(latest)}>
                    <FileText aria-hidden /> <span className="truncate">Use {latest.filename} ({date(latest.created_at)})</span>
                  </Button>
                ) : null}
              </div>
            )}
            {rejected ? <Note tone="destructive" title="This file cannot be used">{rejected}</Note> : null}
            {upload.error ? <Note tone="destructive" title={errorMessage(upload.error)} /> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Current employment</CardTitle>
            <CardDescription>Optional. Shared only with the hiring team and never used in scoring.</CardDescription>
          </CardHeader>
          <CardContent>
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
                  <Field orientation="horizontal">
                    <RadioGroupItem value="yes" id={`${ids.city}-yes`} />
                    <FieldLabel htmlFor={`${ids.city}-yes`} className="font-normal">Yes</FieldLabel>
                  </Field>
                  <Field orientation="horizontal">
                    <RadioGroupItem value="no" id={`${ids.city}-no`} />
                    <FieldLabel htmlFor={`${ids.city}-no`} className="font-normal">No</FieldLabel>
                  </Field>
                </RadioGroup>
              </FieldSet>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5" aria-hidden /> {NOTICE.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
              {NOTICE.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Field orientation="horizontal">
              <Checkbox id={ids.consent} checked={consent} onCheckedChange={(v) => setConsent(v === true)} data-testid="consent" />
              <FieldLabel htmlFor={ids.consent} className="font-normal">
                I have read this notice and consent to AI processing of my application.
              </FieldLabel>
            </Field>
          </CardContent>
        </Card>

        {submit.error ? <Note tone="destructive" title={errorMessage(submit.error)}>{submit.error instanceof ApiError ? submit.error.detail : null}</Note> : null}
        </AppPane>
      </form>
    </CandidateShell>
  );
}
