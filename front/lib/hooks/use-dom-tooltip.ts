"use client"

import { useCallback, useRef, type PointerEvent } from "react"

import type { HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"

/**
 * Pointer handlers that show the floating tip of the nearest `data-tip-primary` element.
 * Render `<HeatmapFloatingTooltip ref={tipRef} />` once beside the grid.
 */
export function useDomTooltip() {
  const tipRef = useRef<HeatmapTooltipHandle | null>(null)
  const onPointerMove = useCallback((e: PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return
    const el = (e.target as HTMLElement).closest("[data-tip-primary]") as HTMLElement | null
    if (!el?.dataset.tipPrimary) {
      tipRef.current?.hide()
      return
    }
    tipRef.current?.show({
      x: e.clientX,
      y: e.clientY,
      primary: el.dataset.tipPrimary,
      secondary: el.dataset.tipSecondary || undefined,
    })
  }, [])
  const onPointerLeave = useCallback(() => tipRef.current?.hide(), [])
  return { tipRef, onPointerMove, onPointerLeave }
}
