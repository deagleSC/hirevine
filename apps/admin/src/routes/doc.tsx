import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { ExternalLink, FileQuestion } from "lucide-react";
import { useEffect, useMemo } from "react";

import { Button } from "@hirevine/ui/components/button";

import { DocText } from "../components/doc-text";
import { AdminShell } from "../components/shell";
import { Nothing, QueryState } from "../components/states";
import { loadDoc, outline, sourceUrl } from "../lib/docs";

/** One document, with its headings beside it on a wide screen. */
export function DocPage({ path }: { path: string }) {
  const doc = useQuery({ queryKey: ["docs", "one", path], queryFn: () => loadDoc(path), staleTime: Infinity });
  const hash = useRouterState({ select: (s) => s.location.hash });
  const text = doc.data;
  const headings = useMemo(() => (text ? outline(text) : []), [text]);
  const title = /^# (.+)$/m.exec(text ?? "")?.[1] ?? (doc.isPending ? "Document" : path);

  useEffect(() => {
    if (text && hash) document.getElementById(hash)?.scrollIntoView();
  }, [text, hash]);

  return (
    <AdminShell
      title={title}
      crumbs={[{ title: "Docs", href: "/engineering/docs" }]}
      actions={
        text ? (
          <Button asChild variant="outline" size="sm">
            <a href={sourceUrl(path)} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden /> On GitHub
            </a>
          </Button>
        ) : null
      }
    >
      <QueryState isPending={doc.isPending} error={doc.error} label="the document" />
      {text === null ? <Nothing icon={FileQuestion} title="No such document" description="It may have been renamed. Look for it in the list of docs." /> : null}
      {text ? (
        <div className="flex items-start gap-12">
          <article className="max-w-3xl min-w-0 flex-1">
            <DocText slug={path}>{text}</DocText>
          </article>
          {headings.length > 2 ? (
            <nav aria-label="On this page" className="sticky top-0 hidden max-h-[calc(100svh-7.5rem)] w-64 shrink-0 overflow-y-auto text-sm xl:block">
              <p className="mb-2 font-medium">On this page</p>
              <ul className="flex flex-col gap-1.5">
                {headings.map((h, i) => (
                  <li key={`${h.id} ${i}`} className={h.depth === 3 ? "pl-3" : undefined}>
                    <a href={`#${h.id}`} className="text-muted-foreground hover:text-foreground">{h.text}</a>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>
      ) : null}
    </AdminShell>
  );
}
