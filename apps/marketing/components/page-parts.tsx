import type { CSSProperties, ReactNode } from "react";

import { CONTAINER } from "@/lib/site";

/** The heading of an inner page, in the style of the audience pages. */
export function PageHeading({ title, intro }: { title: string; intro: ReactNode }) {
  return (
    <div className={`${CONTAINER} arrive-each flex flex-col gap-6 pt-12 pb-12 sm:pt-16 lg:pt-24 lg:pb-16`}>
      <h1 className="type-display max-w-4xl">{title}</h1>
      <p className="type-lead max-w-[37.5rem] text-muted-foreground">{intro}</p>
    </div>
  );
}

/** Long-form text (legal pages, about). On wide screens each section heading sits beside its text, so the page
 *  uses its width while lines stay short enough to read. Children are headings and blocks, side by side in a flat list. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className={`${CONTAINER} arrive pb-16 lg:pb-24`} style={{ "--at": "calc(2 * var(--motion-arrive-step))" } as CSSProperties}>
      <div className="border-t pt-2 *:max-w-2xl lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-x-12 lg:[&>*]:col-start-2 lg:[&>h2]:col-start-1 lg:[&>h2]:mb-0 lg:[&>h2]:self-start lg:[&>h2+*]:mt-10 [&_a]:font-medium [&_a]:text-link [&_a:hover]:opacity-80 [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_li]:mt-2 [&_p]:mt-4 [&_p]:leading-relaxed [&_p]:text-muted-foreground [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground">
        {children}
      </div>
    </div>
  );
}
