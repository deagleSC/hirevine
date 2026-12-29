import { cva, type VariantProps } from "class-variance-authority"
import candidatesDark from "@hirevine/ui/assets/empty/candidates-dark.gif"
import candidatesDarkStill from "@hirevine/ui/assets/empty/candidates-dark.png"
import candidatesLight from "@hirevine/ui/assets/empty/candidates-light.gif"
import candidatesLightStill from "@hirevine/ui/assets/empty/candidates-light.png"
import growDark from "@hirevine/ui/assets/empty/grow-dark.gif"
import growDarkStill from "@hirevine/ui/assets/empty/grow-dark.png"
import growLight from "@hirevine/ui/assets/empty/grow-light.gif"
import growLightStill from "@hirevine/ui/assets/empty/grow-light.png"
import inboxDark from "@hirevine/ui/assets/empty/inbox-dark.gif"
import inboxDarkStill from "@hirevine/ui/assets/empty/inbox-dark.png"
import inboxLight from "@hirevine/ui/assets/empty/inbox-light.gif"
import inboxLightStill from "@hirevine/ui/assets/empty/inbox-light.png"
import searchDark from "@hirevine/ui/assets/empty/search-dark.gif"
import searchDarkStill from "@hirevine/ui/assets/empty/search-dark.png"
import searchLight from "@hirevine/ui/assets/empty/search-light.gif"
import searchLightStill from "@hirevine/ui/assets/empty/search-light.png"
import { useMotion } from "@hirevine/ui/hooks/use-motion"
import { cn } from "@hirevine/ui/lib/utils"

/**
 * Hirevine empty state: a short looping picture, what is missing or what to do first, a line on what will appear, and
 * the action that fills it, centred in the space it takes.
 * - `card` (default): a card of its own, for a page or a section with nothing to show yet.
 * - `bare`: no card, for a region that already has edges, such as a table's card, a dialog or a pane.
 * A small region, such as a board column, leaves the picture out.
 */
const emptyVariants = cva(
  "group/empty flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center text-balance",
  {
    variants: {
      variant: {
        card: "panel",
        bare: "",
      },
    },
    defaultVariants: {
      variant: "card",
    },
  }
)

function Empty({
  className,
  variant = "card",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyVariants>) {
  return (
    <div
      data-slot="empty"
      data-variant={variant}
      className={cn(emptyVariants({ variant, className }))}
      {...props}
    />
  )
}

/** [dark, dark still, light, light still] */
const ART = {
  /** Nothing created yet. */
  grow: [growDark, growDarkStill, growLight, growLightStill],
  /** No matches. */
  search: [searchDark, searchDarkStill, searchLight, searchLightStill],
  /** All caught up, or nothing received. */
  inbox: [inboxDark, inboxDarkStill, inboxLight, inboxLightStill],
  /** Nobody has applied yet. */
  candidates: [candidatesDark, candidatesDarkStill, candidatesLight, candidatesLightStill],
} as const

export type EmptyArtKind = keyof typeof ART

/** The picture. Decoration only: the title says the same in words. With less motion it is still. */
function EmptyArt({ kind, className }: { kind: EmptyArtKind; className?: string }) {
  const moves = useMotion() === "full"
  const [dark, darkStill, light, lightStill] = ART[kind]
  const picture = cn("mb-2 h-40 w-60 rounded-lg", className)
  return (
    <>
      {/* The one for the other theme is never shown, so a lazy one is never fetched. */}
      <img src={moves ? dark : darkStill} alt="" width={240} height={160} loading="lazy" className={cn(picture, "hidden dark:block")} />
      <img src={moves ? light : lightStill} alt="" width={240} height={160} loading="lazy" className={cn(picture, "dark:hidden")} />
    </>
  )
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        "flex max-w-md flex-col items-center gap-1.5",
        className
      )}
      {...props}
    />
  )
}

function EmptyTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-title"
      className={cn(
        "font-heading text-xl font-semibold tracking-tight group-data-[variant=bare]/empty:text-base",
        className
      )}
      {...props}
    />
  )
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        "text-sm/relaxed text-muted-foreground [&>a]:font-medium [&>a]:text-link [&>a:hover]:opacity-80",
        className
      )}
      {...props}
    />
  )
}

function EmptyContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-content"
      className={cn(
        "mt-2 flex w-full min-w-0 max-w-md flex-wrap items-center justify-center gap-2 text-sm",
        className
      )}
      {...props}
    />
  )
}

export {
  Empty,
  emptyVariants,
  EmptyArt,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
}
