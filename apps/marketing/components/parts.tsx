import { Button } from "@hirevine/ui/components/button";
import { cn } from "@hirevine/ui/lib/utils";
import { ArrowRight, Check, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Arrive } from "@/components/arrive";
import { CONTAINER } from "@/lib/site";

/** A plain row: its label on the left, its content on the right. */
export function Row({ id, label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <Arrive as="section" id={id} className="grid scroll-mt-16 gap-5 border-t py-12 lg:grid-cols-[13.75rem_minmax(0,1fr)] lg:gap-12 lg:py-16">
      <h2 className="font-heading text-xl font-semibold">{label}</h2>
      <div>{children}</div>
    </Arrive>
  );
}

/** Points with a mark in front of each: a tick unless said otherwise. */
export function Ticks({ points, icon: Icon = Check }: { points: string[]; icon?: LucideIcon }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {points.map((p) => (
        <li key={p} className="flex gap-2.5 text-muted-foreground">
          <Icon className="mt-1 size-4 shrink-0" aria-hidden />
          {p}
        </li>
      ))}
    </ul>
  );
}

/** Text beside a picture. `flip` puts the picture first on wide screens. */
export function Feature({ eyebrow, title, body, points, flip, children }: {
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <Arrive as="section" className={cn("grid items-center gap-7 border-t py-14 lg:gap-14 lg:py-18", flip ? "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
      <div className={cn("flex flex-col gap-3.5", flip && "lg:order-2")}>
        <p className="font-heading text-sm font-semibold text-muted-foreground">{eyebrow}</p>
        <h2 className="type-feature text-balance">{title}</h2>
        <p className="text-lg leading-relaxed text-muted-foreground">{body}</p>
        <div className="mt-1"><Ticks points={points} /></div>
      </div>
      <div className="relative min-w-0">{children}</div>
    </Arrive>
  );
}

/** A short fact that sits over a picture. */
export function Chip({ icon: Icon, className, children }: { icon: LucideIcon; className?: string; children: ReactNode }) {
  return (
    <span className={cn("chip lifted flex w-max items-center gap-2 rounded-full bg-card px-3 py-2 text-sm whitespace-nowrap", className)}>
      <Icon className="size-4 shrink-0 text-link" aria-hidden />
      {children}
    </span>
  );
}

export function ArrowLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn("group inline-flex min-h-11 items-center gap-2 font-medium hover:text-link", className)}>
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

export function BigButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild className="h-11 px-5">
      <a href={href}>{children}</a>
    </Button>
  );
}

/** The last thing on a page: one line and one action. */
export function Closing({ title, action }: { title: string; action: { label: string; href: string } }) {
  return (
    <section className="border-t">
      <Arrive className={`${CONTAINER} flex flex-wrap items-end justify-between gap-8 py-16 lg:py-24`}>
        <h2 className="type-closing max-w-3xl text-balance">{title}</h2>
        <BigButton href={action.href}>{action.label}</BigButton>
      </Arrive>
    </section>
  );
}
