"use client"

import { useCallback, useSyncExternalStore } from "react"

/**
 * Subscribe to a CSS media query. `false` on the server and during hydration, then the
 * real value (no extra effect-driven render pass).
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {}
      const mql = window.matchMedia(query)
      mql.addEventListener("change", onChange)
      return () => mql.removeEventListener("change", onChange)
    },
    [query],
  )
  const getSnapshot = () =>
    typeof window !== "undefined" && Boolean(window.matchMedia)
      ? window.matchMedia(query).matches
      : false

  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

/** The phone breakpoint every genes view switches its layout at. */
/** In rem, so a larger text size in the browser moves the breakpoint with it (same width at the default size). */
export const PHONE_QUERY = "(max-width: 40rem)"

/** True on a phone-width viewport (see `PHONE_QUERY`). */
export function usePhone(): boolean {
  return useMediaQuery(PHONE_QUERY)
}
