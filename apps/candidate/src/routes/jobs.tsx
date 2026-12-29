import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { MapPin, Search } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@hirevine/ui/components/card";
import { Empty, EmptyArt, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { Input } from "@hirevine/ui/components/input";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage, unwrap, unwrapList } from "@hirevine/web-core";
import { useAuth } from "@hirevine/web-core/react";

import { api } from "../api";
import { date, SENIORITY } from "../lib/format";
import { PublicShell } from "./shell";

// The Markdown renderer is larger than the rest of this page, so it comes with the first job someone opens. The import
// starts with the page, beside the request for the job.
const loadMarkdown = () => import("@hirevine/ui/blocks/markdown");
const Markdown = lazy(() => loadMarkdown().then((m) => ({ default: m.Markdown })));

function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The public job board: published listings, newest first, with search. No sign-in needed. */
export function JobBoardPage() {
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  const jobs = useInfiniteQuery({
    queryKey: ["board", query],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/listing/public/listings", { params: { query: { q: query, limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = jobs.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <PublicShell title="Find jobs">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h2 className="font-heading text-3xl font-semibold tracking-tight">Find your next role</h2>
          <p className="text-muted-foreground">Every application receives a decision and feedback based on your own work.</p>
        </div>
        <div className="relative max-w-xl">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Role, company or city"
            aria-label="Search jobs"
            className="pl-9"
          />
        </div>
        {jobs.error ? <Note tone="destructive" title={errorMessage(jobs.error)} /> : null}
        {jobs.isPending ? (
          <div className="flex flex-col gap-4" role="status" aria-label="Loading jobs">
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
          </div>
        ) : null}
        {jobs.isSuccess && !items.length ? (
          <Empty>
            <EmptyArt kind="search" />
            <EmptyHeader>
              <EmptyTitle>{query ? "No matching jobs" : "No open jobs"}</EmptyTitle>
              <EmptyDescription>
                {query ? "Try fewer keywords, or search by city or company." : "New roles appear here as soon as they are published."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        <ul className="motion-list flex flex-col gap-4">
          {items.map((j) => (
            <li key={j.id}>
              <Link
                to="/jobs/$listingId"
                params={{ listingId: j.id }}
                className="group block h-full rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Card className="h-full transition-colors group-hover:border-foreground/30">
                  <CardHeader>
                    <CardTitle>{j.title}</CardTitle>
                    <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {j.company ? <span>{j.company}</span> : null}
                      {j.location ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3.5" aria-hidden /> {j.location}
                        </span>
                      ) : null}
                      {j.seniority ? <Badge variant="outline">{SENIORITY[j.seniority]}</Badge> : null}
                    </CardDescription>
                  </CardHeader>
                  {j.summary ? (
                    <CardContent>
                      <p className="line-clamp-3 text-sm text-muted-foreground">{j.summary}</p>
                    </CardContent>
                  ) : null}
                  <CardFooter className="mt-auto text-xs text-muted-foreground">
                    <span>Posted {date(j.published_at)}</span>
                  </CardFooter>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
        {jobs.hasNextPage ? (
          <div>
            <Button variant="outline" size="sm" onClick={() => void jobs.fetchNextPage()} disabled={jobs.isFetchingNextPage}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </PublicShell>
  );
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
    <PublicShell title="Job" tabTitle={j?.title} crumbs={[{ title: "Find jobs", href: "/jobs" }]}>
      <div className="flex flex-col gap-6">
        {job.error ? <Note tone="destructive" title={errorMessage(job.error)} /> : null}
        {job.isPending ? <Skeleton className="h-60" /> : null}
        {j ? (
          <>
            <div
              data-testid="job-header"
              className="z-10 -mx-4 flex flex-col gap-3 border-b bg-background/95 px-4 pb-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:sticky sm:-top-4 sm:flex-row sm:items-center sm:justify-between sm:py-4 md:-top-8 md:-mx-8 md:px-8"
            >
              <div className="flex min-w-0 flex-col gap-2">
                <h2 className="font-heading text-2xl font-semibold tracking-tight md:text-3xl">{j.title}</h2>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
                  {j.company ? <span>{j.company}</span> : null}
                  {j.location ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-4" aria-hidden /> {j.location}
                    </span>
                  ) : null}
                  {j.seniority ? <Badge variant="outline">{SENIORITY[j.seniority]}</Badge> : null}
                  <span className="text-sm">Posted {date(j.published_at)}</span>
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2 max-sm:hidden">
                {existing ? (
                  <Button asChild>
                    <Link to="/applications/$applicationId" params={{ applicationId: existing.id }}>View your application</Link>
                  </Button>
                ) : j.open ? (
                  <Button onClick={apply} data-testid="apply">Apply</Button>
                ) : null}
              </div>
            </div>
            {!j.open ? <Note tone="warning" title="This job is no longer accepting applications" /> : null}
            {j.summary ? <p className="text-lg">{j.summary}</p> : null}
            <section className="flex flex-col gap-3">
              <h3 className="font-heading text-xl font-semibold">Hiring process</h3>
              <HiringSteps steps={j.steps} />
            </section>
            <section className="flex flex-col gap-3">
              <h3 className="font-heading text-xl font-semibold">About the role</h3>
              <Suspense fallback={<Skeleton className="h-60" />}><Markdown>{j.description}</Markdown></Suspense>
            </section>
            {/* On a phone the title scrolls away and the action stays by the thumb. */}
            {existing || j.open ? (
              <div className={cn("sticky z-10 -mx-4 border-t bg-background px-4 py-3 sm:hidden", signedIn ? "-bottom-4 -mb-4" : "bottom-0")}>
                {existing ? (
                  <Button asChild className="w-full">
                    <Link to="/applications/$applicationId" params={{ applicationId: existing.id }}>View your application</Link>
                  </Button>
                ) : (
                  <Button className="w-full" onClick={apply}>Apply</Button>
                )}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </PublicShell>
  );
}
