import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, ChevronsRight } from "lucide-react";
import { useState } from "react";

import type { Schemas } from "@hirevine/api-client";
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
} from "@hirevine/ui/components/dialog";
import { Field, FieldLabel } from "@hirevine/ui/components/field";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage } from "@hirevine/web-core";

import { api } from "../api";
import { unwrap } from "../lib/http";

export type Action = "advance" | "stop";
export type Decision = { action: Action; all: boolean; ids: string[] };

/** Confirm advancing or stopping candidates, with an optional note for the audit trail. Neither can be
 *  undone. `all` advances everyone the AI recommends. */
export function DecisionDialog({ listingId, decision, count, onClose, onDone }: {
  listingId: string;
  decision: Decision | null;
  /** How many candidates the decision covers, for the wording. */
  count: number;
  onClose: () => void;
  onDone: (result: Schemas["StageDecisionResult"]) => void;
}) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (v: Decision) =>
      unwrap(
        api.POST("/v1/application/listings/{listing_id}/decisions", {
          params: { path: { listing_id: listingId } },
          body: { action: v.action, all_recommended: v.all, application_ids: v.all ? [] : v.ids, note },
        }),
      ),
    onSuccess: (result) => {
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["board", listingId] });
      void queryClient.invalidateQueries({ queryKey: ["application"] });
      onDone(result);
    },
  });
  const stop = decision?.action === "stop";
  const people = `${count} candidate${count === 1 ? "" : "s"}`;
  return (
    <Dialog
      open={decision !== null}
      onOpenChange={(o) => {
        if (!o) {
          decide.reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{stop ? `Stop ${people}?` : `Advance ${people}?`}</DialogTitle>
          <DialogDescription>
            {stop
              ? "They stay on this stage and the candidate sees \"Under review\" until you release feedback. You can't undo a stop."
              : "Each one moves to their next step and is notified with its deadline. You can't undo an advance."}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="decision-note">Note for the audit trail (optional)</FieldLabel>
          <Textarea id="decision-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} />
        </Field>
        {decide.error ? <Note tone="danger" title={errorMessage(decide.error)} /> : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant={stop ? "destructive" : "default"} disabled={decide.isPending || count === 0} onClick={() => decision && decide.mutate(decision)}>
            {stop ? <Ban aria-hidden /> : <ChevronsRight aria-hidden />}
            {stop ? "Stop" : "Advance"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
