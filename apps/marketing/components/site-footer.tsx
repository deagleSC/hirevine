"use client";

import { HirevineMark } from "@hirevine/ui/blocks/hirevine-mark";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { CookieChoices } from "@/components/site-analytics";
import { CONTAINER, FOOTER } from "@/lib/site";

const COMPANY = FOOTER.find((group) => group.title === "Company")!;

/** One line, for the home page, which fits in the window. The page and the header hold the other links. */
function SlimFooter() {
  return (
    <footer className="border-t">
      <div className={`${CONTAINER} flex flex-wrap items-center gap-x-4 py-1.5 text-xs text-muted-foreground *:min-h-8 sm:gap-x-5 sm:text-sm lg:py-2`}>
        <p className="flex items-center lg:mr-auto">© {new Date().getFullYear()} Hirevine</p>
        <nav aria-label={COMPANY.title} className="contents *:min-h-8">
          {COMPANY.links.map((l) => (
            <Link key={l.href} href={l.href} className="flex items-center hover:text-foreground">{l.label}</Link>
          ))}
        </nav>
        <CookieChoices />
      </div>
    </footer>
  );
}

export function SiteFooter() {
  if (usePathname() === "/") return <SlimFooter />;
  return (
    <footer className="border-t">
      <div className={`${CONTAINER} grid grid-cols-2 gap-8 pt-10 pb-8 text-sm sm:grid-cols-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]`}>
        <div className="col-span-full flex flex-col items-start gap-2 text-muted-foreground lg:col-span-1">
          <Link href="/" className="flex min-h-11 items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground lg:-mt-3">
            <HirevineMark size={24} />
            Hirevine
          </Link>
          <p className="max-w-80">AI candidate screening that shows its evidence. In preview.</p>
          <p>© {new Date().getFullYear()} Hirevine</p>
          <CookieChoices />
        </div>
        {FOOTER.map((group) => (
          <nav key={group.title} aria-label={group.title} className="flex flex-col">
            <p className="mb-1 font-heading font-semibold" aria-hidden>{group.title}</p>
            {group.links.map((l) => (
              <Link key={l.href} href={l.href} className="flex min-h-11 items-center text-muted-foreground hover:text-foreground lg:min-h-8">
                {l.label}
              </Link>
            ))}
          </nav>
        ))}
      </div>
    </footer>
  );
}
