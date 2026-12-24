import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, OctagonX } from "lucide-react";
import { useId, useState } from "react";

import { Note } from "@hirevine/ui/blocks/note";
import { PeopleList } from "@hirevine/ui/blocks/people-list";
import { STAGES, StageStatusBadge } from "@hirevine/ui/blocks/stage-badge";
import { Button } from "@hirevine/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@hirevine/ui/components/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldSet, FieldLegend } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@hirevine/ui/components/radio-group";
import { toast } from "@hirevine/ui/components/sonner";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { useBoard } from "../lib/board";
import { unwrap } from "../lib/http";
import { reviewQueue } from "../lib/queue";

type Mode = "wait" | "stop";

/** A datetime-local value (local wall time, no zone) a few days from now. */
function inDays(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
}

function useClose(listingId: string, onDone: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { mode: Mode; cutoff_at?: string | null }) =>
      unwrap(api.POST("/v1/listing/listings/{listing_id}/close", { params: { path: { listing_id: listingId } }, body })),
    onSuccess: (data, body) => {
      toast.success(`${data.title} ${body.mode === "stop" ? "is closed" : "is closed to new applications"}`, {
        description:
          body.mode === "stop"
            ? "Scores freeze once work already under way is scored, and then the messages are drafted."
            : "Candidates in a stage can finish it before the cut-off.",
      });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      queryClient.setQueryData(["listing", listingId], data);
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      void queryClient.invalidateQueries({ queryKey: ["outcome", listingId] });
      onDone();
    },
  });
}

const IN_STAGE = ["invited", "in_progress", "submitted"];

/** Who closing touches, by name: those still in a stage, and those the manager hasn't decided on. */
function Affected({ listingId, undecided }: { listingId: string; undecided?: boolean }) {
  const board = useBoard(listingId).data;
  const inStage = (board?.rows ?? []).filter((r) => r.status === "active" && r.current && r.current.node_type !== "outcome" && IN_STAGE.includes(r.current.status));
  const waiting = undecided ? reviewQueue(board) : [];
  if (!inStage.length && !waiting.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {inStage.length ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">{inStage.length} still in a stage</p>
          <PeopleList
            label="Candidates still in a stage"
            people={inStage.map((r) => ({
              id: r.application_id,
              name: r.candidate_name,
              detail: <><span>{STAGES[r.current!.node_type].short}</span><StageStatusBadge status={r.current!.status} /></>,
            }))}
          />
        </div>
      ) : null}
      {waiting.length ? (
        <Note tone="warning" title={`${waiting.length} waiting on your decision`}>
          {waiting.slice(0, 5).map((r) => r.candidate_name).join(", ")}
          {waiting.length > 5 ? ` and ${waiting.length - 5} more` : ""}. Once the listing closes nobody moves to a new
          stage, so decide on them first if you want them to continue.
        </Note>
      ) : null}
    </div>
  );
}

/** Closes a published listing. It leaves the job board at once; candidates already in a stage either get until a
 *  cut-off to finish it, or are stopped now. Outcomes freeze when every stage has ended. */
export function CloseListingButton({ listingId, title }: { listingId: string; title: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("wait");
  const [cutoff, setCutoff] = useState(() => inDays(3));
  const close = useClose(listingId, () => setOpen(false));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) close.reset();
      }}
    >
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Lock aria-hidden /> Close listing
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close {title}?</DialogTitle>
          <DialogDescription>
            It leaves the job board now and takes no more applications. Scores freeze once every candidate's stage has
            ended, and then the outcome messages are drafted for you to review.
          </DialogDescription>
        </DialogHeader>
        <Affected listingId={listingId} undecided />
        <FieldSet>
          <FieldLegend variant="label">Candidates still in a stage</FieldLegend>
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)}>
            <Field orientation="horizontal">
              <RadioGroupItem value="wait" id={`${id}-wait`} />
              <FieldContent>
                <FieldLabel htmlFor={`${id}-wait`}>Let them finish</FieldLabel>
                <FieldDescription>Anyone with an open stage can finish it before the cut-off. Nobody moves to a new stage.</FieldDescription>
              </FieldContent>
            </Field>
            <Field orientation="horizontal">
              <RadioGroupItem value="stop" id={`${id}-stop`} />
              <FieldContent>
                <FieldLabel htmlFor={`${id}-stop`}>Stop now</FieldLabel>
                <FieldDescription>
                  Stages nobody has started end now. A timed stage already under way and work being scored still finish.
                </FieldDescription>
              </FieldContent>
            </Field>
          </RadioGroup>
        </FieldSet>
        {mode === "wait" ? (
          <Field>
            <FieldLabel htmlFor={`${id}-cutoff`}>Cut-off</FieldLabel>
            <Input id={`${id}-cutoff`} type="datetime-local" value={cutoff} min={inDays(0)} max={inDays(30)} onChange={(e) => setCutoff(e.target.value)} />
            <FieldDescription>Your local time. Up to 30 days away.</FieldDescription>
          </Field>
        ) : null}
        {close.error ? <Note tone="danger" title={errorMessage(close.error)} /> : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Cancel</Button>
          </DialogClose>
          <Button
            disabled={close.isPending || (mode === "wait" && !cutoff)}
            onClick={() => close.mutate(mode === "wait" ? { mode, cutoff_at: new Date(cutoff).toISOString() } : { mode })}
          >
            <Lock aria-hidden /> Close listing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** For a listing closed with a cut-off: stop waiting and end the stages nobody has started. */
export function StopWaitingButton({ listingId }: { listingId: string }) {
  const [open, setOpen] = useState(false);
  const close = useClose(listingId, () => setOpen(false));
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) close.reset();
      }}
    >
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <OctagonX aria-hidden /> Stop waiting
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop waiting for candidates?</DialogTitle>
          <DialogDescription>
            Stages nobody has started end now, and those candidates see that the listing closed. A timed stage already
            under way and work being scored still finish.
          </DialogDescription>
        </DialogHeader>
        <Affected listingId={listingId} />
        {close.error ? <Note tone="danger" title={errorMessage(close.error)} /> : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Keep waiting</Button>
          </DialogClose>
          <Button disabled={close.isPending} onClick={() => close.mutate({ mode: "stop" })}>
            Stop waiting
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
