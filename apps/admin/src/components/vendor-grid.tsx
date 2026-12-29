import { headline, type Vendor } from "../lib/integrations";
import { AppLink } from "./link";
import { VendorBadge } from "./status";
import { FigureLine } from "./vendor-figure";

/** Each integration in a card: how it is, and the figure closest to its limit. A card opens the rest beside the page. */
export function VendorGrid({ vendors }: { vendors: Vendor[] }) {
  return (
    <ul className="motion-list grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3">
      {vendors.map((v) => {
        const figure = headline(v);
        return (
          <li key={v.key}>
            <AppLink
              href={`/observability/integrations#${v.key}`}
              className="flex h-full flex-col gap-4 panel p-5 transition-colors outline-none hover:border-foreground/30 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="flex flex-col gap-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="type-section">{v.name}</span>
                  <VendorBadge vendor={v} />
                </span>
                <span className="text-sm text-muted-foreground">{v.purpose}</span>
              </span>
              {figure ? <span className="mt-auto"><FigureLine vendor={v} figure={figure} /></span> : null}
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}
