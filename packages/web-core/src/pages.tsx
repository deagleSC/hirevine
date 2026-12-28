// A list that arrives a page at a time, and the button that asks for the next page.
import { keepPreviousData, type QueryKey, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { Button } from "@hirevine/ui/components/button";

import type { Page } from "./http";

export { useDebounced } from "./use-debounced";

type Paged = { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => Promise<unknown> };

/** `rows` is every row so far, or undefined until the first page is here. `load` gets the cursor to put in the query. */
export function usePages<T>(queryKey: QueryKey, load: (query: { cursor?: string }) => Promise<Page<T>>, { keepPrevious = false } = {}) {
  const list = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    // For a search: keep the rows while a new one loads, so an open dialog in a row isn't unmounted.
    ...(keepPrevious ? { placeholderData: keepPreviousData } : {}),
    queryFn: ({ pageParam }) => load(pageParam ? { cursor: pageParam } : {}),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  return { list, rows: list.data?.pages.flatMap((p) => p.items) };
}

export function ShowMore({ list }: { list: Paged }) {
  if (!list.hasNextPage) return null;
  return (
    <div>
      <Button variant="outline" size="sm" onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
        Load more
      </Button>
    </div>
  );
}

/** Titles by ID for the listings another list shows, asked for 100 at a time (the most one request takes). */
export function useTitles(ids: string[] = [], load: (ids: string[]) => Promise<{ id: string; title: string }[]>): Record<string, string> {
  const wanted = [...new Set(ids)].sort();
  const titles = useQuery({
    queryKey: ["listings", "titles", wanted],
    enabled: wanted.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const some = Array.from({ length: Math.ceil(wanted.length / 100) }, (_, i) => load(wanted.slice(i * 100, (i + 1) * 100)));
      return Object.fromEntries((await Promise.all(some)).flat().map((l) => [l.id, l.title || "Untitled listing"]));
    },
  });
  return titles.data ?? {};
}
