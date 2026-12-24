import type { Metadata } from "next";

import { BigButton } from "@/components/parts";
import { PageHeading } from "@/components/page-parts";
import { CONTAINER, SITE_NAME } from "@/lib/site";

// No canonical address or preview: this page has no address of its own.
export const metadata: Metadata = { title: `Page not found | ${SITE_NAME}` };

export default function NotFound() {
  return (
    <>
      <PageHeading title="Page not found" intro="The link may be old, or the address mistyped." />
      <div className={`${CONTAINER} pb-24`}>
        <BigButton href="/">Go to the home page</BigButton>
      </div>
    </>
  );
}
