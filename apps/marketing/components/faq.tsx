import { Plus } from "lucide-react";

export type FaqItem = { q: string; a: string };

/** Native <details>: works without JavaScript and from the keyboard. */
export function Faq({ items }: { items: FaqItem[] }) {
  return (
    <div className="max-w-4xl">
      {items.map((i) => (
        <details key={i.q} className="answer group border-b first:-mt-4.5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4.5">
            {i.q}
            <Plus className="box-content size-4 shrink-0 rounded-full bg-card p-1.5 text-muted-foreground shadow-raised-sm transition-[rotate,box-shadow] duration-(--motion-base) group-open:rotate-45 group-open:shadow-pressed" aria-hidden />
          </summary>
          <p className="max-w-2xl pb-5 leading-relaxed text-muted-foreground">{i.a}</p>
        </details>
      ))}
    </div>
  );
}

export function faqSchema(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
}
