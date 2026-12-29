import { PanelRight } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@hirevine/ui/components/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@hirevine/ui/components/sheet";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** Who wrote, beside a conversation that fills the page. */
export function ContactCard({ children }: { children: ReactNode }) {
  return (
    <aside aria-label="Contact details" className="flex max-h-full w-72 shrink-0 flex-col gap-4 self-start overflow-y-auto panel p-5 text-sm max-xl:hidden">
      <h2 className="type-section">Contact details</h2>
      {children}
    </aside>
  );
}

/** The same details where there is no room beside the conversation: a button in the top bar opens them. */
export function ContactSheet({ children }: { children: ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon-sm" className="xl:hidden" aria-label="Contact details"><PanelRight aria-hidden /></Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Contact details</SheetTitle>
          <SheetDescription className="sr-only">Who wrote, and how to reach them</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-6 text-sm">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
