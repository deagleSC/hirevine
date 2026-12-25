import { Suspense, type CSSProperties } from "react";

import { ContactForm } from "@/components/contact-form";
import { PageHeading } from "@/components/page-parts";
import { pageMetadata } from "@/lib/seo";
import { CONTACT_EMAIL, CONTAINER, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Contact support",
  description: "Write to the people behind Hirevine: questions, problems with your account, or a request about your data.",
  path: "/contact",
});

const link = "font-medium text-link hover:opacity-80";

export default function ContactPage() {
  return (
    <>
      <PageHeading title="Contact support" intro="A person reads every message, and we reply by email." />
      <div className={`${CONTAINER} arrive pb-16 lg:pb-24`} style={{ "--at": "calc(2 * var(--motion-arrive-step))" } as CSSProperties}>
        <div className="grid gap-12 border-t pt-10 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:gap-24">
          <Suspense>
            <ContactForm />
          </Suspense>
          <div className="flex max-w-md flex-col gap-8 text-muted-foreground">
            <div className="flex flex-col gap-2">
              <h2 className="type-section text-foreground">Have an account?</h2>
              <p>
                Write from the app instead: you&apos;ll see the reply there. Open{" "}
                <a href={LINKS.managerSupport} className={link}>support for hiring teams</a> or{" "}
                <a href={LINKS.candidateSupport} className={link}>support for candidates</a>.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="type-section text-foreground">Rather use email?</h2>
              <p>
                Write to <a href={`mailto:${CONTACT_EMAIL}`} className={link}>{CONTACT_EMAIL}</a>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
