import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@hirevine/ui/lib/utils"

// Hirevine edit (design system section 6): one variant per type of note, each on a solid background in its own colour,
// and the icon sits inside AlertTitle.
const note = "text-foreground *:data-[slot=alert-description]:text-foreground/75"

const alertVariants = cva(
  "relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5 [&>svg]:text-current",
  {
    variants: {
      variant: {
        default: "bg-card text-card-foreground",
        info: cn("border-note-info-border bg-note-info [&_[data-slot=alert-title]>svg]:text-info-foreground", note),
        warning: cn("border-note-warning-border bg-note-warning [&_[data-slot=alert-title]>svg]:text-note-warning-ink", note),
        success: cn("border-note-success-border bg-note-success [&_[data-slot=alert-title]>svg]:text-success-foreground", note),
        destructive: cn("border-note-destructive-border bg-note-destructive [&_[data-slot=alert-title]>svg]:text-destructive", note),
        ai: cn("border-note-ai-border bg-note-ai [&_[data-slot=alert-title]>svg]:text-ai-ink dark:[&_[data-slot=alert-title]>svg]:text-ai-2", note),
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Alert({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "col-start-2 flex min-h-4 items-center gap-2 font-medium tracking-tight [&>svg]:size-4 [&>svg]:shrink-0",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "col-start-2 grid justify-items-start gap-1 text-sm text-muted-foreground [&_p]:leading-relaxed",
        className
      )}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, alertVariants }
