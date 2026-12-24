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
import { toast } from "@hirevine/ui/components/sonner";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { MIN_NOTE } from "../lib/decisions";
import { unwrap } from "../lib/http";
import { useListing } from "../lib/listing";
import type { Row } from "../lib/queue";
import { scoredStep, suggestReasons, useReasons } from "../lib/reasons";

export type Action = "advance" | "stop";
export type Decision = { action: Action; people: Row[] };
export type DecisionResult = Schemas["StageDecisionResult"];

/** Says what happened and who was told, wherever the manager goes next. */
function announce({ action, people }: Decision, result: DecisionResult, next: StageType | undefined) {
  const only = people.length === 1 ? people[0]! : null;
  if (only && result.skipped.length) {
    toast.warning(`${only.candidate_name} wasn't moved`, { description: result.skipped[0]!.reason });
    return;
  }
  const n = result.changed.length;
  if (!n) return;
  const who = only ? only.candidate_name : n === 1 ? people.find((p) => p.application_id === result.changed[0])!.candidate_name : `${n} candidates`;
  if (action === "stop") {
    toast.success(`${who} stopped`, { description: `${n === 1 ? "They see" : "Each sees"} "Under review" until you release the outcomes.` });
  } else if (only && next === "outcome") {
    toast.success(`${who} finished every stage`, { description: "They hear from you when you release the outcomes." });
  } else {
    toast.success(only && next ? `${who} moved to ${STAGES[next].short}` : `${who} moved to the next stage`, {
      description: n === 1 ? "They've been told what to do and by when." : "Each has been told what comes next.",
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
    mutationFn: () =>
      unwrap(
        api.POST("/v1/application/listings/{listing_id}/decisions", {
          params: { path: { listing_id: listingId } },
          body: { action, all_recommended: false, application_ids: chosen.map((p) => p.application_id), note },
        }),
      ),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      void queryClient.invalidateQueries({ queryKey: ["application"] });
      void queryClient.invalidateQueries({ queryKey: ["overview"] });
      announce(decision, result, next);
      onDone(result);
    },
  });

  const verb = stop ? "Stop" : "Advance";
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>
          {verb} {only ? only.candidate_name : `${chosen.length} candidate${chosen.length === 1 ? "" : "s"}`}?
        </DialogTitle>
        <DialogDescription>
          {stop
            ? `${only ? "They stay" : "Each stays"} on this stage and ${only ? "see" : "sees"} "Under review" until you release feedback. You can't undo a stop.`
            : only && next === "outcome"
              ? "This was their last stage. They wait for the final decision with everyone else. You can't undo an advance."
              : only && next
                ? `They move to ${STAGES[next].label} and are told now, with the deadline. You can't undo an advance.`
                : "Each moves to their next step and is told now what it is. You can't undo an advance."}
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
        label="Why? (note for the audit trail)"
        description={`Required. Your team sees it in ${only ? "the candidate's" : "each candidate's"} history; ${only ? "the candidate doesn't" : "candidates don't"}.`}
        suggestions={suggestReasons(chosen, action, reasons)}
        value={note}
        onChange={setNote}
      />
      {decide.error ? <Note tone="danger" title={errorMessage(decide.error)} /> : null}
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="ghost">Cancel</Button>
        </DialogClose>
        <Button
          variant={stop ? "destructive" : "default"}
          disabled={decide.isPending || !chosen.length || note.trim().length < MIN_NOTE}
          onClick={() => decide.mutate()}
        >
          {stop ? <Ban aria-hidden /> : <ChevronsRight aria-hidden />}
          {verb}{only ? "" : ` ${chosen.length}`}
        </Button>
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
