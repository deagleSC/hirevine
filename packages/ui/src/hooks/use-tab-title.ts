import { useEffect } from "react"

/** Name the browser tab after the page, so tabs of the same app can be told apart. */
export function useTabTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | Hirevine` : "Hirevine"
  }, [title])
}
