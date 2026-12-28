"use client";

import { Note } from "@hirevine/ui/blocks/note";
import { SupportForm, supportTopic, type SupportFormValues } from "@hirevine/ui/blocks/support";
import { Button } from "@hirevine/ui/components/button";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { CONTACT_EMAIL } from "@/lib/site";

const FAILED = `Your message could not be sent. Please try again in a minute, or email ${CONTACT_EMAIL}.`;

/** The public contact form. next.config.ts passes the request on to the API, so it stays on this address. */
export function ContactForm() {
  const topic = supportTopic(useSearchParams().get("topic"));
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ reference: string; email: string } | null>(null);

  async function submit(values: SupportFormValues) {
    setError(null);
    try {
      const res = await fetch("/v1/support/contact", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify(values),
      });
      const body = (await res.json()) as { reference?: string; title?: string };
      if (res.ok && body.reference) {
        setSent({ reference: body.reference, email: values.email });
        return true;
      }
      setError(res.status === 429 && body.title ? body.title : FAILED);
    } catch {
      setError(FAILED);
    }
    return false;
  }

  if (sent) {
    return (
      <div role="status" className="flex flex-col items-start gap-6">
        <Note tone="success" title="Your message has been received">
          <p>
            Your reference is {sent.reference}. We will reply to {sent.email}.
          </p>
        </Note>
        <Button variant="outline" onClick={() => setSent(null)}>
          Send another message
        </Button>
      </div>
    );
  }
  return <SupportForm withContact topic={topic} error={error} onSubmit={submit} />;
}
