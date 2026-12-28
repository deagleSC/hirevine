import Image from "next/image";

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

/** A manager screen, 1440 by 900. */
export function Screen({ className, ...props }: Props) {
  return (
    <div className={cn("overflow-hidden rounded-xl bg-card shadow-raised-lg", className)}>
      <Themed {...props} width={2880} height={1800} className="block" />
    </div>
  );
}

/** A candidate screen in a phone, 390 by 844. */
export function Phone({ className, children, ...props }: Partial<Props> & { children?: React.ReactNode }) {
  return (
    <div className={cn("device w-50 shrink-0 rounded-4xl p-2 shadow-raised-lg sm:w-65 sm:p-2.5", className)}>
      <div className="relative overflow-hidden rounded-3xl">
        {children ?? <PhoneScreen name={props.name!} alt={props.alt!} />}
      </div>
    </div>
  );
}

export function PhoneScreen({ name, alt }: { name: string; alt: string }) {
  return <Themed name={name} alt={alt} sizes="260px" width={780} height={1688} className="block" />;
}
