import { Link } from "@tanstack/react-router";
import { useMemo, type ComponentProps, type ReactNode } from "react";

import { Markdown } from "@hirevine/ui/blocks/markdown";
import { Table, TableCell, TableHead } from "@hirevine/ui/components/table";

import { anchor, imageUrl, linkTarget } from "../lib/docs";

// Relative links are given this address before the text is drawn, because the renderer drops links that have none.
const HERE = "https://docs.here/";

/** Gives every relative link and picture an address, leaving code blocks alone. */
function addressed(slug: string, md: string) {
  let code = false;
  return md.split("\n").map((line) => {
    if (line.startsWith("```")) code = !code;
    if (code) return line;
    return line.replace(/(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(([^)\s]+)\)/g, (_, image: string, text: string, href: string) => {
      if (image) return `![${text}](${imageUrl(slug, href)})`;
      const to = linkTarget(slug, href);
      if ("url" in to) return `[${text}](${to.url})`;
      return `[${text}](${HERE}${"slug" in to ? to.slug : ""}${to.hash ? `#${to.hash}` : ""})`;
    });
  }).join("\n");
}

const words = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number" ? String(node)
    : Array.isArray(node) ? node.map(words).join("")
      : node && typeof node === "object" && "props" in node ? words((node.props as { children?: ReactNode }).children) : "";

const heading = (Tag: "h2" | "h3" | "h4") =>
  function Heading({ children }: { children?: ReactNode }) {
    return <Tag id={anchor(words(children))} className="scroll-mt-4">{children}</Tag>;
  };

function DocAnchor({ href = "", children }: ComponentProps<"a">) {
  // Heavier than the text around it, so its colour isn't the only sign.
  const link = "font-medium text-link hover:opacity-80";
  if (!href.startsWith(HERE)) return <a href={href} target="_blank" rel="noreferrer" className={link}>{children}</a>;
  const [slug = "", hash] = href.slice(HERE.length).split("#", 2);
  if (!slug) return <a href={`#${hash ?? ""}`} className={link}>{children}</a>;
  return <Link to="/engineering/docs/read/$" params={{ _splat: slug }} hash={hash} className={link}>{children}</Link>;
}

const COMPONENTS = {
  // The page's own title is in the top bar.
  h1: () => null,
  h2: heading("h2"),
  h3: heading("h3"),
  h4: heading("h4"),
  a: DocAnchor,
  table: ({ children }: ComponentProps<"table">) => (
    <div className="my-4 rounded-lg border">
      <Table>{children}</Table>
    </div>
  ),
  // The corner of a table can be empty, and then it heads nothing.
  th: ({ children }: ComponentProps<"th">) => (words(children) ? <TableHead className="whitespace-normal">{children}</TableHead> : <TableCell />),
  td: ({ children }: ComponentProps<"td">) => <TableCell className="align-top whitespace-normal">{children}</TableCell>,
  // A tab stop, so the keyboard can scroll a long line.
  pre: ({ children }: ComponentProps<"pre">) => (
    <pre tabIndex={0} role="group" aria-label="Code" className="my-4 overflow-x-auto rounded-lg border bg-muted/40 p-4 font-mono text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <code>{words(children)}</code>
    </pre>
  ),
  img: ({ src, alt }: ComponentProps<"img">) => <img src={src} alt={alt ?? ""} loading="lazy" className="my-4 rounded-lg border" />,
};

// Longer than the text this renderer usually shows, so the headings step up and stand further apart.
const PROSE = "text-base [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-xl [&_h3]:mt-8 [&_h3]:mb-2 [&_h3]:text-lg [&_h4]:mt-6 [&_h4]:mb-1 [&_h4]:font-semibold [&_ol]:list-outside [&_ol]:pl-6 [&_ul]:list-outside [&_ul]:pl-6";

/** A document from the repository, with its links opening here. */
export function DocText({ slug, children }: { slug: string; children: string }) {
  const text = useMemo(() => addressed(slug, children), [slug, children]);
  return <Markdown components={COMPONENTS} className={PROSE}>{text}</Markdown>;
}
