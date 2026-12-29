"use client"

import * as React from "react"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@hirevine/ui/components/button"
import { useIsMobile } from "@hirevine/ui/hooks/use-mobile"
import { cn } from "@hirevine/ui/lib/utils"

// Below 768 px everything that opens over the page is a drawer from the bottom. An overlay opts in with
// `data-drawer` on its content (the look is in globals.css) and a <DrawerHandle /> as its first child.

/** How far down a drag must go to close the drawer, in pixels. */
const SWIPE_CLOSE = 80

/** The browser's own "close this" signal: the Back button or gesture on Android. Not in every browser. */
type CloseWatcherLike = { onclose: (() => void) | null; destroy: () => void }

/** Close the overlay on top, through the same path as the Escape key, so its own rules apply. */
function requestClose() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }))
}

/** The grab bar and close button at the top of a drawer. Hidden on larger screens.
 *  `decorative` hides it from screen readers inside menus and lists, which may only hold their own items. */
function DrawerHandle({ className, decorative = false, onClose = requestClose }: {
  className?: string
  decorative?: boolean
  onClose?: () => void
}) {
  const isMobile = useIsMobile()
  const ref = React.useRef<HTMLDivElement>(null)
  const start = React.useRef<number | null>(null)
  const close = React.useRef(onClose)
  React.useEffect(() => {
    close.current = onClose
  })

  React.useEffect(() => {
    if (!isMobile) return
    // Keep the drawer above the on-screen keyboard.
    const vv = window.visualViewport
    const root = document.documentElement
    const lift = () => root.style.setProperty("--keyboard", `${Math.max(0, window.innerHeight - (vv?.height ?? window.innerHeight) - (vv?.offsetTop ?? 0))}px`)
    lift()
    vv?.addEventListener("resize", lift)
    vv?.addEventListener("scroll", lift)

    const Watcher = (window as { CloseWatcher?: new () => CloseWatcherLike }).CloseWatcher
    let watcher: CloseWatcherLike | null = null
    const watch = () => {
      if (!Watcher) return
      watcher = new Watcher()
      watcher.onclose = () => {
        if (ref.current?.closest("[data-drawer]")?.getAttribute("data-state") !== "open") return
        close.current()
        watch() // It fires once. The drawer may have stayed open to ask about typed text.
      }
    }
    watch()
    return () => {
      vv?.removeEventListener("resize", lift)
      vv?.removeEventListener("scroll", lift)
      watcher?.destroy()
    }
  }, [isMobile])

  const drawer = () => ref.current?.closest<HTMLElement>("[data-drawer]")
  const settle = (dy: number) => {
    start.current = null
    drawer()?.style.removeProperty("translate")
    if (dy > SWIPE_CLOSE) onClose()
  }

  return (
    <div
      ref={ref}
      data-slot="drawer-handle"
      aria-hidden={decorative || undefined}
      className={cn("sticky top-0 z-10 flex h-11 shrink-0 touch-none items-center justify-center bg-inherit md:hidden", className)}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return
        start.current = e.clientY
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (start.current === null) return
        drawer()?.style.setProperty("translate", `0 ${Math.max(0, e.clientY - start.current)}px`)
      }}
      onPointerUp={(e) => start.current !== null && settle(e.clientY - start.current)}
      onPointerCancel={() => settle(0)}
    >
      <span className="h-1 w-10 rounded-full bg-muted-foreground/40" aria-hidden />
      <button
        type="button"
        tabIndex={decorative ? -1 : undefined}
        onClick={onClose}
        className="absolute right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <XIcon className="size-4" aria-hidden />
        <span className="sr-only">Close</span>
      </button>
    </div>
  )
}

const TEXT = "textarea, input:not([type]), input[type=text], input[type=email], input[type=url], input[type=number]"

type ContentProps = React.ComponentProps<typeof DialogPrimitive.Content>

/** Ask before a dialog or sheet closes on text someone typed. Escape, a tap outside, a swipe, Back and the
 *  close button all ask; a Cancel button inside is a clear choice, so it doesn't. */
function useDiscardGuard({ onFocusCapture, onEscapeKeyDown, onInteractOutside }: ContentProps) {
  const typed = React.useRef(new Map<HTMLInputElement | HTMLTextAreaElement, string>())
  const closer = React.useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = React.useState(false)

  /** True when it's fine to close; otherwise it asks. */
  const mayClose = () => {
    const dirty = [...typed.current].some(([el, before]) => el.isConnected && el.value.trim() !== "" && el.value !== before)
    if (dirty) setAsking(true)
    return !dirty
  }

  const contentProps: Pick<ContentProps, "onFocusCapture" | "onEscapeKeyDown" | "onInteractOutside"> = {
    onFocusCapture: (e) => {
      onFocusCapture?.(e)
      const el = e.target
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return
      if (el.matches(TEXT) && el.getAttribute("role") !== "combobox" && !typed.current.has(el)) typed.current.set(el, el.value)
    },
    onEscapeKeyDown: (e) => {
      onEscapeKeyDown?.(e)
      if (!e.defaultPrevented && !mayClose()) e.preventDefault()
    },
    onInteractOutside: (e) => {
      onInteractOutside?.(e)
      if (!e.defaultPrevented && !mayClose()) e.preventDefault()
    },
  }

  const question = (
    <>
      <DialogPrimitive.Close ref={closer} tabIndex={-1} aria-hidden className="hidden" />
      <DialogPrimitive.Root open={asking} onOpenChange={setAsking}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <DialogPrimitive.Content
            role="alertdialog"
            data-drawer
            className="fixed top-1/2 left-1/2 z-50 flex w-full max-w-sm -translate-1/2 flex-col gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none max-md:pt-6!"
          >
            <div className="flex flex-col gap-2">
              <DialogPrimitive.Title className="type-section">Discard your changes?</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-sm text-muted-foreground">Your changes have not been saved or sent.</DialogPrimitive.Description>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="outline"
                onClick={() => {
                  setAsking(false)
                  closer.current?.click()
                }}
              >
                Discard
              </Button>
              <Button onClick={() => setAsking(false)}>Keep editing</Button>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  )

  return { contentProps, mayClose, question }
}

export { DrawerHandle, useDiscardGuard }
