import type { ReactNode } from "react";

import { CONTAINER } from "@/lib/site";

/** The heading of an inner page, in the style of the audience pages. */
export function PageHeading({ title, intro }: { title: string; intro: ReactNode }) {
  return (
    <div className={`${CONTAINER} flex flex-col gap-6 pt-12 pb-12 sm:pt-16 lg:pt-24 lg:pb-16`}>
      <h1 className="type-display max-w-4xl">{title}</h1>
      <p className="type-lead max-w-[37.5rem] text-muted-foreground">{intro}</p>
    </div>
  );
}

/** Long-form text (legal pages, about). */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className={`${CONTAINER} pb-16 lg:pb-24`}>
      <div className="border-t pt-2 *:max-w-2xl [&_a]:font-medium [&_a]:text-link [&_a]:underline-offset-4 hover:[&_a]:underline [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-4 [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground">
        {children}
      </div>
    </div>
  );
}
