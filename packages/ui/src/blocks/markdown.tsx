import { memo } from "react";
import { Streamdown, type StreamdownProps } from "streamdown";

import { cn } from "@hirevine/ui/lib/utils";

/** Markdown written by a hiring team (job descriptions, take-home briefs, rubric notes), rendered as
 *  formatted text. Raw HTML is dropped, links open in a new tab, and there are no copy or download
 *  controls: this is reading text, not a chat answer. `components` draws some elements another way, such as links
 *  that stay in the app. */
export const Markdown = memo(function Markdown({ children, className, components }: { children: string; className?: string; components?: StreamdownProps["components"] }) {
  return (
    <Streamdown
      mode="static"
      skipHtml
      controls={false}
      components={components}
      className={cn(
        "text-sm leading-relaxed [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        "[&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:font-heading [&_h1]:text-xl [&_h1]:font-semibold",
        "[&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:font-heading [&_h2]:text-lg [&_h2]:font-semibold",
        "[&_h3]:mt-4 [&_h3]:mb-1 [&_h3]:font-semibold",
        "[&_a]:text-link",
        className,
      )}
    >
      {children}
    </Streamdown>
  );
});
