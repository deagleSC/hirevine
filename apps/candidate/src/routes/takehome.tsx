import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, FolderGit2, GitCommitHorizontal, Upload, XCircle } from "lucide-react";
import { useId, useRef, useState, type ComponentProps } from "react";

import { Markdown } from "@hirevine/ui/blocks/markdown";
import { Note } from "@hirevine/ui/blocks/note";
import { PaneSection } from "@hirevine/ui/blocks/pane-section";
import { Toggle } from "@hirevine/ui/blocks/toggle";
import { Badge } from "@hirevine/ui/components/badge";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { duration, timeLeft } from "@hirevine/ui/lib/format";
import { ApiError, errorMessage, isProblem, unwrap } from "@hirevine/web-core";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { useApplication } from "../lib/application";
import { dateTime } from "../lib/format";
import { CandidateShell } from "./shell";

type TakeHome = components["schemas"]["TakeHomeCandidate"];
type ShellProps = Omit<ComponentProps<typeof CandidateShell>, "children">;
type Pending = { kind: "github"; url: string } | { kind: "document"; file: File };

async function handInDocument(t: TakeHome, file: File): Promise<TakeHome> {
  const start = await unwrap(api.POST("/v1/assessment/takehomes/{takehome_id}/uploads", {
    params: { path: { takehome_id: t.id } },
    body: { filename: file.name, size_bytes: file.size },
  }));
  const put = await fetch(start.upload.url, { method: start.upload.method, headers: start.upload.headers, body: file });
  if (!put.ok) throw await ApiError.from(put);
  return unwrap(api.POST("/v1/assessment/takehomes/{takehome_id}/document", {
    params: { path: { takehome_id: t.id } },
    body: { key: start.key, filename: file.name },
  }));
}

/** What the review looks for: each rubric line with its share of the score, then who decides. */
function HowReviewed({ t }: { t: TakeHome }) {
  const total = t.rubric.reduce((sum, r) => sum + Math.max(r.weight, 0), 0) || 1;
  return (
    <PaneSection title="How it is scored">
      <ul className="flex flex-wrap gap-2">
        {t.rubric.map((r) => (
          <li key={r.name}><Badge variant="secondary">{r.name} {Math.round((Math.max(r.weight, 0) / total) * 100)}%</Badge></li>
        ))}
      </ul>
      {t.rubric.some((r) => r.description) ? (
        <ul className="flex max-w-prose flex-col gap-1 text-sm text-muted-foreground">
          {t.rubric.filter((r) => r.description).map((r) => <li key={r.name}><span className="font-medium text-foreground">{r.name}:</span> {r.description}</li>)}
        </ul>
      ) : null}
      <p className="max-w-prose text-sm text-muted-foreground">
        AI scores your work against these criteria and cites its evidence. The hiring team reviews that evidence and decides. Text meant to influence the AI is ignored and reported.
      </p>
    </PaneSection>
  );
}

function Submitted({ t }: { t: TakeHome }) {
  const s = t.submission!;
  return (
    <Note tone="success" title="Assignment submitted">
      {s.kind === "github" ? (
        <span className="flex flex-col gap-1">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <FolderGit2 className="size-4" aria-hidden />
            <a href={s.url ?? "#"} target="_blank" rel="noreferrer" className="font-medium text-link hover:opacity-80">{s.repo_full_name}</a>
            <span className="inline-flex items-center gap-1 font-mono text-xs">
              <GitCommitHorizontal className="size-3.5" aria-hidden /> {s.commit_sha?.slice(0, 7)}
            </span>
          </span>
          <span>Submitted {dateTime(s.submitted_at)}. This commit will be reviewed. Later changes are not considered.</span>
        </span>
      ) : (
        <span className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="size-4" aria-hidden /> <span className="font-medium">{s.filename}</span>
          </span>
          <span>Submitted {dateTime(s.submitted_at)}.</span>
        </span>
      )}
      <span className="mt-1 block">The hiring team will review it next. You will be notified here of any update.</span>
    </Note>
  );
}

type Kind = Pending["kind"];
const KINDS: Record<Kind, string> = { github: "GitHub repo", document: "Upload file" };

/** An open take-home, read top to bottom: the time, the brief, how it's reviewed, then what to hand in. The one
 *  action stays at the foot; pressed too early, it goes to what's missing. */
function Open({ t, shell, onDone, onRefused }: { t: TakeHome; shell: ShellProps; onDone: (t: TakeHome) => void; onRefused: () => void }) {
  const uid = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const [kind, setKind] = useState<Kind>(t.submission_types[0] ?? "github");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [asking, setAsking] = useState(false);
  const [missing, setMissing] = useState(false);
  const send = useMutation({
    mutationFn: (p: Pending) =>
      p.kind === "github"
        ? unwrap(api.POST("/v1/assessment/takehomes/{takehome_id}/github", { params: { path: { takehome_id: t.id } }, body: { url: p.url } }))
        : handInDocument(t, p.file),
    onSuccess: onDone,
    onError: () => {
      setFile(null);
      onRefused(); // a refused try is recorded: show it under "Earlier tries"
      requestAnimationFrame(() => document.getElementById(`${uid}-hand-in`)?.scrollIntoView({ block: "start" }));
    },
  });
  const pending: Pending | null = kind === "github" ? (url.trim() ? { kind, url: url.trim() } : null) : file ? { kind, file } : null;
  const handIn = () => {
    setMissing(!pending);
    if (pending) return setAsking(true);
    (kind === "github" ? urlInput : pick).current?.focus();
  };
  const github = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handIn();
      }}
    >
      <Field data-invalid={missing || undefined}>
        <FieldLabel htmlFor={`${uid}-url`}>Repository link</FieldLabel>
        <Input
          ref={urlInput}
          id={`${uid}-url`}
          type="url"
          inputMode="url"
          placeholder="https://github.com/your-name/your-project"
          value={url}
          aria-invalid={missing || undefined}
          aria-describedby={`${uid}-url-help`}
          onChange={(e) => {
            setUrl(e.target.value);
            setMissing(false);
          }}
        />
        {missing ? <FieldError>Enter the link to your repository.</FieldError> : null}
        <FieldDescription id={`${uid}-url-help`}>
          A public repository, up to {t.max_repo_mb} MB. The latest commit on the default branch is recorded at submission. Later changes are not considered.
        </FieldDescription>
      </Field>
    </form>
  );
  const document_ = (
    <div className="flex flex-col items-start gap-3">
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.docx,.md,.markdown"
        className="sr-only"
        tabIndex={-1}
        aria-label="Document to submit"
        onChange={(e) => {
          const next = e.target.files?.[0];
          e.target.value = "";
          if (!next) return;
          setFile(next);
          setMissing(false);
        }}
      />
      {file ? (
        <p className="flex w-full items-center gap-3 rounded-md bg-muted px-3 py-2 text-sm">
          <FileText className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
          <Button type="button" variant="ghost" size="sm" onClick={() => fileInput.current?.click()}>Change</Button>
        </p>
      ) : (
        <Button ref={pick} type="button" variant="outline" onClick={() => fileInput.current?.click()}>
          <Upload aria-hidden /> Choose a document
        </Button>
      )}
      {missing ? <FieldError>Choose a document to submit.</FieldError> : null}
      <p className="text-sm text-muted-foreground">A PDF, Word (.docx) or Markdown (.md) file, up to {t.max_document_mb} MB. Scanned documents are not supported.</p>
    </div>
  );
  return (
    <CandidateShell
      {...shell}
      foot={
        <>
          <span className="text-sm text-muted-foreground max-sm:hidden">You can send it once. It cannot be changed after that.</span>
          <Button className="max-sm:w-full" onClick={handIn} disabled={send.isPending}>
            {send.isPending ? <Spinner /> : null} {send.isPending ? "Checking your work" : "Send take-home"}
          </Button>
        </>
      }
    >
      {t.deadline_at ? (
        <Note tone="warning" title={`Due ${dateTime(t.deadline_at)}`}>
          {timeLeft(t.deadline_at, t.server_now)}.{t.extended ? " The hiring team has extended your deadline." : ""}
        </Note>
      ) : null}
      <Brief t={t} />
      {t.rubric.length ? <HowReviewed t={t} /> : null}
      <PaneSection title="Your work" id={`${uid}-hand-in`} className="scroll-mt-4">
        {send.error ? (
          <Note tone="destructive" title={isProblem(send.error, "late") ? "The deadline has passed" : "Submission unsuccessful"}>
            {errorMessage(send.error)}
          </Note>
        ) : null}
        {t.submission_types.length > 1 ? (
          <>
            <Toggle
              label="How to send your work"
              value={kind}
              onChange={(k) => { setKind(k); setMissing(false); }}
              options={t.submission_types.map((k) => ({ value: k, label: KINDS[k] }))}
            />
            {kind === "github" ? github : document_}
          </>
        ) : kind === "github" ? (
          github
        ) : (
          document_
        )}
        {t.rejections.length ? (
          <section aria-label="Previous attempts" className="flex flex-col gap-1.5 text-sm">
            <h3 className="font-medium">Previous attempts</h3>
            <ul className="flex flex-col gap-1.5">
              {[...t.rejections].reverse().map((r, i) => (
                <li key={i} className="flex gap-2 text-muted-foreground">
                  <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">
                    {dateTime(r.at)} · {r.url ?? r.filename}: {r.message}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </PaneSection>
      <Dialog open={asking && !!pending} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send your take-home?</DialogTitle>
            <DialogDescription>
              {pending?.kind === "github"
                ? "The repository will be verified and its latest commit recorded. You cannot change your submission afterwards."
                : `${pending?.kind === "document" ? pending.file.name : "The file"} will be verified and submitted. You cannot change your submission afterwards.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              onClick={() => {
                setAsking(false);
                if (pending) send.mutate(pending);
              }}
            >
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </CandidateShell>
  );
}

function Brief({ t }: { t: TakeHome }) {
  return (
    <PaneSection title="Brief">
      {t.brief ? <Markdown className="max-w-prose">{t.brief}</Markdown> : <p className="text-sm">The hiring team has not provided a brief. Submit work that best demonstrates your fit for this role.</p>}
      <p className="text-sm text-muted-foreground">
        {t.effort_hours ? `Expected effort: about ${duration(t.effort_hours * 60)}. ` : ""}Work at your own pace, with your own tools.
      </p>
    </PaneSection>
  );
}

/** The take-home: the time left, the brief, how it's reviewed, and handing in a public GitHub repository or a
 *  document. A refused hand-in says why, and the candidate can fix it and try again until the deadline. */
export function TakeHomePage({ applicationId }: { applicationId: string }) {
  const queryClient = useQueryClient();
  const key = ["takehome", applicationId];
  const q = useQuery({
    queryKey: key,
    retry: (n, err) => !(err instanceof ApiError && err.status === 404) && n < 2,
    queryFn: () => unwrap(api.GET("/v1/assessment/takehomes/by-application/{application_id}", { params: { path: { application_id: applicationId } } })),
    refetchInterval: (query) => (query.state.error instanceof ApiError && query.state.error.status === 404 ? 3000 : false),
  });
  const t = q.data;
  const { role, stage, back } = useApplication(applicationId, "take_home");
  const shell = { title: "Take-home assignment", back, head: { description: [stage, role].filter(Boolean).join(" · ") } };
  return (
    t?.status === "open" ? (
        <Open
          t={t}
          shell={shell}
          onDone={(next) => {
            queryClient.setQueryData(key, next);
            void queryClient.invalidateQueries({ queryKey: ["applications"] });
          }}
          onRefused={() => void queryClient.invalidateQueries({ queryKey: key })}
        />
      ) : (
        <CandidateShell {...shell}>
          {q.isPending ? (
            <Skeleton className="h-72" />
          ) : q.error instanceof ApiError && q.error.status === 404 ? (
            <Note tone="info" title="Your assignment is being prepared">This page updates automatically.</Note>
          ) : q.error ? (
            <Note tone="destructive" title="Unable to load your assignment">{errorMessage(q.error)}</Note>
          ) : t ? (
            <>
              {t.status === "submitted" ? <Submitted t={t} /> : null}
              {t.status === "missed" ? (
                <Note tone="warning" title="The deadline has passed">
                  {t.deadline_at ? `It was due ${dateTime(t.deadline_at)}. ` : ""}The hiring team can extend the deadline. You will be notified here if they do.
                </Note>
              ) : null}
              {t.status === "closed" ? <Note tone="info" title="This assignment is closed">No further action is needed.</Note> : null}
              <Brief t={t} />
              {t.rubric.length ? <HowReviewed t={t} /> : null}
            </>
          ) : null}
        </CandidateShell>
      )
  );
}
