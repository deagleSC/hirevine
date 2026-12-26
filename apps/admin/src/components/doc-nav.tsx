import { Link } from "@tanstack/react-router";
import { ExternalLink, House, Minus, Plus, Search } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@hirevine/ui/components/collapsible";
import { Kbd } from "@hirevine/ui/components/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@hirevine/ui/components/sidebar";
import { cn } from "@hirevine/ui/lib/utils";

import { ELSEWHERE, type DocGroup } from "../lib/docs";

// Long names wrap instead of being cut off.
const ROW = "h-auto min-h-7 py-1 max-md:min-h-11 [&>span:last-child]:overflow-visible [&>span:last-child]:whitespace-normal";

function Section({ title, open, onOpen, children }: { title: string; open: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  return (
    <Collapsible asChild open={open} onOpenChange={onOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton className="font-medium">
            <span>{title}</span>
            <Plus aria-hidden className="ml-auto group-data-[state=open]/collapsible:hidden" />
            <Minus aria-hidden className="ml-auto group-data-[state=closed]/collapsible:hidden" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub className="mr-0 pr-0">{children}</SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

/** Every document as a tree, from shadcn's sidebar-05 block. It sits beside the page on a wide screen, and in a sheet
 *  on a narrow one. */
export function DocNav({ groups, path, onSearch, className }: {
  groups: DocGroup[];
  /** The open document. None on the library page. */
  path?: string;
  onSearch?: () => void;
  className?: string;
}) {
  const here = groups.find((g) => g.docs.some((d) => d.slug === path))?.title;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const list = useRef<HTMLDivElement>(null);
  // A document reached by a link or a search shows its own place in the tree.
  useEffect(() => {
    if (here) setOpen((was) => ({ ...was, [here]: true }));
  }, [here, path]);
  useEffect(() => {
    list.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [path, here, open]);

  const section = (title: string, first: boolean) => ({
    title,
    open: open[title] ?? (title === here || (first && !path)),
    onOpen: (next: boolean) => setOpen((was) => ({ ...was, [title]: next })),
  });

  return (
    <Sidebar collapsible="none" role="navigation" aria-label="Documents" className={cn("bg-background text-foreground", className)}>
      {onSearch ? (
        <SidebarHeader className="p-4 pb-2">
          <button
            type="button"
            onClick={onSearch}
            className="flex h-9 items-center gap-2 rounded-md border border-input bg-transparent px-3 text-sm text-muted-foreground shadow-xs outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
          >
            <Search aria-hidden className="size-4" />
            Search the docs
            <Kbd className="ml-auto" aria-hidden>⌘K</Kbd>
          </button>
        </SidebarHeader>
      ) : null}
      <SidebarContent ref={list}>
        <SidebarGroup className="px-4">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={!path}>
                <Link to="/engineering/docs" aria-current={path ? undefined : "page"}>
                  <House aria-hidden />
                  <span>All documents</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
            {groups.map((g, i) => (
              <Section key={g.title} {...section(g.title, i < 2)}>
                {g.docs.map((d) => (
                  <SidebarMenuSubItem key={d.slug}>
                    <SidebarMenuSubButton asChild isActive={d.slug === path} className={ROW}>
                      <Link to="/engineering/docs/read/$" params={{ _splat: d.slug }} aria-current={d.slug === path ? "page" : undefined}>
                        <span>{d.title}</span>
                      </Link>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                ))}
              </Section>
            ))}
            {ELSEWHERE.map((g) => (
              <Section key={g.title} {...section(g.title, false)}>
                {g.links.map((l) => (
                  <SidebarMenuSubItem key={l.url}>
                    <SidebarMenuSubButton asChild className={ROW}>
                      <a href={l.url} target="_blank" rel="noreferrer">
                        <ExternalLink aria-hidden className="size-3.5!" />
                        <span>{l.title}<span className="sr-only"> (opens in a new tab)</span></span>
                      </a>
                    </SidebarMenuSubButton>
                  </SidebarMenuSubItem>
                ))}
              </Section>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
}
