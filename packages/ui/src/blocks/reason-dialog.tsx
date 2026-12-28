import { useId, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@hirevine/ui/components/field";
import { HoldButton } from "@hirevine/ui/components/hold-button";
import { Textarea } from "@hirevine/ui/components/textarea";

const MIN = 3;

/** A confirm dialog for an action that is written to the audit log: it asks why, and won't
 *  confirm without a reason. Extra fields (a number of listings, a cap) go in `children`.
 *  A failed `onConfirm` keeps the dialog open with the error's message. */
export function ReasonDialog({
  trigger,
  title,
  description,
  confirmLabel,
  destructive,
  children,
  disabled,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  children?: ReactNode;
  /** Set while the extra fields are not valid. */
  disabled?: boolean;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const short = reason.trim().length < MIN;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setOpen(false);
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "An unexpected error occurred. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setError(null);
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            // Enter in a field never sets off something that has to be held.
            if (!destructive && !short && !disabled && !busy) void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <FieldGroup>
            {children}
            <Field data-invalid={!!error || undefined}>
              <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
              <Textarea
                id={`${id}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="Reason for the audit log"
                aria-invalid={!!error || undefined}
              />
              <FieldDescription>Recorded in the audit log with your name.</FieldDescription>
              {error ? <FieldError>{error}</FieldError> : null}
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {destructive ? (
              <HoldButton action={confirmLabel} onConfirm={() => void submit()} busy={busy} disabled={short || disabled} />
            ) : (
              <Button type="submit" disabled={short || disabled || busy}>
                {confirmLabel}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
