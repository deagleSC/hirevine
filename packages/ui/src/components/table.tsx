"use client"

import * as React from "react"
import { cn } from "@hirevine/ui/lib/utils"

function Table({
  className,
  fill = false,
  ...props
}: React.ComponentProps<"table"> & {
  /** In a table card: take its height and scroll the rows under a head that stays. */
  fill?: boolean
}) {
  const container = React.useRef<HTMLDivElement>(null)
  // A table too wide for its place is a tab stop, so the keyboard can scroll it. One that fits isn't.
  const [scrolls, setScrolls] = React.useState(false)
  const measure = React.useCallback(() => {
    const box = container.current
    if (box) setScrolls(box.scrollWidth > box.clientWidth || (fill && box.scrollHeight > box.clientHeight))
  }, [fill])
  // Measured before the paint, so new rows are never on screen without their tab stop. The observer covers the rest:
  // the window's width, and fonts arriving.
  React.useLayoutEffect(measure)
  React.useEffect(() => {
    const box = container.current
    if (!box) return
    const watch = new ResizeObserver(measure)
    watch.observe(box)
    if (box.firstElementChild) watch.observe(box.firstElementChild)
    return () => watch.disconnect()
  }, [measure])
  return (
    <div
      ref={container}
      data-slot="table-container"
      {...(scrolls ? { tabIndex: 0, role: "group", "aria-label": "Table, scrolls" } : null)}
      className={cn(
        "relative w-full overflow-x-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
        fill &&
          "min-h-0 flex-1 overflow-y-auto px-2 [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead]:bg-card [&_thead]:shadow-[inset_0_-1px_0_var(--border)] [&_thead_tr]:border-0"
      )}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("motion-list [&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-3 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-3 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
