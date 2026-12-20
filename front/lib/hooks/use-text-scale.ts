"use client"

import { useEffect, useState } from "react"

/** The reader's text size against the default 16px (1 until measured, so the server and first paint agree). */
export function useTextScale(): number {
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const read = () => setScale(parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1)
    read()
    window.addEventListener("resize", read)
    return () => window.removeEventListener("resize", read)
  }, [])
  return scale
}
