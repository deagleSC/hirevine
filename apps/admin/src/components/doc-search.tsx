import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ExternalLink, FileText } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";

import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@hirevine/ui/components/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@hirevine/ui/components/dialog";
import { errorMessage } from "@hirevine/web-core";

import { ELSEWHERE, search, type DocGroup } from "../lib/docs";

const LINKS = ELSEWHERE.flatMap((g) => g.links);

/** Search over every document's text, opened with ⌘K or Ctrl+K. Before anything is typed it lists the documents. */
export function DocSearch({ groups, open, onOpenChange }: { groups: DocGroup[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [typed, setTyped] = useState("");
  const q = useDeferredValue(typed.trim());
  const [chosen, setChosen] = useState("");
  const navigate = useNavigate();
  const hits = useQuery({
    queryKey: ["docs", "search", q],
    queryFn: () => search(q, groups),
    enabled: open && q !== "",
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
  const links = q ? LINKS.filter((l) => q.toLowerCase().split(/\s+/).every((w) => `${l.title} ${l.about}`.toLowerCase().includes(w))) : [];

  // The results arrive after the typing, so the first one is chosen again each time they change.
  const first = q ? (hits.data?.[0]?.doc.slug ?? links[0]?.url) : groups[0]?.docs[0]?.slug;
  useEffect(() => setChosen(first ?? ""), [first, hits.data]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey)) return;
      e.preventDefault();
      onOpenChange(!open);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const change = (next: boolean) => {
    if (!next) setTyped("");
    onOpenChange(next);
  };
  const read = (slug: string, hash?: string) => {
    change(false);
    void navigate({ to: "/engineering/docs/read/$", params: { _splat: slug }, hash });
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 md:top-[15%] md:translate-y-0 sm:max-w-2xl">
        <DialogTitle className="sr-only">Search the docs</DialogTitle>
        <DialogDescription className="sr-only">Type to search the text of every document.</DialogDescription>
        {/* Our own search ranks the documents, so the list keeps its order. */}
        <Command shouldFilter={false} value={chosen} onValueChange={setChosen} className="[&_[data-slot=command-input-wrapper]]:h-12">
          <CommandInput value={typed} onValueChange={setTyped} placeholder="Search the docs" aria-label="Search the docs" />
          <CommandList className="max-h-[min(28rem,60svh)]">
            {q ? (
              <>
                {hits.error ? <p role="alert" className="p-6 text-center text-sm">{errorMessage(hits.error)}</p> : null}
                {hits.data && !links.length ? <CommandEmpty>Nothing found. Try fewer words, or part of one.</CommandEmpty> : null}
                {hits.data?.length ? (
                  <CommandGroup heading={hits.data.length === 1 ? "1 document" : `${hits.data.length} documents`}>
                    {hits.data.map((h) => (
                      <CommandItem key={h.doc.slug} value={h.doc.slug} onSelect={() => read(h.doc.slug, h.heading?.id)} className="items-start gap-3 py-2.5">
                        <FileText aria-hidden className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{h.doc.title}</span>
                          {h.heading ? <span className="text-muted-foreground"> · {h.heading.text}</span> : null}
                          <span className="mt-0.5 line-clamp-2 break-words text-muted-foreground">
                            {h.before}
                            <mark className="rounded-sm bg-warning px-0.5 text-warning-foreground">{h.match}</mark>
                            {h.after}
                          </span>
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null}
                {links.length ? (
                  <CommandGroup heading="Elsewhere">
                    {links.map((l) => (
                      <CommandItem key={l.url} value={l.url} onSelect={() => { change(false); window.open(l.url, "_blank", "noreferrer"); }}>
                        <ExternalLink aria-hidden />
                        <span>{l.title}<span className="sr-only"> (opens in a new tab)</span></span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null}
              </>
            ) : (
              groups.map((g) => (
                <CommandGroup key={g.title} heading={g.title}>
                  {g.docs.map((d) => (
                    <CommandItem key={d.slug} value={d.slug} onSelect={() => read(d.slug)}>
                      <FileText aria-hidden />
                      {d.title}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
