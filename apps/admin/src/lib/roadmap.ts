import type { Schemas } from "@hirevine/api-client";

export type Card = Schemas["AdminRoadmapCard"];
export type Status = Card["status"];
export type Track = Card["track"];

export const COLUMNS: { status: Status; title: string }[] = [
  { status: "later", title: "Later" },
  { status: "next", title: "Next" },
  { status: "doing", title: "Doing" },
  { status: "done", title: "Done" },
];

export const TRACKS: Record<Track, string> = { polish: "Polish", run: "Run", prove: "Prove", beyond: "Beyond MVP" };

export const columnTitle = (status: Status) => COLUMNS.find((c) => c.status === status)?.title ?? status;

export const inColumn = (board: Card[], status: Status) => board.filter((c) => c.status === status);

/** The board with `id` in `status`, above `before`, or last without it. The server does the same. */
export function moved(board: Card[], id: string, status: Status, before: string | null): Card[] {
  const card = board.find((c) => c.id === id);
  if (!card) return board;
  const rest = board.filter((c) => c.id !== id);
  const at = before ? rest.findIndex((c) => c.id === before) : -1;
  return at < 0 ? [...rest, { ...card, status }] : [...rest.slice(0, at), { ...card, status }, ...rest.slice(at)];
}

/** "PR 102" or "Issue 26" for this repository's links, and the site's name for the rest. */
export function linkLabel(link: string) {
  const [, kind, n] = /github\.com\/[^/]+\/[^/]+\/(pull|issues)\/(\d+)/.exec(link) ?? [];
  return kind ? `${kind === "pull" ? "PR" : "Issue"} ${n}` : new URL(link).hostname.replace(/^www\./, "");
}
