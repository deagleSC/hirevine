"use client"

import * as React from "react"

import { Button } from "@hirevine/ui/components/button"
import { Spinner } from "@hirevine/ui/components/spinner"
import { confirmMode, watchConfirm } from "@hirevine/ui/lib/confirm"
import { cn } from "@hirevine/ui/lib/utils"

/** --motion-hold in styles/motion.css. */
const HOLD_MS = 900

const lower = (action: string) => action.charAt(0).toLowerCase() + action.slice(1)

/** The last step of an action that is hard to undo, such as removing someone. It fills while it is held and acts when
 *  it is full; letting go cancels. The pointer, Space and Enter all hold. A press that can't be held (a screen
 *  reader's or voice control's click) acts at once, and so does everyone's if they chose that in User preferences,
 *  so say what will happen before this button, not after it. */
function HoldButton({
  action,
  onConfirm,
  busy = false,
  disabled,
  icon,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "onClick" | "asChild" | "type"> & {
  /** What it does, starting with a verb: "Remove member". The button reads "Hold to remove member". */
  action: string
  onConfirm: () => void
  busy?: boolean
  icon?: React.ReactNode
}) {
  const mode = React.useSyncExternalStore(watchConfirm, confirmMode, () => "hold" as const)
  const timer = React.useRef<number | undefined>(undefined)
  const [held, setHeld] = React.useState(false)
  const holds = mode === "hold"
  const off = disabled || busy

  const release = React.useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = undefined
    setHeld(false)
  }, [])
  React.useEffect(() => release, [release])

  const start = () => {
    if (off || timer.current !== undefined) return
    setHeld(true)
    timer.current = window.setTimeout(() => {
      release()
      navigator.vibrate?.(15)
      onConfirm()
    }, HOLD_MS)
  }

  return (
    <Button
      type="button"
      variant="destructive"
      data-slot="hold-button"
      data-held={held || undefined}
      disabled={off}
      className={cn("relative touch-manipulation overflow-hidden select-none", className)}
      {...props}
      onClick={(e) => {
        // `detail` counts pointer presses. Zero is a click made by software; our own keys never make one.
        if (!holds || e.detail === 0) onConfirm()
      }}
      {...(holds
        ? {
            onPointerDown: (e: React.PointerEvent) => {
              if (e.button === 0) start()
            },
            onPointerUp: release,
            onPointerLeave: release,
            onPointerCancel: release,
            onBlur: release,
            onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key !== " " && e.key !== "Enter") return
              e.preventDefault()
              if (!e.repeat) start()
            },
            onKeyUp: (e: React.KeyboardEvent) => {
              if (e.key !== " " && e.key !== "Enter") return
              e.preventDefault()
              release()
            },
          }
        : {})}
    >
      {held ? <span aria-hidden className="hold-fill absolute inset-0 bg-danger-foreground/30" /> : null}
      <span className="relative inline-flex items-center gap-2">
        {busy ? <Spinner /> : icon}
        {holds ? `Hold to ${lower(action)}` : action}
      </span>
    </Button>
  )
}

export { HoldButton }
