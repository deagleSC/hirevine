import { Plus } from "lucide-react";

export type FaqItem = { q: string; a: string };

/** Native <details>: works without JavaScript and from the keyboard. */
export function Faq({ items }: { items: FaqItem[] }) {
  return (
    <div className="max-w-4xl">
      {items.map((i) => (
        <details key={i.q} className="group border-b first:-mt-4.5 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4.5">
            {i.q}
            <Plus className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-45" aria-hidden />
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
