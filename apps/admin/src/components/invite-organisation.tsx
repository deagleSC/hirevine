import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type ReactNode } from "react";

import { LinkDialog, type OneTimeLink } from "@hirevine/ui/blocks/link-dialog";
import { ReasonDialog } from "@hirevine/ui/blocks/reason-dialog";
import { Field, FieldDescription, FieldLabel } from "@hirevine/ui/components/field";
import { Input } from "@hirevine/ui/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@hirevine/ui/components/select";
import { unwrap } from "@hirevine/web-core";

import { api } from "../api";
import { APP_URLS } from "../env";
import { dateTime } from "../lib/format";

const DAYS = ["7", "14", "30"];

/** Names a new organisation, sets how many listings it may publish, and makes the link its first admin signs up with.
 *  From an enquiry, what they wrote is filled in and the enquiry becomes invited. */
export function InviteOrganisation({ trigger, enquiry }: {
  trigger: ReactNode;
  enquiry?: { id: string; company: string; email: string };
}) {
  const id = useId();
  const queryClient = useQueryClient();
  const [organisation, setOrganisation] = useState(enquiry?.company ?? "");
  const [email, setEmail] = useState(enquiry?.email ?? "");
  const [listings, setListings] = useState("2");
  const [days, setDays] = useState("14");
  const [made, setMade] = useState<{ link: OneTimeLink; until: string } | null>(null);
  const create = useMutation({
    mutationFn: (reason: string) =>
      unwrap(
        api.POST("/v1/admin/invites", {
          body: { organisation: organisation.trim(), email: email.trim(), listings: Number(listings), expires_in_days: Number(days), reason, enquiry_id: enquiry?.id ?? null },
        }),
      ),
    onSuccess: ({ invite, code }) => {
      const url = `${APP_URLS.manager}/sign-up#${code}`;
      const until = dateTime(invite.expires_at);
      const body = `Hello,\n\nYou have been invited to set up ${invite.organisation} on Hirevine:\n${url}\n\nPlease sign up with this email address. You will be the first administrator and can then invite the rest of your team. The link can be used once and expires on ${until}.`;
      setMade({ until, link: { url, email: invite.email, subject: `Your invitation to Hirevine for ${invite.organisation}`, body } });
      if (!enquiry) {
        setOrganisation("");
        setEmail("");
      }
      void queryClient.invalidateQueries({ queryKey: ["invites"] });
      void queryClient.invalidateQueries({ queryKey: ["enquiries"] });
    },
  });
  const n = Number(listings);
  const ok = !!organisation.trim() && /^\S+@\S+\.\S+$/.test(email.trim()) && Number.isInteger(n) && n >= 1 && n <= 50;
  return (
    <>
      <ReasonDialog
        trigger={trigger}
        title="Invite an organisation"
        description="Generates an invitation link for the organisation's first administrator, who can then invite the rest of the team. You are responsible for sending it."
        confirmLabel="Generate link"
        disabled={!ok}
        onConfirm={(reason) => create.mutateAsync(reason)}
      >
        <Field>
          <FieldLabel htmlFor={`${id}-organisation`}>Organisation</FieldLabel>
          <Input id={`${id}-organisation`} autoComplete="off" maxLength={120} value={organisation} onChange={(e) => setOrganisation(e.target.value)} />
          <FieldDescription>Shown to candidates on the organisation's listings. Its administrators can change it.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-email`}>First administrator&apos;s email</FieldLabel>
          <Input id={`${id}-email`} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
          <FieldDescription>The link can only be used with this address.</FieldDescription>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-listings`}>Listings</FieldLabel>
            <Input id={`${id}-listings`} type="number" inputMode="numeric" min={1} max={50} value={listings} onChange={(e) => setListings(e.target.value)} />
            <FieldDescription>Total allowance, from 1 to 50.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-days`}>Valid for</FieldLabel>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger id={`${id}-days`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DAYS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d} days
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </ReasonDialog>
      <LinkDialog
        link={made?.link ?? null}
        title="Send this invitation"
        description="Hirevine does not send this email automatically. Copy the link, or open a draft in your email application."
        hint={`This link is shown only once. It can be used once and expires on ${made?.until ?? ""}. If it is lost, generate a new one, which replaces it.`}
        onClose={() => setMade(null)}
      />
    </>
  );
}
