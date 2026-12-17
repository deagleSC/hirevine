import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@hirevine/ui/lib/utils"

/**
 * Hirevine empty state. Two layouts:
 * - `start` (default): a borderless card panel that sits where the content would
 *   start, full width of the content column, left-aligned. Use it for a page or a
 *   section with nothing to show yet.
 * - `center`: no panel, centred. Use it only inside a region that already has
 *   edges of its own, such as a table body, a board column, a dialog or a pane.
 */
const emptyVariants = cva("group/empty flex w-full min-w-0 flex-col gap-5", {
  variants: {
    align: {
      start: "items-start rounded-xl bg-card p-6 text-left text-card-foreground md:p-8",
      center: "flex-1 items-center justify-center p-6 text-center text-balance",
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

function EmptyHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-header"
      className={cn(
        "flex max-w-prose flex-col gap-1.5 group-data-[align=center]/empty:max-w-sm group-data-[align=center]/empty:items-center",
        className
      )}
      {...props}
    />
  )
}

const emptyMediaVariants = cva(
  "mb-2.5 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        icon: "flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg:not([class*='size-'])]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function EmptyMedia({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof emptyMediaVariants>) {
  return (
    <div
      data-slot="empty-icon"
      data-variant={variant}
      className={cn(emptyMediaVariants({ variant, className }))}
      {...props}
    />
  )
}

function EmptyTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="empty-title"
      className={cn("font-heading text-lg font-semibold tracking-tight", className)}
      {...props}
    />
  )
}

function EmptyDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <div
      data-slot="empty-description"
      className={cn(
        "text-sm/relaxed text-muted-foreground [&>a]:font-medium [&>a]:text-primary [&>a:hover]:text-primary/80",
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
        "flex w-full min-w-0 flex-wrap items-center gap-2 text-sm group-data-[align=center]/empty:max-w-sm group-data-[align=center]/empty:justify-center",
        className
      )}
      {...props}
    />
  )
}

export {
  Empty,
  emptyVariants,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
}
