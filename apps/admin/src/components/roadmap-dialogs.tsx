import { useId, useState, type FormEvent } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage } from "@hirevine/web-core";

import { COLUMNS, TRACKS, type Card, type Status, type Track } from "../lib/roadmap";

export interface CardFields {
  title: string;
  track: Track;
  notes: string;
  link: string | null;
}

/** Writes a new card, or changes what one says. Where a card stands changes on the board, not here. */
export function CardDialog({ card, status, onSave, onClose }: {
  card?: Card;
  /** The column a new card starts in. */
  status: Status;
  onSave: (fields: CardFields, status: Status) => Promise<unknown>;
  onClose: () => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(card?.title ?? "");
  const [track, setTrack] = useState<Track>(card?.track ?? "run");
  const [column, setColumn] = useState(status);
  const [notes, setNotes] = useState(card?.notes ?? "");
  const [link, setLink] = useState(card?.link ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const linkOk = !link.trim() || /^https:\/\/[^\s/]+\S*$/.test(link.trim());

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({ title: title.trim(), track, notes: notes.trim(), link: link.trim() || null }, column);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form onSubmit={(e) => void save(e)} className="flex flex-col gap-6">
          <DialogHeader>
            <DialogTitle>{card ? "Edit card" : "Add a card"}</DialogTitle>
            <DialogDescription>The roadmap document says why and in what order. A card says where the work stands.</DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-title`}>Title</FieldLabel>
              <Input id={`${id}-title`} autoComplete="off" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor={`${id}-track`}>Track</FieldLabel>
                <Select value={track} onValueChange={(v) => setTrack(v as Track)}>
                  <SelectTrigger id={`${id}-track`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TRACKS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              {card ? null : (
                <Field>
                  <FieldLabel htmlFor={`${id}-column`}>Column</FieldLabel>
                  <Select value={column} onValueChange={(v) => setColumn(v as Status)}>
                    <SelectTrigger id={`${id}-column`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLUMNS.map((c) => <SelectItem key={c.status} value={c.status}>{c.title}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
              <Textarea id={`${id}-notes`} rows={4} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-link`}>Issue or pull request</FieldLabel>
              <Input id={`${id}-link`} type="url" autoComplete="off" maxLength={500} placeholder="https://github.com/…" value={link} aria-invalid={!linkOk} onChange={(e) => setLink(e.target.value)} />
              <FieldDescription>{linkOk ? "Optional." : "Start it with https://"}</FieldDescription>
            </Field>
          </FieldGroup>
          {error ? <Note tone="danger" title={error} /> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim() || !linkOk}>{card ? "Save" : "Add card"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RemoveCardDialog({ card, onRemove, onClose }: { card: Card; onRemove: () => Promise<unknown>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    try {
      await onRemove();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove this card?</DialogTitle>
          <DialogDescription>“{card.title}” leaves the board with its notes. The audit log keeps its title.</DialogDescription>
        </DialogHeader>
        {error ? <Note tone="danger" title={error} /> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Keep it</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>Remove card</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
