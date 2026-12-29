import { Plus } from "lucide-react";

export type FaqItem = { q: string; a: string };

/** Native <details>: works without JavaScript and from the keyboard, and the answers are in the page for search. */
export function Faq({ items }: { items: FaqItem[] }) {
  return (
    <div>
      {items.map((item, i) => (
        <details key={item.q} open={i === 0} className="answer group border-b first:-mt-4.5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4.5 font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            {item.q}
            <Plus className="size-4 shrink-0 text-muted-foreground transition-[rotate] duration-(--motion-base) group-open:rotate-45" aria-hidden />
          </summary>
          <p className="max-w-[42.5rem] pb-5 leading-relaxed text-muted-foreground">{item.a}</p>
        </details>
      ))}
    </div>
  );
}
