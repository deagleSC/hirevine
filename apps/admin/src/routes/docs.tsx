import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { Archive, ArrowLeft, ArrowRight, Code, Compass, ExternalLink, FileQuestion, FileText, Layers, Palette, ListTree, Scale, Search, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@hirevine/ui/components/item";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@hirevine/ui/components/sheet";

import { DocNav } from "../components/doc-nav";
import { DocSearch } from "../components/doc-search";
import { DocText } from "../components/doc-text";
import { DocToc, DocTocFold } from "../components/doc-toc";
import { AdminShell } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { ELSEWHERE, library, loadDoc, outline, sourceUrl, type DocGroup, type DocLink } from "../lib/docs";

const ICONS: Record<string, LucideIcon> = {
  Product: Compass,
  "Working on the code": Code,
  Design: Palette,
  "What each phase shipped": Layers,
  "Decision records": Scale,
  "Older plans": Archive,
};

function Tiles({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="type-section">{title}</h2>
      <ul className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">{children}</ul>
    </section>
  );
}

/** Every document in the repository, and the design screens, component library and Claude Docs beside them. */
function Library({ groups }: { groups: DocGroup[] }) {
  return (
    <div className="flex flex-col gap-8">
      <p className="text-muted-foreground">The repository&apos;s documents, as of this app&apos;s last release. The Claude links open for people they are shared with.</p>
      {groups.map((g) => {
        const Icon = ICONS[g.title] ?? FileText;
        return (
          <Tiles key={g.title} title={g.title}>
            {g.docs.map((d) => (
              <li key={d.slug}>
                <Item asChild variant="outline" className="h-full items-start bg-card">
                  <Link to="/engineering/docs/read/$" params={{ _splat: d.slug }}>
                    <ItemMedia variant="icon"><Icon aria-hidden /></ItemMedia>
                    <ItemContent>
                      <ItemTitle>{d.title}</ItemTitle>
                      <ItemDescription>{d.about}</ItemDescription>
                    </ItemContent>
                  </Link>
                </Item>
              </li>
            ))}
          </Tiles>
        );
      })}
      {ELSEWHERE.map((g) => (
        <Tiles key={g.title} title={g.title}>
          {g.links.map((l) => (
            <li key={l.url}>
              <Item asChild variant="outline" className="h-full items-start bg-card">
                <a href={l.url} target="_blank" rel="noreferrer">
                  <ItemContent>
                    <ItemTitle>{l.title}</ItemTitle>
                    <ItemDescription>{l.about}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <ExternalLink aria-hidden className="size-4 text-muted-foreground" />
                    <span className="sr-only">(opens in a new tab)</span>
                  </ItemActions>
                </a>
              </Item>
            </li>
          ))}
        </Tiles>
      ))}
    </div>
  );
}

function Neighbour({ doc, next }: { doc: DocLink; next?: boolean }) {
  return (
    <Item asChild variant="outline" size="sm" className={next ? "text-right @lg:col-start-2" : undefined}>
      <Link to="/engineering/docs/read/$" params={{ _splat: doc.slug }}>
        {next ? null : <ArrowLeft aria-hidden className="size-4 text-muted-foreground" />}
        <ItemContent>
          <span className="text-xs text-muted-foreground">{next ? "Next" : "Previous"}</span>
          <ItemTitle className={next ? "ml-auto" : undefined}>{doc.title}</ItemTitle>
        </ItemContent>
        {next ? <ArrowRight aria-hidden className="size-4 text-muted-foreground" /> : null}
      </Link>
    </Item>
  );
}

/** One document, with its headings beside it where there is room, and the documents before and after it. */
function Reading({ path, text, groups }: { path: string; text: string; groups: DocGroup[] }) {
  const hash = useRouterState({ select: (s) => s.location.hash });
  const headings = useMemo(() => outline(text), [text]);
  const all = groups.flatMap((g) => g.docs);
  const at = all.findIndex((d) => d.slug === path);
  const before = at > 0 ? all[at - 1] : undefined;
  const after = at >= 0 ? all[at + 1] : undefined;

  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, [text, hash]);

  return (
    <div className="flex items-start gap-10">
      <div className="mx-auto max-w-3xl min-w-0 flex-1">
        {headings.length > 2 ? <DocTocFold headings={headings} /> : null}
        <article>
          <DocText slug={path}>{text}</DocText>
        </article>
        <Button asChild variant="outline" size="sm" className="mt-8 md:hidden">
          <a href={sourceUrl(path)} target="_blank" rel="noreferrer">
            <ExternalLink aria-hidden /> On GitHub
          </a>
        </Button>
        {before || after ? (
          <nav aria-label="Previous and next" className="mt-12 grid gap-3 border-t pt-6 @lg:grid-cols-2">
            {before ? <Neighbour doc={before} /> : null}
            {after ? <Neighbour doc={after} next /> : null}
          </nav>
        ) : null}
      </div>
      {headings.length > 2 ? <DocToc headings={headings} /> : null}
    </div>
  );
}

/** The docs: the tree of documents stays while the library, or the document at `path`, changes beside it. */
export function DocsPage({ path }: { path?: string }) {
  const groups = useQuery({ queryKey: ["docs", "library"], queryFn: library, staleTime: Infinity });
  const doc = useQuery({ queryKey: ["docs", "one", path], queryFn: () => loadDoc(path!), staleTime: Infinity, enabled: Boolean(path) });
  const [searching, setSearching] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const search = useCallback((open: boolean) => setSearching(open), []);
  const text = path ? doc.data : undefined;
  const title = path ? (/^# (.+)$/m.exec(text ?? "")?.[1] ?? (doc.isPending ? "Document" : path)) : "Docs";
  const group = groups.data?.find((g) => g.docs.some((d) => d.slug === path));

  // Choosing a document closes the sheet it was chosen from.
  useEffect(() => setBrowsing(false), [path]);

  return (
    <AdminShell
      fill
      title={title}
      crumbs={path ? [{ title: "Docs", href: "/engineering/docs" }] : undefined}
      actions={
        <>
          <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Browse the docs" onClick={() => setBrowsing(true)}><ListTree aria-hidden /></Button>
          <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Search the docs" onClick={() => setSearching(true)}><Search aria-hidden /></Button>
          {path && text ? (
            <Button asChild variant="outline" size="sm" className="max-md:hidden">
              <a href={sourceUrl(path)} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden /> On GitHub
              </a>
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex min-h-0 flex-1">
        {groups.data ? <DocNav groups={groups.data} path={path} onSearch={() => setSearching(true)} className="hidden w-72 shrink-0 border-r xl:flex" /> : null}
        {/* Focusable, so the keyboard can scroll a page of plain text. Its own scroll position for each document. */}
        <div key={path ?? ""} tabIndex={0} role="group" aria-label={title} className="motion-page @container min-h-0 min-w-0 flex-1 overflow-y-auto p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset md:p-8">
          <QueryState isPending={groups.isPending || (Boolean(path) && doc.isPending)} error={groups.error ?? doc.error} label={path ? "the document" : "docs"} />
          {path && text === null ? <Nothing icon={FileQuestion} title="No such document" description="It may have been renamed. Look for it in the list of docs." /> : null}
          {groups.data && !path ? <Library groups={groups.data} /> : null}
          {groups.data && path && text ? (
            <>
              {group ? <p className="mx-auto mb-4 text-sm text-muted-foreground @min-[50rem]:mx-0">{group.title}</p> : null}
              <Reading path={path} text={text} groups={groups.data} />
            </>
          ) : null}
        </div>
      </div>
      <Sheet open={browsing} onOpenChange={setBrowsing}>
        <SheetContent side="left" className="gap-0 p-0">
          <SheetHeader><SheetTitle>Documents</SheetTitle></SheetHeader>
          {groups.data ? <DocNav groups={groups.data} path={path} className="min-h-0 w-full flex-1" /> : null}
        </SheetContent>
      </Sheet>
      {groups.data ? <DocSearch groups={groups.data} open={searching} onOpenChange={search} /> : null}
    </AdminShell>
  );
}
