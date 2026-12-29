import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Send, ShieldAlert } from "lucide-react";
import { useId, useState } from "react";

import type { Schemas } from "@hirevine/api-client";
import { ChatCard, Checklist, FlaggedLine, type ChecklistItem } from "@hirevine/ui/blocks/chat";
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
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { toast } from "@hirevine/ui/components/sonner";
import { Spinner } from "@hirevine/ui/components/spinner";
import { Textarea } from "@hirevine/ui/components/textarea";
import { errorMessage, isProblem, unwrap } from "@hirevine/web-core";

import { api } from "../api";
import type { Listing } from "../lib/pipeline";

type Flag = Schemas["FlagOut"];

/** Somewhere in the listing to take the manager to: a field of the details, or the flagged lines. */
export type FixTarget = "title" | "description" | "flags";

const FIELD_LABEL: Record<string, string> = { title: "Title", description: "Description", summary: "Summary", location: "Location" };

function ConfirmFlag({ listing, flag, onClose }: { listing: Listing; flag: Flag | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const id = useId();
  const [reason, setReason] = useState("");
  const confirm = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/listing/listings/{listing_id}/policy/confirm", {
        params: { path: { listing_id: listing.id } },
        body: { key: flag!.key, reason },
      })),
    onSuccess: (data) => {
      queryClient.setQueryData(["listing", listing.id], data);
      setReason("");
      onClose();
    },
  });
  return (
    <Dialog open={!!flag} onOpenChange={(o) => { if (!o) { confirm.reset(); onClose(); } }}>
      <DialogContent>
        <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); confirm.mutate(); }} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Keep this requirement?</DialogTitle>
            <DialogDescription>
              “{flag?.quote}” may exclude candidates on the basis of {flag?.category_label.toLowerCase()}. Explain why the role requires it. Your justification is recorded with the listing.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={id}>Business justification</FieldLabel>
            <Textarea id={id} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} minLength={10} maxLength={500} required />
            <FieldDescription>At least 10 characters.</FieldDescription>
          </Field>
          {confirm.error ? <Note tone="destructive" title={errorMessage(confirm.error)} /> : null}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={reason.trim().length < 10 || confirm.isPending}>Keep requirement</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The lines that can screen people out, each with its fix: take the suggested wording, or keep it with a reason. */
export function FlaggedLines({ listing, onEdit, testId, disabled }: {
  listing: Listing; onEdit?: (flag: Flag) => void; testId: string;
  /** Unsaved edits would be lost if the text changed under them. */
  disabled?: string;
}) {
  const queryClient = useQueryClient();
  const [keeping, setKeeping] = useState<Flag | null>(null);
  const put = (data: Listing) => queryClient.setQueryData(["listing", listing.id], data);
  const params = { path: { listing_id: listing.id } };
  const fix = useMutation({
    mutationFn: async (flag: Flag) => {
      const field = flag.field as "title" | "description";
      const before = listing[field];
      return { field, before, data: await unwrap(api.POST("/v1/listing/listings/{listing_id}/policy/fix", { params, body: { key: flag.key } })) };
    },
    onSuccess: ({ field, before, data }) => {
      put(data);
      toast.success(`${FIELD_LABEL[field]} updated`, {
        action: {
          label: "Undo",
          onClick: () => {
            // Only while the text is still what the suggestion made of it.
            const now = queryClient.getQueryData<Listing>(["listing", listing.id]);
            if (now && now[field] !== data[field]) {
              toast.error("The text has since changed, so this cannot be undone");
              return;
            }
            void unwrap(api.PATCH("/v1/listing/listings/{listing_id}", { params, body: { [field]: before } })).then(put, (err: unknown) => toast.error(errorMessage(err)));
          },
        },
      });
    },
  });
  return (
    <>
      <ul className="flex flex-col gap-2">
        {listing.policy.open.map((f) => (
          <li key={f.key}>
            <FlaggedLine
              data-testid={testId}
              category={f.category_label}
              where={`In the ${FIELD_LABEL[f.field]?.toLowerCase() ?? "pipeline"}`}
              line={f.quote}
              fix={f.fix}
              reason={`${f.reason}${f.suggestion ? ` ${f.suggestion}` : ""}`}
              busy={fix.isPending}
              onUse={disabled ? undefined : () => fix.mutate(f)}
              onKeep={() => setKeeping(f)}
              onEdit={onEdit ? () => onEdit(f) : undefined}
            />
          </li>
        ))}
      </ul>
      {disabled ? <p className="text-sm text-muted-foreground">{disabled}</p> : null}
      {fix.error ? <Note tone="destructive" title={errorMessage(fix.error)} /> : null}
      <ConfirmFlag listing={listing} flag={keeping} onClose={() => setKeeping(null)} />
    </>
  );
}

export function usePublish(listing: Listing, onPublished: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST("/v1/listing/listings/{listing_id}/publish", { params: { path: { listing_id: listing.id } } })),
    onSuccess: (data) => {
      // The page turns into the listing's details as soon as it's live.
      queryClient.setQueryData(["listing", listing.id], data);
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
      onPublished();
    },
  });
}

export function PublishError({ error }: { error: unknown }) {
  if (!error) return null;
  if (isProblem(error, "plan_limit")) {
    return (
      <Note tone="destructive" title={error.message}>
        <p>{error.detail}</p>
        <p>
          <Link to="/plan" className="font-medium text-link hover:opacity-80">
            View your plan
          </Link>{" "}
          or{" "}
          <Link to="/support" search={{ topic: "listings" }} className="font-medium text-link hover:opacity-80">
            contact us
          </Link>
        </p>
      </Note>
    );
  }
  return <Note tone="destructive" title={errorMessage(error)}>{isProblem(error, "publish_blocked") ? "Your draft has been saved." : null}</Note>;
}

/** What has to be true before a listing can go live, with a way to fix each thing that isn't. */
export function publishChecks(listing: Listing, onFix: (target: FixTarget) => void): ChecklistItem[] {
  const blocked = (code: Schemas["Blocker"]["code"]) => listing.blockers.some((b) => b.code === code);
  const flags = listing.policy.open.length;
  return [
    { id: "title", label: "Job title", done: !blocked("title_missing"), action: { label: "Add a title", onClick: () => onFix("title") } },
    { id: "description", label: "Job description", done: !blocked("description_missing"), action: { label: "Add a description", onClick: () => onFix("description") } },
    {
      id: "flags",
      label: flags ? `${flags} potentially exclusionary ${flags === 1 ? "requirement" : "requirements"}` : "No exclusionary requirements detected",
      done: !flags,
      action: { label: flags === 1 ? "View requirement" : "View requirements", onClick: () => onFix("flags") },
    },
    { id: "pipeline", label: `Pipeline with ${listing.pipeline.definition.nodes.length} steps`, done: true },
  ];
}

/** Publishing from the chat: the checklist, the lines to fix, and the button once everything is ready. */
export function PublishCard({ listing, onFix, onPublished }: { listing: Listing; onFix: (target: FixTarget) => void; onPublished: () => void }) {
  const publish = usePublish(listing, onPublished);
  const ready = listing.can_publish;
  return (
    <ChatCard
      data-testid="publish-card"
      icon={<Send className="size-4 text-muted-foreground" aria-hidden />}
      title={ready ? "Ready to publish" : "Before you publish"}
      footer={
        ready ? (
          <Button size="sm" onClick={() => publish.mutate()} disabled={publish.isPending}>
            {publish.isPending ? <Spinner /> : null} Publish
          </Button>
        ) : null
      }
    >
      <Checklist items={publishChecks(listing, onFix)} />
      {ready ? <p className="text-sm text-muted-foreground">Candidates can apply as soon as the listing is published. The pipeline cannot be changed afterwards.</p> : null}
      <PublishError error={publish.error} />
    </ChatCard>
  );
}

export function FlagsHeading({ count, id }: { count: number; id?: string }) {
  return (
    <h3 id={id} tabIndex={-1} className="flex items-center gap-2 type-section outline-none">
      <ShieldAlert className="size-4 text-warning-foreground" aria-hidden /> {count === 1 ? "1 item to review" : `${count} items to review`}
    </h3>
  );
}
