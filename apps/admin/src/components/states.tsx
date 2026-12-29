import { Search } from "lucide-react";
import type { ReactNode } from "react";

import { TableCard } from "@hirevine/ui/blocks/table-card";
import { TablePager, type Pager } from "@hirevine/ui/blocks/table-pager";
import { Empty, EmptyArt, type EmptyArtKind, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@hirevine/ui/components/input-group";
import { Table } from "@hirevine/ui/components/table";
import { Skeleton } from "@hirevine/ui/components/skeleton";
import { Note } from "@hirevine/ui/blocks/note";
import { errorMessage } from "@hirevine/web-core";

/** Loading rows, an error note, or nothing: the three states every admin list shares. */
export function QueryState({ isPending, error, label }: { isPending: boolean; error: unknown; label: string }) {
  if (error) return <Note tone="destructive" title={errorMessage(error)} />;
  if (!isPending) return null;
  return (
    <div className="flex flex-col gap-2" role="status" aria-label={`Loading ${label}`}>
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
      <Skeleton className="h-10" />
    </div>
  );
}

/** Nothing to list. */
export function Nothing({ title, description, art = "inbox" }: { title: string; description: string; art?: EmptyArtKind }) {
  return (
    <Empty>
      <EmptyArt kind={art} />
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** A list that takes the height that is left: its rows scroll inside, and its pages stay at the foot. */
export function ListCard<T>({ list, rows, pager, label, empty, children }: {
  list: { isPending: boolean; error: unknown };
  rows: T[] | undefined;
  pager: Pager;
  /** What it lists: "users". */
  label: string;
  empty: ReactNode;
  children: (rows: T[]) => ReactNode;
}) {
  if (list.error && !rows) return <QueryState isPending={false} error={list.error} label={label} />;
  return (
    <TableCard foot={rows?.length ? <TablePager {...pager} label={`Pages of ${label}`} /> : null}>
      {rows ? (rows.length ? <Table fill>{children(rows)}</Table> : empty) : <div className="p-4"><QueryState isPending error={null} label={label} /></div>}
    </TableCard>
  );
}

/** Search as you type, for the row of filters over a list. */
export function SearchBox({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <InputGroup className="max-w-sm max-sm:max-w-none">
      <InputGroupInput type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <InputGroupAddon><Search aria-hidden /></InputGroupAddon>
    </InputGroup>
  );
}
