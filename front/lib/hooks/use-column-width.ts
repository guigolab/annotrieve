"use client"

import { useEffect, useState, type RefObject } from "react"

/** Narrowest and widest a violin column gets; one gene takes the whole width. */
export const COLUMN_MIN_W = 96
export const COLUMN_MAX_W = 240
export const SINGLE_COLUMN_MAX_W = 1600

/** Pure: the width of each gene column so the genes fill `available` px, within the limits. */
export function columnWidth(available: number, geneCount: number): number {
  const count = Math.max(1, geneCount)
  const max = count === 1 ? SINGLE_COLUMN_MAX_W : COLUMN_MAX_W
  if (!(available > 0)) return Math.min(max, 200)
  return Math.min(max, Math.max(COLUMN_MIN_W, Math.floor(available / count)))
}

/**
 * Width of each gene column: the view's width, less the clade labels, shared by the genes.
 * Few genes get roomy columns; many genes keep a readable minimum and scroll sideways.
 */
export function useColumnWidth(
  rootRef: RefObject<HTMLElement | null>,
  geneCount: number,
  reservedPx: number,
): number {
  const [available, setAvailable] = useState(0)
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const update = () => setAvailable(el.clientWidth - reservedPx - 18)
    const ro = new ResizeObserver(update)
    ro.observe(el)
    update()
    return () => ro.disconnect()
  }, [rootRef, reservedPx])
  return columnWidth(available, geneCount)
}
