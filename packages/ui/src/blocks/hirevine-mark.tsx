import { cn } from "@hirevine/ui/lib/utils";

/** The hirevine sprout mark (docs/design-system/logos/hirevine-mark.svg), inline so no app needs an asset. */
export function HirevineMark({ size = 64, className, title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <rect width="64" height="64" rx="16" fill="#DF6035" />
      <path d="M32 51C32 42 32.4 33 34 24" fill="none" stroke="#FFFFFF" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M34 26C34.6 17.5 40.5 12.5 49 12.5C49 21 43 26.4 34 26Z" fill="#FFFFFF" />
      <path d="M32.4 39C31.6 31 25.6 26 16.5 26C16.5 34.2 22.6 39.2 32.4 39Z" fill="#FFFFFF" />
    </svg>
  );
}

/** Mark plus the lowercase wordmark. */
export function HirevineLogo({ className, size = 24 }: { className?: string; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-heading text-lg font-semibold tracking-tight", className)}>
      <HirevineMark size={size} />
      hirevine
    </span>
  );
}
