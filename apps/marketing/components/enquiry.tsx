"use client";

import { EnquiryForm, type EnquiryValues } from "@hirevine/ui/blocks/enquiry-form";
import { Note } from "@hirevine/ui/blocks/note";
import { useState } from "react";

import { CONTACT_EMAIL } from "@/lib/site";

const FAILED = `We couldn't send that. Try again in a minute, or email ${CONTACT_EMAIL}.`;

/** A hiring team asks to use Hirevine. It goes to our own list of enquiries, not to support. next.config.ts passes the
 *  request on to the API, so it stays on this address. */
export function Enquiry() {
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(values: EnquiryValues) {
    setError(null);
    try {
      const res = await fetch("/v1/enquiries", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify(values),
      });
      if (res.ok) return setSentTo(values.email);
      const body = (await res.json().catch(() => ({}))) as { title?: string };
      setError(res.status === 429 && body.title ? body.title : FAILED);
    } catch {
      setError(FAILED);
    }
  }

  if (sentTo) {
    return (
      <div role="status">
        <Note tone="success" title="Thank you, we have your message">
          <p>A person reads every one. We&apos;ll write to {sentTo}, and if it&apos;s a fit you&apos;ll get a link to set up your organisation.</p>
        </Note>
      </div>
    );
  }
  return <EnquiryForm error={error} onSubmit={submit} />;
}
