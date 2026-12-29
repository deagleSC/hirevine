import { Avatar, AvatarFallback } from "@hirevine/ui/components/avatar";
import { cn } from "@hirevine/ui/lib/utils";

/** "Aarav Kulkarni" as "AK". */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** A person as their initials. Decoration only: their name is always beside it. */
export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <Avatar aria-hidden className={cn("size-8", className)}>
      <AvatarFallback className="text-xs font-medium">{initials(name)}</AvatarFallback>
    </Avatar>
  );
}
