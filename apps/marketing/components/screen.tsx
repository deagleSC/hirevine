import Image from "next/image";
import type { ReactNode } from "react";

import { cn } from "@hirevine/ui/lib/utils";

type Props = {
  /** The file in public/screens, without its theme. `pnpm screens:marketing` retakes them. */
  name: string;
  alt: string;
  sizes: string;
  /** Loads first. For the one picture that is in view when the page opens. */
  priority?: boolean;
  className?: string;
};

function Themed({ name, alt, sizes, priority, className, width, height }: Props & { width: number; height: number }) {
  return (["dark", "light"] as const).map((theme) => (
    // Lazy in both themes: a browser skips the hidden one, so nobody downloads two.
    <Image
      key={theme}
      src={`/screens/${name}-${theme}.webp`}
      alt={alt}
      width={width}
      height={height}
      sizes={sizes}
      loading="lazy"
      fetchPriority={priority ? "high" : undefined}
      className={cn("h-auto w-full", theme === "dark" ? "on-dark" : "on-light", className)}
    />
  ));
}

const WIDE = { width: 2880, height: 1800, className: "block" };

/** A screen of the hiring teams' app, 1440 by 900. */
export function Screen({ className, ...props }: Props) {
  return (
    <div className={cn("lifted overflow-hidden rounded-xl border bg-card", className)}>
      <Themed {...props} {...WIDE} />
    </div>
  );
}

type Device = Pick<Props, "name" | "alt" | "priority" | "className">;

/** A candidate screen on a laptop, 1440 by 900. */
export function Laptop({ className, ...props }: Device) {
  return (
    <div className={cn("laptop", className)}>
      <div className="device">
        <div className="overflow-hidden rounded-md"><Themed {...props} {...WIDE} sizes="(min-width: 1440px) 720px, (min-width: 1024px) 50vw, 90vw" /></div>
      </div>
    </div>
  );
}

/** A candidate screen on a phone, 390 by 844. */
export function Phone({ className, ...props }: Device) {
  return (
    <div className={cn("device phone", className)}>
      <div className="overflow-hidden"><Themed {...props} width={780} height={1688} className="block" sizes="260px" /></div>
    </div>
  );
}

/** A laptop with a phone standing in front of it. `flip` puts the phone on the left. */
export function LaptopAndPhone({ laptop, phone, flip, children }: { laptop: Device; phone: Device; flip?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("duo", flip && "duo-flip")}>
      <Laptop {...laptop} />
      <Phone {...phone} />
      {children}
    </div>
  );
}
