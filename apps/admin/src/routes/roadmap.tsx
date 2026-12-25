import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ExternalLink, MoreVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { Badge } from "@hirevine/ui/components/badge";
import { Button } from "@hirevine/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@hirevine/ui/components/dropdown-menu";
import { cn } from "@hirevine/ui/lib/utils";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { CardDialog, RemoveCardDialog } from "../components/roadmap-dialogs";
import { AdminShell, PageIntro } from "../components/shell";
import { QueryState } from "../components/states";
import { unwrap } from "../lib/http";
import { COLUMNS, columnTitle, inColumn, linkLabel, moved, TRACKS, type Card, type Status } from "../lib/roadmap";

const KEY = ["roadmap"];
type Move = { id: string; status: Status; before: string | null };
type Place = { status: Status; before: string | null };

function useBoard() {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET("/v1/admin/roadmap")) });
  const onSuccess = (cards: Card[]) => queryClient.setQueryData(KEY, cards);
  const move = useMutation({
    mutationKey: KEY,
    mutationFn: ({ id, status, before }: Move) => unwrap(api.POST("/v1/admin/roadmap/{card_id}/move", { params: { path: { card_id: id } }, body: { status, before } })),
    // The card lands at once. If the server says no, the board goes back to what the server has.
    onMutate: async ({ id, status, before }: Move) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData<Card[]>(KEY, (cards) => (cards ? moved(cards, id, status, before) : cards));
    },
    onSuccess: (cards) => {
      // With another move on its way, this answer is already out of date.
      if (queryClient.isMutating({ mutationKey: KEY }) === 1) onSuccess(cards);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const add = useMutation({ mutationFn: (body: Omit<Card, "id" | "updated_at">) => unwrap(api.POST("/v1/admin/roadmap", { body })), onSuccess });
  const edit = useMutation({
    mutationFn: ({ id, ...body }: Pick<Card, "id" | "title" | "track" | "notes" | "link">) => unwrap(api.PUT("/v1/admin/roadmap/{card_id}", { params: { path: { card_id: id } }, body })),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/v1/admin/roadmap/{card_id}", { params: { path: { card_id: id } } })),
    onSuccess,
  });
  return { board, move, add, edit, remove };
}

function CardMenu({ card, column, onMove, onEdit, onRemove }: { card: Card; column: Card[]; onMove: (to: Place) => void; onEdit: () => void; onRemove: () => void }) {
  const at = column.findIndex((c) => c.id === card.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="-mt-1.5 -mr-2 shrink-0" data-card-menu={card.id}>
          <MoreVertical aria-hidden />
          <span className="sr-only">Move or edit {card.title}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Move to</DropdownMenuLabel>
        {COLUMNS.filter((c) => c.status !== card.status).map((c) => (
          <DropdownMenuItem key={c.status} onSelect={() => onMove({ status: c.status, before: null })}>{c.title}</DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={at === 0} onSelect={() => onMove({ status: card.status, before: column[at - 1]?.id ?? null })}>
          <ArrowUp aria-hidden /> Up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={at === column.length - 1} onSelect={() => onMove({ status: card.status, before: column[at + 2]?.id ?? null })}>
          <ArrowDown aria-hidden /> Down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil aria-hidden /> Edit
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={onRemove}>
          <Trash2 aria-hidden /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Where a card held over a column would land: above the first card whose middle is below the pointer. */
function landing(e: DragEvent<HTMLElement>, held: string): string | null {
  for (const el of e.currentTarget.querySelectorAll<HTMLElement>("[data-card]")) {
    const { top, height } = el.getBoundingClientRect();
    if (el.dataset.card !== held && e.clientY < top + height / 2) return el.dataset.card ?? null;
  }
  return null;
}

const Line = () => <li aria-hidden className="-my-1 h-0.5 rounded-full bg-primary" />;

export function RoadmapPage() {
  const { board, move, add, edit, remove } = useBoard();
  const [held, setHeld] = useState<string | null>(null);
  const [over, setOver] = useState<Place | null>(null);
  const [writing, setWriting] = useState<{ card?: Card; status: Status } | null>(null);
  const [removing, setRemoving] = useState<Card | null>(null);
  const [said, setSaid] = useState("");
  const refocus = useRef<string | null>(null);
  const cards = board.data ?? [];

  const place = (card: Card, to: Place) => {
    move.mutate({ id: card.id, ...to });
    const now = inColumn(moved(cards, card.id, to.status, to.before), to.status);
    setSaid(`${card.title} is now ${now.findIndex((c) => c.id === card.id) + 1} of ${now.length} in ${columnTitle(to.status)}`);
  };
  const letGo = () => {
    setHeld(null);
    setOver(null);
  };

  // A card moved from its menu is drawn again in its new column; the keyboard stays with it.
  useEffect(() => {
    if (!refocus.current) return;
    const button = document.querySelector<HTMLElement>(`[data-card-menu="${refocus.current}"]`);
    refocus.current = null;
    button?.focus();
    button?.scrollIntoView({ block: "nearest" });
  }, [board.data]);

  return (
    <AdminShell
      title="Roadmap"
      actions={
        <Button size="sm" onClick={() => setWriting({ status: "later" })}>
          <Plus aria-hidden /> Add card
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <PageIntro
          aside={<Link to="/engineering/docs/read/$" params={{ _splat: "product/hirevine-roadmap.md" }} className="text-sm text-link hover:opacity-80">Read the roadmap document</Link>}
        >
          Drag a card, or use its menu, to say where it stands. The document says why, and in what order.
        </PageIntro>
        {move.error ? <Note tone="danger" title={errorMessage(move.error)}>The card is back where it was.</Note> : null}
        <p role="status" className="sr-only">{said}</p>
        <QueryState isPending={board.isPending} error={board.data ? null : board.error} label="the board" />
        {board.data ? (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLUMNS.map(({ status, title }) => {
              const column = inColumn(cards, status);
              const target = held && over?.status === status ? over : null;
              return (
                <section
                  key={status}
                  aria-label={title}
                  className={cn("flex flex-col gap-3 rounded-xl border bg-muted/40 p-3 transition-colors", target && "border-primary/50 bg-muted")}
                  onDragOver={(e) => {
                    if (!held) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    const before = landing(e, held);
                    if (over?.status !== status || over.before !== before) setOver({ status, before });
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const card = cards.find((c) => c.id === held);
                    if (card) place(card, { status, before: landing(e, card.id) });
                    letGo();
                  }}
                >
                  <h2 className="flex items-center justify-between px-1 text-sm font-semibold">
                    {title}
                    <span className="font-normal text-muted-foreground">
                      {column.length}
                      <span className="sr-only"> {column.length === 1 ? "card" : "cards"}</span>
                    </span>
                  </h2>
                  <ul className="flex min-h-16 flex-col gap-2">
                    {column.map((card) => (
                      <CardItem
                        key={card.id}
                        card={card}
                        line={target?.before === card.id}
                        held={held === card.id}
                        onHold={() => setHeld(card.id)}
                        onLetGo={letGo}
                        onEdit={() => setWriting({ card, status })}
                        menu={
                          <CardMenu
                            card={card}
                            column={column}
                            onMove={(to) => {
                              refocus.current = card.id;
                              place(card, to);
                            }}
                            onEdit={() => setWriting({ card, status })}
                            onRemove={() => setRemoving(card)}
                          />
                        }
                      />
                    ))}
                    {target && target.before === null ? <Line /> : null}
                    {column.length || target ? null : <li className="px-1 py-4 text-sm text-muted-foreground">Nothing here.</li>}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : null}
      </div>
      {writing ? (
        <CardDialog
          card={writing.card}
          status={writing.status}
          onClose={() => setWriting(null)}
          onSave={(fields, status) => (writing.card ? edit.mutateAsync({ id: writing.card.id, ...fields }) : add.mutateAsync({ ...fields, status }))}
        />
      ) : null}
      {removing ? <RemoveCardDialog card={removing} onClose={() => setRemoving(null)} onRemove={() => remove.mutateAsync(removing.id)} /> : null}
    </AdminShell>
  );
}

function CardItem({ card, line, held, onHold, onLetGo, onEdit, menu }: {
  card: Card;
  /** The held card would land above this one. */
  line: boolean;
  held: boolean;
  onHold: () => void;
  onLetGo: () => void;
  onEdit: () => void;
  menu: React.ReactNode;
}) {
  return (
    <>
      {line ? <Line /> : null}
      <li
        data-card={card.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", card.title);
          // After the browser has drawn the card it drags around, so that one isn't faded too.
          setTimeout(onHold);
        }}
        onDragEnd={onLetGo}
        className={cn("flex cursor-grab flex-col gap-2 rounded-lg border bg-card p-3 text-card-foreground shadow-xs active:cursor-grabbing", held && "opacity-40")}
      >
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={onEdit} className="min-w-0 rounded-sm text-left text-sm font-medium break-words outline-none hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {card.title}
          </button>
          {menu}
        </div>
        {card.notes ? <p className="line-clamp-3 text-sm break-words text-muted-foreground">{card.notes}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{TRACKS[card.track]}</Badge>
          {card.link ? (
            <a href={card.link} target="_blank" rel="noreferrer" draggable={false} className="inline-flex items-center gap-1 text-xs text-link hover:opacity-80">
              {linkLabel(card.link)} <ExternalLink aria-hidden className="size-3" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </div>
      </li>
    </>
  );
}
