import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@hirevine/ui/lib/utils"

/**
 * Hirevine empty state: the place where the content will go, pressed into the page and waiting for it.
 * Give it an `EmptyArt` in the shape of what will be there, a title, a line on how it fills, and the action
 * that fills it. Two layouts:
 * - `start` (default): a well as wide as the content, words first and the shape beside them. For a page or
 *   a section with nothing to show yet.
 * - `center`: no well, everything centred. Only inside a region that already has edges of its own, such as
 *   a chat, a board column, a dialog or a pane.
 */
const emptyVariants = cva("group/empty flex w-full min-w-0", {
  variants: {
    align: {
      start:
        "well flex-col gap-6 overflow-hidden p-6 text-left md:grid md:min-h-60 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:grid-rows-[1fr_auto_auto_1fr] md:gap-x-12 md:gap-y-5 md:p-10 md:*:col-start-1 md:*:data-[slot=empty-art]:col-start-2 md:*:data-[slot=empty-art]:row-span-4 md:*:data-[slot=empty-art]:row-start-1 md:*:data-[slot=empty-header]:row-start-2 md:*:data-[slot=empty-content]:row-start-3",
      center:
        "flex-1 flex-col items-center justify-center gap-5 p-6 text-center text-balance",
    },
  },
  defaultVariants: {
    align: "start",
  },
})

function Empty({
  className,
  align = "start",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyVariants>) {
  return (
    <div
      data-slot="empty"
      data-align={align}
      className={cn(emptyVariants({ align, className }))}
      {...props}
    />
  )
}

/** A place something will go. The first is the piece about to arrive, so it stands up; the rest are pressed in. */
function Slot({ className, next }: { className?: string; next?: boolean }) {
  return (
    <span
      className={cn(
        "block shrink-0",
        next ? "bg-card shadow-raised" : "bg-muted shadow-well",
        className
      )}
    />
  )
}

const BARS = ["h-1/4", "h-2/5", "h-1/3", "h-3/5", "h-1/2", "h-4/5"]

function Row({ next, className }: { next?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "flex items-center gap-3 rounded-lg p-3",
        next ? "bg-card shadow-raised" : "shadow-well",
        className
      )}
    >
      <span className={cn("size-8 shrink-0 rounded-full", next ? "bg-primary shadow-key" : "shadow-well")} />
      <span className="flex flex-1 flex-col gap-2">
        <span className={cn("h-2 w-3/5 rounded-full", next ? "bg-muted-foreground/45" : "shadow-well")} />
        <span className={cn("h-2 w-2/5 rounded-full", next ? "bg-muted-foreground/25" : "shadow-well")} />
      </span>
    </span>
  )
}

const ART = {
  /** Rows of people, requests, messages or records. */
  list: () => (
    <>
      <Row next className="w-full" />
      <Row className="ml-6" />
      <Row className="ml-12" />
    </>
  ),
  /** The five stages of a pipeline. */
  pipeline: () => (
    <span className="relative flex items-center justify-between py-6">
      <span className="absolute inset-x-6 top-1/2 h-1.5 -translate-y-1/2 rounded-full shadow-well" />
      {[0, 1, 2, 3, 4].map((n) => (
        <span
          key={n}
          className={cn(
            "relative grid size-12 place-items-center rounded-xl",
            n === 0 ? "bg-card shadow-raised" : "bg-muted shadow-well"
          )}
        >
          <span className={cn("size-4 rounded-full", n === 0 ? "bg-primary shadow-key" : "shadow-well")} />
        </span>
      ))}
    </span>
  ),
  /** A chart before its first figures. */
  chart: () => (
    <span className="flex h-36 items-end gap-3">
      {BARS.map((height, n) => (
        <Slot key={height} next={n === BARS.length - 1} className={cn("flex-1 rounded-lg", height, n === BARS.length - 1 && "bg-primary")} />
      ))}
    </span>
  ),
  /** A search that found nothing: the field, and the places where results would be. */
  search: () => (
    <>
      <span className="flex items-center gap-3 rounded-full bg-card p-3 shadow-raised">
        <span className="size-4 rounded-full border-3 border-primary" />
        <span className="h-2 w-2/5 rounded-full bg-muted-foreground/40" />
      </span>
      <Slot className="mx-4 h-10 rounded-lg" />
      <Slot className="mx-4 h-10 rounded-lg" />
    </>
  ),
  /** A question and the place for its answer. */
  chat: () => (
    <>
      <span className="ml-auto flex w-3/5 flex-col gap-2 rounded-xl rounded-br-sm bg-card p-3 shadow-raised">
        <span className="h-2 w-4/5 rounded-full bg-primary" />
        <span className="h-2 w-1/2 rounded-full bg-muted-foreground/40" />
      </span>
      <span className="flex w-4/5 flex-col gap-2 rounded-xl rounded-bl-sm p-3 shadow-well">
        <span className="h-2 w-full rounded-full shadow-well" />
        <span className="h-2 w-2/3 rounded-full shadow-well" />
      </span>
    </>
  ),
} as const

export type EmptyArtKind = keyof typeof ART

/** The shape of what will be here. Decoration only: the title says the same in words. */
function EmptyArt({ kind, className }: { kind: EmptyArtKind; className?: string }) {
  const Art = ART[kind]
  return (
    <div
      data-slot="empty-art"
      aria-hidden
      className={cn(
        "motion-list flex w-full flex-col justify-center gap-3 self-center group-data-[align=center]/empty:max-w-56 max-md:order-first",
        className
      )}
    >
      <Art />
    </div>
  )
}

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        "flex max-w-prose flex-col gap-2 group-data-[align=center]/empty:max-w-sm group-data-[align=center]/empty:items-center",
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
        "font-heading text-2xl font-semibold tracking-tight group-data-[align=center]/empty:text-base",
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
        "text-base/relaxed text-muted-foreground group-data-[align=center]/empty:text-sm/relaxed [&>a]:font-medium [&>a]:text-link [&>a:hover]:opacity-80",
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
        "flex w-full min-w-0 flex-wrap items-center gap-3 text-sm group-data-[align=center]/empty:max-w-sm group-data-[align=center]/empty:justify-center",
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
