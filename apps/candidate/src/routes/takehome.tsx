import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, FileText, FolderGit2, GitCommitHorizontal, ListChecks, Send, Upload, XCircle } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Markdown } from "@hirevine/ui/blocks/markdown";
import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@hirevine/ui/components/tabs";
import { ApiError, errorMessage } from "@hirevine/web-core";
import type { components } from "@hirevine/api-client";

import { api } from "../api";
import { dateTime } from "../lib/format";
import { isProblem, unwrap } from "../lib/http";
import { CandidateShell } from "./shell";

type TakeHome = components["schemas"]["TakeHomeCandidate"];
type Pending = { kind: "github"; url: string } | { kind: "document"; file: File };

/** "in 3 days", "in 5 hours", "in 20 minutes" until the deadline, by the server's clock. */
function timeLeft(deadline: string, serverNow: string) {
  const ms = new Date(deadline).getTime() - new Date(serverNow).getTime();
  if (ms <= 0) return "now";
  const h = ms / 3_600_000;
  if (h >= 48) return `in ${Math.floor(h / 24)} days`;
  if (h >= 1) return `in ${Math.floor(h)} ${Math.floor(h) === 1 ? "hour" : "hours"}`;
  const m = Math.max(1, Math.floor(ms / 60_000));
  return `in ${m} ${m === 1 ? "minute" : "minutes"}`;
}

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

function Brief({ t }: { t: TakeHome }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>The brief</CardTitle>
        <CardDescription>Written by the hiring team. Do the work in your own time, with your own tools.</CardDescription>
      </CardHeader>
      <CardContent>
        {t.brief ? <Markdown>{t.brief}</Markdown> : <p className="text-sm">The hiring team didn't write a brief. Show your best work for this role.</p>}
      </CardContent>
    </Card>
  );
}

/** What the review looks for: one tile per rubric line with its share of the score, then how the AI review works. */
function HowReviewed({ t }: { t: TakeHome }) {
  const total = t.rubric.reduce((sum, r) => sum + Math.max(r.weight, 0), 0) || 1;
  return (
    <Card aria-labelledby="rubric-heading">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks className="size-5 text-muted-foreground" aria-hidden />
          <h3 id="rubric-heading">How it's reviewed</h3>
        </CardTitle>
        <CardDescription>What the review looks for, and how much each part counts.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ol className="grid gap-3 md:grid-cols-2">
          {t.rubric.map((r, i) => {
            const share = Math.round((Math.max(r.weight, 0) / total) * 100);
            return (
              <li key={r.name} className="flex gap-3 rounded-lg border bg-muted/30 p-4">
                <span
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary tabular-nums"
                  aria-hidden
                >
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <h4 className="font-medium">{r.name}</h4>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{share}% of the score</span>
                  </div>
                  {r.description ? <p className="text-sm text-muted-foreground">{r.description}</p> : null}
                  <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <Note tone="ai" title="An AI reviews your work against these points">
          It quotes the parts of your work it relies on, and the hiring team reads those quotes and decides. Text in your work
          aimed at the reviewer is ignored and shown to the team.
        </Note>
      </CardContent>
    </Card>
  );
}

function Submitted({ t }: { t: TakeHome }) {
  const s = t.submission!;
  return (
    <Note tone="success" title="Take-home handed in">
      {s.kind === "github" ? (
        <span className="flex flex-col gap-1">
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <FolderGit2 className="size-4" aria-hidden />
            <a href={s.url ?? "#"} target="_blank" rel="noreferrer" className="font-medium text-link hover:opacity-80">{s.repo_full_name}</a>
            <span className="inline-flex items-center gap-1 font-mono text-xs">
              <GitCommitHorizontal className="size-3.5" aria-hidden /> {s.commit_sha?.slice(0, 7)}
            </span>
          </span>
          <span>Handed in {dateTime(s.submitted_at)}. We review this commit; pushes after it aren't looked at.</span>
        </span>
      ) : (
        <span className="flex flex-col gap-1">
          <span className="inline-flex items-center gap-1.5">
            <FileText className="size-4" aria-hidden /> <span className="font-medium">{s.filename}</span>
          </span>
          <span>Handed in {dateTime(s.submitted_at)}.</span>
        </span>
      )}
      <span className="mt-1 block">You'll get a notification here when there's news.</span>
    </Note>
  );
}

function HandIn({ t, onDone, onRefused }: { t: TakeHome; onDone: (t: TakeHome) => void; onRefused: () => void }) {
  const uid = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const send = useMutation({
    mutationFn: (p: Pending) =>
      p.kind === "github"
        ? unwrap(api.POST("/v1/assessment/takehomes/{takehome_id}/github", { params: { path: { takehome_id: t.id } }, body: { url: p.url } }))
        : handInDocument(t, p.file),
    onSuccess: (next) => {
      setPending(null);
      onDone(next);
    },
    onError: () => {
      setPending(null);
      onRefused(); // a refused try is recorded: show it under "Earlier tries"
    },
  });
  const types = t.submission_types;
  const github = (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (url.trim()) setPending({ kind: "github", url: url.trim() });
      }}
    >
      <Field>
        <FieldLabel htmlFor={`${uid}-url`}>Repository link</FieldLabel>
        <Input id={`${uid}-url`} type="url" inputMode="url" placeholder="https://github.com/your-name/your-project" value={url} onChange={(e) => setUrl(e.target.value)} />
        <FieldDescription>
          Public repositories only, up to {t.max_repo_mb} MB. When you hand in, we record the latest commit on the default branch: pushes
          after that aren't reviewed.
        </FieldDescription>
      </Field>
      <div>
        <Button type="submit" disabled={!url.trim() || send.isPending}>
          {send.isPending && pending?.kind !== "document" ? <Spinner /> : <Send aria-hidden />} Hand in repository
        </Button>
      </div>
    </form>
  );
  const document = (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">A PDF, Word (.docx) or Markdown (.md) file, up to {t.max_document_mb} MB, whose text you can select.</p>
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,.docx,.md,.markdown"
        className="sr-only"
        aria-label="Document to hand in"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setPending({ kind: "document", file });
        }}
      />
      <div>
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()} disabled={send.isPending}>
          {send.isPending ? <Spinner /> : <Upload aria-hidden />} {send.isPending ? "Checking your file" : "Choose a document"}
        </Button>
      </div>
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Hand in your work</CardTitle>
        <CardDescription>
          {t.deadline_at ? (
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="size-4" aria-hidden /> Due {dateTime(t.deadline_at)} ({timeLeft(t.deadline_at, t.server_now)}).
              {t.extended ? " The hiring team gave you extra time." : ""}
            </span>
          ) : null}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {send.error ? (
          <Note tone="danger" title={isProblem(send.error, "late") ? "The deadline has passed" : "That wasn't handed in"}>
            {errorMessage(send.error)}
          </Note>
        ) : null}
        {types.length > 1 ? (
          <Tabs defaultValue={types[0]}>
            <TabsList>
              <TabsTrigger value="github">GitHub repository</TabsTrigger>
              <TabsTrigger value="document">Document</TabsTrigger>
            </TabsList>
            <TabsContent value="github" className="pt-3">{github}</TabsContent>
            <TabsContent value="document" className="pt-3">{document}</TabsContent>
          </Tabs>
        ) : types[0] === "github" ? (
          github
        ) : (
          document
        )}
        {t.rejections.length ? (
          <section aria-label="Earlier tries" className="flex flex-col gap-1.5 text-sm">
            <h3 className="font-medium">Earlier tries</h3>
            <ul className="flex flex-col gap-1.5">
              {[...t.rejections].reverse().map((r, i) => (
                <li key={i} className="flex gap-2 text-muted-foreground">
                  <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    {dateTime(r.at)} · {r.url ?? r.filename}: {r.message}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </CardContent>
      <Dialog open={!!pending && !send.isPending} onOpenChange={(o) => (o ? null : setPending(null))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hand in now?</DialogTitle>
            <DialogDescription>
              {pending?.kind === "github"
                ? "We'll check the repository and record its latest commit. You can't change your hand-in after this."
                : `We'll check ${pending?.kind === "document" ? pending.file.name : "the file"} and hand it in. You can't change your hand-in after this.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Not yet</Button>
            </DialogClose>
            <Button onClick={() => pending && send.mutate(pending)}>
              <Send aria-hidden /> Hand in
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

/** The take-home: the brief and how it's reviewed, the deadline, and handing in a public GitHub repository or a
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
  return (
    <CandidateShell title="Take-home assignment">
      <div className="flex flex-col gap-6">
        <Link to="/applications/$applicationId" params={{ applicationId }} className="inline-flex items-center gap-1 text-sm text-link hover:opacity-80">
          <ArrowLeft className="size-4" aria-hidden /> Back to the application
        </Link>
        <h2 className="font-heading text-3xl font-semibold tracking-tight">Take-home assignment</h2>
        {q.isPending ? (
          <Skeleton className="h-72" />
        ) : q.error instanceof ApiError && q.error.status === 404 ? (
          <Note tone="info" title="Your take-home is being prepared">This page updates by itself.</Note>
        ) : q.error ? (
          <Note tone="danger" title="Couldn't load your take-home">{errorMessage(q.error)}</Note>
        ) : t ? (
          <>
            {t.status === "submitted" ? <Submitted t={t} /> : null}
            {t.status === "missed" ? (
              <Note tone="warning" title="The deadline has passed">
                {t.deadline_at ? `It was due ${dateTime(t.deadline_at)}. ` : ""}The hiring team can give you more time; you'll be notified here if they do.
              </Note>
            ) : null}
            {t.status === "closed" ? <Note tone="info" title="This take-home is closed">You withdrew this application.</Note> : null}
            {t.status === "open" ? (
              <HandIn
                t={t}
                onDone={(next) => {
                  queryClient.setQueryData(key, next);
                  void queryClient.invalidateQueries({ queryKey: ["applications", applicationId] });
                }}
                onRefused={() => void queryClient.invalidateQueries({ queryKey: key })}
              />
            ) : null}
            <Brief t={t} />
            {t.rubric.length ? <HowReviewed t={t} /> : null}
          </>
        ) : null}
      </div>
    </CandidateShell>
  );
}
