import { BigButton } from "@/components/parts";
import { PageHeading } from "@/components/page-parts";
import { CONTAINER } from "@/lib/site";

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
