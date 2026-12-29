import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { MapPin, Search, Share2 } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { TablePager } from "@hirevine/ui/blocks/table-pager";
import { TimeAgo } from "@hirevine/ui/blocks/time-ago";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Empty, EmptyArt, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { toast } from "@hirevine/ui/components/sonner";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap, unwrapList } from "@hirevine/web-core";
import { useDebounced, usePages } from "@hirevine/web-core/pages";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { date, SENIORITY } from "../lib/format";
import { PublicShell } from "./shell";

// The Markdown renderer is larger than the rest of this page, so it comes with the first job someone opens. The import
// starts with the page, beside the request for the job.
const loadMarkdown = () => import("@hirevine/ui/blocks/markdown");
const Markdown = lazy(() => loadMarkdown().then((m) => ({ default: m.Markdown })));

export type JobSearch = { q?: string; city?: string };

/** The public job board: published listings, newest first. It searches as people type, and the search is in the
 *  address. No sign-in needed. */
export function JobBoardPage({ q = "", city = "" }: JobSearch) {
  const navigate = useNavigate();
  const [role, setRole] = useState(q);
  const [place, setPlace] = useState(city);
  const words = useDebounced(`${role.trim()}\n${place.trim()}`);
  const query = words.replace("\n", " ").trim();
  useEffect(() => {
    const [r = "", p = ""] = words.split("\n");
    // The page number goes too: a new search starts at the first.
    if (r !== q || p !== city) void navigate({ to: "/jobs", replace: true, search: { ...(r ? { q: r } : {}), ...(p ? { city: p } : {}) } });
  }, [words]); // eslint-disable-line react-hooks/exhaustive-deps
  const { list: jobs, rows, pager } = usePages(["board", query], (page) =>
    unwrap(api.GET("/v1/listing/public/listings", { params: { query: { q: query, ...page } } })), { pageSize: 12 });
  return (
    <PublicShell title="Find jobs" head={null}>
      <div className="-mx-4 -mt-4 flex shrink-0 flex-col gap-4 border-b px-4 py-6 md:-mx-6 md:-mt-6 md:px-6 md:py-8">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance">Find a role with a fair, clear process</h1>
          <p className="text-muted-foreground">Every candidate is reviewed the same way and hears back with reasons.</p>
        </div>
        <div role="search" className="flex max-w-3xl flex-col gap-2 sm:flex-row">
          <InputGroup className="max-md:h-11 max-md:[&_input]:h-11 sm:flex-[5]">
            <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
            <InputGroupInput type="search" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role, skill or company" aria-label="Search jobs" maxLength={60} />
          </InputGroup>
          <InputGroup className="max-md:h-11 max-md:[&_input]:h-11 sm:flex-[3]">
            <InputGroupAddon><MapPin aria-hidden /></InputGroupAddon>
            <InputGroupInput type="search" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="City" aria-label="City" maxLength={36} />
          </InputGroup>
        </div>
      </div>
      {jobs.error ? <Note tone="destructive" title={errorMessage(jobs.error)} /> : null}
      {jobs.isPending ? (
        <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading jobs">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : null}
      {jobs.isSuccess && !rows?.length ? (
        <Empty>
          <EmptyArt kind="search" />
          <EmptyHeader>
            <EmptyTitle>{query ? "No matching jobs" : "No open jobs"}</EmptyTitle>
            <EmptyDescription>
              {query ? "Try fewer keywords, or search by city or company." : "New roles appear here as soon as they are published."}
            </EmptyDescription>
          </EmptyHeader>
          {query ? (
            <EmptyContent><Button variant="outline" onClick={() => { setRole(""); setPlace(""); }}>Show all jobs</Button></EmptyContent>
          ) : null}
        </Empty>
      ) : null}
      {rows?.length ? (
        <>
          <p className="flex justify-between gap-4 text-sm text-muted-foreground">
            <span role="status">{pager.total.toLocaleString("en-IN")} role{pager.total === 1 ? "" : "s"}</span>
            <span>Most recent first</span>
          </p>
          <ul className={cn("motion-list grid gap-4", rows.length > 1 && "md:grid-cols-2")}>
            {rows.map((j) => (
              <li key={j.id}>
                <Link
                  to="/jobs/$listingId"
                  params={{ listingId: j.id }}
                  className="flex h-full flex-col gap-3 panel p-5 transition-colors outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="flex items-start justify-between gap-4">
                    <span className="flex min-w-0 flex-col">
                      <h2 className="type-section">{j.title}</h2>
                      <span className="text-sm text-muted-foreground">{[j.company, j.location].filter(Boolean).join(" · ")}</span>
                    </span>
                    {j.published_at ? <TimeAgo at={j.published_at} className="shrink-0 text-xs text-muted-foreground" /> : null}
                  </span>
                  {j.summary ? <span className="line-clamp-2 text-sm text-muted-foreground">{j.summary}</span> : null}
                  {j.seniority ? <span><Badge variant="info">{SENIORITY[j.seniority]}</Badge></span> : null}
                </Link>
              </li>
            ))}
          </ul>
          {pager.total > pager.pageSize ? <TablePager {...pager} label="Pages of jobs"> roles</TablePager> : null}
        </>
      ) : null}
    </PublicShell>
  );
}

/** Hands the page's address to the phone's share sheet, or copies it. */
async function share(title: string) {
  const url = window.location.href;
  if (navigator.share) await navigator.share({ title, url }).catch(() => undefined);
  else await navigator.clipboard.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Unable to copy the link"));
}

/** The whole process as one line of steps: across the page when there is room, down it on a phone. */
function HiringSteps({ steps }: { steps: { type: string; detail: string }[] }) {
  return (
    <ol className="grid panel p-6 lg:auto-cols-fr lg:grid-flow-col lg:gap-6">
      {steps.map((s, i) => {
        const stage = STAGES[s.type as StageType];
        return (
          <li key={s.type} className="relative flex gap-4 pb-6 last:pb-0 lg:flex-col lg:gap-3 lg:pb-0">
            {i < steps.length - 1 ? (
              <span aria-hidden className="absolute top-10 bottom-0 left-5 w-px bg-border lg:top-5 lg:right-[-1.5rem] lg:bottom-auto lg:left-10 lg:h-px lg:w-auto" />
            ) : null}
            <span aria-hidden className="relative flex size-10 shrink-0 items-center justify-center rounded-full border bg-card">
              <stage.icon className="size-4" />
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs text-muted-foreground">Step {i + 1}</span>
              <span className="font-medium">{stage.label}</span>
              <span className="text-sm text-muted-foreground">{s.detail}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** One job's public page: what the role is and what each step of the process asks of you. */
export function JobPage({ listingId }: { listingId: string }) {
  useEffect(() => void loadMarkdown().catch(() => undefined), []);
  const state = useAuth();
  const navigate = useNavigate();
  const signedIn = state.status === "signed-in" && state.user.role === "candidate";
  const job = useQuery({
    queryKey: ["board", "job", listingId],
    queryFn: () => unwrap(api.GET("/v1/listing/public/listings/{listing_id}", { params: { path: { listing_id: listingId } } })),
  });
  const mine = useQuery({
    queryKey: ["applications", "for", listingId],
    queryFn: () => unwrapList(api.GET("/v1/application/applications/mine", { params: { query: { listing_id: listingId } } })),
    enabled: signedIn,
  });
  const existing = mine.data?.find((a) => a.listing_id === listingId);
  const apply = () => {
    if (state.status === "signed-in") void navigate({ to: "/jobs/$listingId/apply", params: { listingId } });
    else void navigate({ to: "/sign-in", search: { redirect: `/jobs/${listingId}/apply` } });
  };
  const j = job.data;
  return (
    <PublicShell
      title={j?.title ?? "Job"}
      back={{ title: "All roles", href: "/jobs" }}
      head={{
        badge: j?.seniority ? <Badge variant="info">{SENIORITY[j.seniority]}</Badge> : null,
        description: j ? [j.company, j.location, `posted ${date(j.published_at)}`].filter(Boolean).join(" · ") : null,
      }}
      foot={
        j ? (
          <>
            <span className="text-sm text-muted-foreground max-sm:hidden">
              {existing ? "You have applied for this role." : j.open ? "About 3 minutes with your resume" : "Not accepting applications"}
            </span>
            <div className="flex gap-2 max-sm:w-full">
              <Button variant="ghost" onClick={() => void share(j.title)}><Share2 aria-hidden /> Share</Button>
              {existing ? (
                <Button asChild className="max-sm:flex-1">
                  <Link to="/applications/$applicationId" params={{ applicationId: existing.id }}>View your application</Link>
                </Button>
              ) : j.open ? (
                <Button className="max-sm:flex-1" onClick={apply} data-testid="apply">Apply</Button>
              ) : null}
            </div>
          </>
        ) : null
      }
    >
      {job.error ? <Note tone="destructive" title={errorMessage(job.error)} /> : null}
      {job.isPending ? <Skeleton className="h-60" /> : null}
      {j ? (
        <>
          {!j.open ? <Note tone="warning" title="This job is no longer accepting applications" /> : null}
          {j.summary ? <p className="max-w-prose text-base">{j.summary}</p> : null}
          <section className="flex flex-col gap-3">
            <h2 className="type-section">Hiring process</h2>
            <HiringSteps steps={j.steps} />
          </section>
          <section className="flex flex-col gap-3">
            <h2 className="type-section">About the role</h2>
            <Suspense fallback={<Skeleton className="h-60" />}><Markdown>{j.description}</Markdown></Suspense>
          </section>
          {j.open && !existing ? (
            <Note tone="info" title="How applying works">
              It takes about 3 minutes with your resume. After you apply, you see each stage of this role and where you stand.
            </Note>
          ) : null}
        </>
      ) : null}
    </PublicShell>
  );
}
