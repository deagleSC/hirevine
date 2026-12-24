import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { useId, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { Button } from "@hirevine/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { toast } from "@hirevine/ui/components/sonner";
import { shortDate } from "@hirevine/ui/lib/format";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { unwrap } from "../lib/http";

const DAY = 86_400_000;
/** A day in India as YYYY-MM-DD, the way the service and the date field write it. */
const day = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(at);
const named = (d: string) => shortDate(`${d}T12:00:00+05:30`);

/** The day candidates are told to expect a decision by. Without one, their page says the team hasn't given a date. */
export function ReplyDate({ listingId, replyBy }: { listingId: string; replyBy: string | null }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const save = useMutation({
    mutationFn: (reply_by: string | null) =>
      unwrap(api.PUT("/v1/application/listings/{listing_id}/reply-date", { params: { path: { listing_id: listingId } }, body: { reply_by } })),
    onSuccess: ({ reply_by }) => {
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      toast.success(reply_by ? `Candidates now see "Decision expected by ${named(reply_by)}"` : "Candidates no longer see a date");
      setOpen(false);
    },
  });
  const late = !!replyBy && replyBy < day(Date.now());
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        save.reset();
        if (o) setValue(replyBy && !late ? replyBy : day(Date.now() + 14 * DAY));
      }}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="flex items-start gap-2">
          <CalendarClock className={late ? "mt-0.5 size-4 shrink-0 text-warning-foreground" : "mt-0.5 size-4 shrink-0 text-muted-foreground"} aria-hidden />
          {late
            ? `Candidates were told to expect a decision by ${named(replyBy)}, and now see that it's late.`
            : replyBy
              ? `Candidates see "Decision expected by ${named(replyBy)}".`
              : "Candidates don't know when to expect a decision."}
        </span>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm">{replyBy ? "Change the date" : "Set a date"}</Button>
        </DialogTrigger>
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>When will candidates hear back?</DialogTitle>
          <DialogDescription>
            Everyone who applied sees this date on their application until you release the outcomes. Nothing happens by itself when it passes.
          </DialogDescription>
        </DialogHeader>
        <form
          id={`${id}-form`}
          onSubmit={(e) => {
            e.preventDefault();
            if (value) save.mutate(value);
          }}
        >
          <Field>
            <FieldLabel htmlFor={`${id}-date`}>Decision expected by</FieldLabel>
            <Input id={`${id}-date`} type="date" required min={day(Date.now())} value={value} onChange={(e) => setValue(e.target.value)} />
            <FieldDescription>Give yourself room: you can move it, and candidates see if it slips.</FieldDescription>
          </Field>
        </form>
        {save.error ? <Note tone="danger" title={errorMessage(save.error)} /> : null}
        <DialogFooter>
          {replyBy ? (
            <Button variant="ghost" className="sm:mr-auto" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove the date</Button>
          ) : null}
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button type="submit" form={`${id}-form`} disabled={!value || save.isPending}>Tell candidates</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
