import { Check, Copy, Mail } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@hirevine/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";

export interface OneTimeLink {
  url: string;
  /** Who it is for: the email app opens a message to them. */
  email: string;
  subject: string;
  /** The message, with the link in it. */
  body: string;
}

/** A link that is shown once, because only its hash is kept: copy it, or open it in an email. Closing it is
 *  final, so clicking outside doesn't. */
export function LinkDialog({ link, title, description, hint, onClose }: {
  link: OneTimeLink | null;
  title: string;
  description: ReactNode;
  hint: string;
  onClose: () => void;
}) {
  const id = useId();
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [link]);
  if (!link) return null;
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Link for {link.email}</FieldLabel>
          <div className="flex gap-2">
            <Input id={id} readOnly value={link.url} onFocus={(e) => e.target.select()} />
            <Button type="button" onClick={() => void navigator.clipboard.writeText(link.url).then(() => setCopied(true), () => undefined)}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <FieldDescription>{hint}</FieldDescription>
          <span role="status" className="sr-only">{copied ? "Link copied" : ""}</span>
        </Field>
        <DialogFooter>
          <Button asChild variant="outline">
            <a href={`mailto:${encodeURIComponent(link.email)}?subject=${encodeURIComponent(link.subject)}&body=${encodeURIComponent(link.body)}`}>
              <Mail aria-hidden /> Open in email application
            </a>
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
