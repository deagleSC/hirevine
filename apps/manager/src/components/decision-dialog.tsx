import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, ChevronsRight } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { Note } from "@hirevine/ui/blocks/note";
import { PeopleList } from "@hirevine/ui/blocks/people-list";
import { ReasonPicker } from "@hirevine/ui/blocks/reason-picker";
import { STAGES, type StageType } from "@hirevine/ui/blocks/stage-badge";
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
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { toast } from "@hirevine/ui/components/sonner";
import { errorMessage } from "@hirevine/web-core";

import { decide as send } from "../lib/decide";
import { MIN_NOTE } from "../lib/decisions";
import { useListing } from "../lib/listing";
import type { Person } from "../lib/queue";
import { scoredStep, suggestReasons, useReasons } from "../lib/reasons";

export type Action = "advance" | "stop";
export type Decision = { action: Action; people: Person[] };
export type DecisionResult = Schemas["StageDecisionResult"];

/** Says what happened and who was told, wherever the manager goes next. */
function announce({ action, people }: Decision, result: DecisionResult, next: StageType | undefined) {
  const only = people.length === 1 ? people[0]! : null;
  if (only && result.skipped.length) {
    toast.warning(`${only.candidate_name} was not updated`, { description: result.skipped[0]!.reason });
    return;
  }
  const n = result.changed.length;
  if (!n) return;
  const who = only ? only.candidate_name : n === 1 ? people.find((p) => p.application_id === result.changed[0])!.candidate_name : `${n} candidates`;
  if (action === "stop") {
    toast.success(`${who} stopped`, { description: `${n === 1 ? "The candidate sees" : "Each candidate sees"} "Under review" until you release the outcomes.` });
  } else if (only && next === "outcome") {
    toast.success(`${who} completed all stages`, { description: "Candidates are notified when you release the outcomes." });
  } else {
    toast.success(only && next ? `${who} moved to ${STAGES[next].short}` : `${who} moved to the next stage`, {
      description: n === 1 ? "The candidate has been notified of the next step and its deadline." : "Each candidate has been notified of the next step.",
    });
  }
}

function DecisionForm({ listingId, decision, onDone }: {
  listingId: string; decision: Decision; onDone: (result: DecisionResult) => void;
}) {
  const queryClient = useQueryClient();
  const { action, people } = decision;
  const stop = action === "stop";
  const [included, setIncluded] = useState(() => new Set(people.map((p) => p.application_id)));
  const [note, setNote] = useState("");
  const chosen = people.filter((p) => included.has(p.application_id));
  const only = people.length === 1 ? people[0]! : null;

  // The evidence behind the step being decided, for reasons to tap.
  const step = only && scoredStep(only) === only.current?.node_type ? scoredStep(only) : null;
  const { reasons } = useReasons(only?.application_id ?? "", step);
  const nodes = useListing(listingId).data?.pipeline.definition.nodes;
  const at = nodes?.findIndex((n) => n.type === only?.current?.node_type) ?? -1;
  const next = at >= 0 ? (nodes?.[at + 1]?.type as StageType | undefined) : undefined;

  const decide = useMutation({
    mutationFn: () => send(listingId, action, chosen.map((p) => p.application_id), note),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      void queryClient.invalidateQueries({ queryKey: ["application"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      announce(decision, result, next);
      onDone(result);
    },
  });

  const verb = stop ? "Stop" : "Advance";
  const label = only ? verb : `${verb} ${chosen.length}`;
  const ready = chosen.length > 0 && note.trim().length >= MIN_NOTE;
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>
          {verb} {only ? only.candidate_name : `${chosen.length} candidate${chosen.length === 1 ? "" : "s"}`}?
        </DialogTitle>
        <DialogDescription>
          {stop
            ? `${only ? "The candidate remains" : "Each candidate remains"} at this stage and sees "Under review" until you release feedback. This cannot be undone.`
            : only && next === "outcome"
              ? "This was the final stage. The final decision is released together with all other outcomes. This cannot be undone."
              : only && next
                ? `The candidate moves to ${STAGES[next].label} and is notified immediately, including the deadline. This cannot be undone.`
                : "Each candidate moves to the next stage and is notified immediately. This cannot be undone."}
        </DialogDescription>
      </DialogHeader>
      {only ? null : (
        <PeopleList
          label={`Candidates to ${verb.toLowerCase()}`}
          people={people.map((p) => ({
            id: p.application_id,
            name: p.candidate_name,
            detail: p.current ? (
              <>
                <span>{STAGES[p.current.node_type].short}</span>
                <span className="w-8 text-right">{p.current.score == null ? "–" : Math.round(p.current.score)}</span>
              </>
            ) : null,
          }))}
          included={included}
          onToggle={(id, on) =>
            setIncluded((s) => {
              const n = new Set(s);
              if (on) n.add(id);
              else n.delete(id);
              return n;
            })
          }
        />
      )}
      <ReasonPicker
        label="Reason (recorded in the audit trail)"
        description={`Required. Visible to your team in ${only ? "the candidate's" : "each candidate's"} history. ${only ? "The candidate does" : "Candidates do"} not see it.`}
        suggestions={suggestReasons(chosen, action, reasons)}
        value={note}
        onChange={setNote}
      />
      {decide.error ? <Note tone="destructive" title={errorMessage(decide.error)} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        {stop ? (
          <HoldButton icon={<Ban aria-hidden />} action={label} busy={decide.isPending} disabled={!ready} onConfirm={() => decide.mutate()} />
        ) : (
          <Button disabled={decide.isPending || !ready} onClick={() => decide.mutate()}>
            <ChevronsRight aria-hidden />
            {label}
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}

/** Confirm advancing or stopping people, each of them named, with a reason for the audit trail. Neither can be
 *  undone, so anyone can be left out here before it happens. */
export function DecisionDialog({ listingId, decision, onClose, onDone }: {
  listingId: string;
  decision: Decision | null;
  onClose: () => void;
  onDone: (result: DecisionResult) => void;
}) {
  // Kept while the dialog closes, so the names don't vanish mid-animation. A new decision starts a new form.
  const [shown, setShown] = useState<{ decision: Decision; key: number } | null>(null);
  if (decision && decision !== shown?.decision) setShown({ decision, key: (shown?.key ?? 0) + 1 });
  return (
    <Dialog open={decision !== null} onOpenChange={(o) => (o ? undefined : onClose())}>
      {shown ? <DecisionForm key={shown.key} listingId={listingId} decision={shown.decision} onDone={onDone} /> : null}
    </Dialog>
  );
}
