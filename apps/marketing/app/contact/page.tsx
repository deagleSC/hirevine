import { Suspense, type CSSProperties } from "react";

import { ContactForm } from "@/components/contact-form";
import { PageHeading } from "@/components/page-parts";
import { StructuredData } from "@/components/structured-data";
import { pageMetadata, pageSchema } from "@/lib/seo";
import { CONTACT_EMAIL, CONTAINER, LINKS } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Request access or get support",
  description: "Ask for access for your hiring team, get help with your account, or send a request about your data. A person replies to every message by email.",
  path: "/contact",
});

const link = "font-medium text-link hover:opacity-80";

export default function ContactPage() {
  return (
    <>
      <StructuredData data={pageSchema("ContactPage", "Contact Hirevine", "/contact")} />
      <PageHeading title="Contact us" intro="A person reads every message and replies by email." />
      <div className={`${CONTAINER} arrive pb-16 lg:pb-24`} style={{ "--at": "calc(2 * var(--motion-arrive-step))" } as CSSProperties}>
        <div className="grid gap-12 border-t pt-10 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:gap-24">
          <Suspense>
            <ContactForm />
          </Suspense>
          <div className="flex max-w-md flex-col gap-8 text-muted-foreground">
            <div className="flex flex-col gap-2">
              <h2 className="type-section text-foreground">Hiring for a team?</h2>
              <p>
                <a href={LINKS.requestAccess} className={link}>Request access</a> and tell us what you are hiring for.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="type-section text-foreground">Have an account?</h2>
              <p>
                Submit your request from the application, where you can also see our reply. Open{" "}
                <a href={LINKS.managerSupport} className={link}>support for hiring teams</a> or{" "}
                <a href={LINKS.candidateSupport} className={link}>support for candidates</a>.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="type-section text-foreground">Prefer email?</h2>
              <p>
                Contact <a href={`mailto:${CONTACT_EMAIL}`} className={link}>{CONTACT_EMAIL}</a>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
