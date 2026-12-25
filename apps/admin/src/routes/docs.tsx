import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ExternalLink, FileSearch, Search } from "lucide-react";
import type { ReactNode } from "react";

import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";

import { AdminShell, PageIntro } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { ELSEWHERE, library, search, type DocGroup } from "../lib/docs";

const TILE = "block h-full rounded-lg border bg-card p-4 text-card-foreground outline-none transition-colors hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Tiles({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{children}</ul>
    </section>
  );
}

const Text = ({ title, about, outside }: { title: string; about: string; outside?: boolean }) => (
  <>
    <span className="flex items-center gap-1.5 font-medium">
      {title}
      {outside ? <ExternalLink aria-hidden className="size-3.5 text-muted-foreground" /> : null}
    </span>
    <span className="mt-1 block text-sm text-muted-foreground">{about}</span>
    {outside ? <span className="sr-only"> (opens in a new tab)</span> : null}
  </>
);

function Library({ groups }: { groups: DocGroup[] }) {
  return (
    <>
      {ELSEWHERE.map((g) => (
        <Tiles key={g.title} title={g.title}>
          {g.links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noreferrer" className={TILE}><Text title={l.title} about={l.about} outside /></a>
            </li>
          ))}
        </Tiles>
      ))}
      {groups.map((g) => (
        <Tiles key={g.title} title={g.title === "Design" ? "Design documents" : g.title}>
          {g.docs.map((d) => (
            <li key={d.slug}>
              <Link to="/engineering/docs/read/$" params={{ _splat: d.slug }} className={TILE}><Text title={d.title} about={d.about} /></Link>
            </li>
          ))}
        </Tiles>
      ))}
    </>
  );
}

function Results({ q, groups }: { q: string; groups: DocGroup[] }) {
  const hits = useQuery({ queryKey: ["docs", "search", q], queryFn: () => search(q, groups), staleTime: Infinity, placeholderData: keepPreviousData });
  if (!hits.data) return <QueryState isPending={hits.isPending} error={hits.error} label="results" />;
  return (
    <>
      <p role="status" className="text-sm text-muted-foreground">{hits.data.length === 1 ? "1 document" : `${hits.data.length} documents`}</p>
      {hits.data.length ? (
        <ul className="flex flex-col gap-3">
          {hits.data.map((h) => (
            <li key={h.doc.slug}>
              <Link to="/engineering/docs/read/$" params={{ _splat: h.doc.slug }} hash={h.heading?.id} className={TILE}>
                <span className="font-medium">{h.doc.title}</span>
                {h.heading ? <span className="text-sm text-muted-foreground"> · {h.heading.text}</span> : null}
                <span className="mt-1 block text-sm break-words text-muted-foreground">
                  {h.before}
                  <mark className="rounded-sm bg-warning px-0.5 text-warning-foreground">{h.match}</mark>
                  {h.after}
                </span>
                {h.more ? <span className="mt-1 block text-xs text-muted-foreground">{h.more === 1 ? "1 more line" : `${h.more} more lines`}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Nothing icon={FileSearch} title="Nothing found" description="Try fewer words, or part of one." />
      )}
    </>
  );
}

/** Every document in the repository, and the design screens, component library and Claude Docs beside them. */
export function DocsPage({ q, onSearch }: { q: string; onSearch: (q: string) => void }) {
  const groups = useQuery({ queryKey: ["docs", "library"], queryFn: library, staleTime: Infinity });
  return (
    <AdminShell title="Docs">
      <div className="flex max-w-6xl flex-col gap-8">
        <PageIntro>The repository&apos;s documents, as of this app&apos;s last release. The Claude links open for people they are shared with.</PageIntro>
        <InputGroup className="max-w-xl">
          <InputGroupAddon>
            <Search aria-hidden />
          </InputGroupAddon>
          <InputGroupInput type="search" aria-label="Search the docs" placeholder="Search the docs" value={q} onChange={(e) => onSearch(e.target.value)} />
        </InputGroup>
        <QueryState isPending={groups.isPending} error={groups.error} label="docs" />
        {groups.data ? q.trim() ? <Results q={q.trim()} groups={groups.data} /> : <Library groups={groups.data} /> : null}
      </div>
    </AdminShell>
  );
}
