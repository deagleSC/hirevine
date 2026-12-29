import { Empty, EmptyArt, type EmptyArtKind, EmptyDescription, EmptyHeader, EmptyTitle } from "@hirevine/ui/components/empty";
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

/** Nothing to list. `art` is the shape of what will be here: rows unless it says otherwise. */
export function Nothing({ title, description, art = "list" }: { title: string; description: string; art?: EmptyArtKind }) {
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
