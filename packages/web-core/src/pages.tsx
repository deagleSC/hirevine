// A list that arrives a numbered page at a time. The page is in the address, so a link, a reload and the back button
// all return to it.
import { keepPreviousData, type QueryKey, useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import type { Pager } from "@hirevine/ui/blocks/table-pager";

export { useDebounced } from "./use-debounced";

/** What a list endpoint answers when it is asked for a `page`. */
export interface NumberedPage<T> {
  items: T[];
  page?: number | null;
  total?: number | null;
}

export const PAGE_SIZE = 25;

/** For a route's `validateSearch`: the page a list is on, when it isn't the first. */
export function pageSearch(s: Record<string, unknown>, name = "page"): Record<string, number> {
  const n = Number(s[name]);
  return Number.isInteger(n) && n > 1 ? { [name]: n } : {};
}

/** The page in the address. It goes back to 1 when `scope` changes: a new search or filter is a new list. */
export function usePageParam(scope: unknown = null, name = "page"): [number, (page: number) => void] {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate();
  const key = JSON.stringify(scope);
  const was = useRef(key);
  // The last list's page, until the address has let go of it.
  const stale = useRef<number | null>(null);
  const inAddress = pageSearch(search, name)[name] ?? 1;
  const go = (page: number, replace = false) =>
    void navigate({
      to: ".",
      replace,
      // The rest of the address stays: the filter, the tab, the other list's page.
      search: ((all: Record<string, unknown>) => ({ ...all, [name]: page > 1 ? page : undefined })) as never,
    });
  if (was.current !== key) {
    was.current = key;
    stale.current = inAddress > 1 ? inAddress : null;
  } else if (stale.current !== inAddress) stale.current = null;
  const page = stale.current === null ? inAddress : 1;
  useEffect(() => {
    if (stale.current !== null) go(1, true);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [page, go];
}

/** One page of a list, and what its `TablePager` needs. `rows` is undefined until the first answer; after that the last
 *  page stays while the next one loads, so the table doesn't jump. */
export function usePages<T>(
  queryKey: QueryKey,
  load: (query: { page: number; limit: number }) => Promise<NumberedPage<T>>,
  { pageSize = PAGE_SIZE, param = "page", refetchInterval, enabled = true }: { pageSize?: number; param?: string; refetchInterval?: number | false; enabled?: boolean } = {},
) {
  const [page, onPage] = usePageParam(queryKey, param);
  const list = useQuery({
    queryKey: [...queryKey, { page, pageSize }],
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval,
    queryFn: () => load({ page, limit: pageSize }),
  });
  const pager: Pager = {
    // A page past the end answers with the last one.
    page: list.data?.page ?? page,
    pageSize,
    total: list.data?.total ?? list.data?.items.length ?? 0,
    onPage,
  };
  return { list, rows: list.data?.items, pager };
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
