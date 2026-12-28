"use client";

import { EnquiryForm, type EnquiryValues } from "@hirevine/ui/blocks/enquiry-form";
import { Note } from "@hirevine/ui/blocks/note";
import { useState } from "react";

import { CONTACT_EMAIL } from "@/lib/site";

const FAILED = `Your message could not be sent. Please try again in a minute, or email ${CONTACT_EMAIL}.`;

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
        <Note tone="success" title="Thank you. Your enquiry has been received">
          <p>Our team reviews every enquiry. We will contact you at {sentTo}, and if Hirevine is a good fit you will receive a link to set up your organisation.</p>
        </Note>
      </div>
    );
  }
  return <EnquiryForm error={error} onSubmit={submit} />;
}
