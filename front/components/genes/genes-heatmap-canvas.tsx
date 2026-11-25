"use client"

import { memo, useCallback, useLayoutEffect, useMemo, useRef, type PointerEvent, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"

import { cellBackground, cellTextIsDark, cellTooltip, type NodeNameCounts } from "@/lib/genes/heatmap"
import {
  formatShare,
  shadeBase,
  type HeatmapLayout,
  type HeatmapShade,
} from "@/lib/genes/heatmap-layout"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import type { CountUnit } from "@/lib/genes/view"
import { EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import type { HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"

export interface CanvasTheme {
  primary: string
  muted: string
  foreground: string
  mutedForeground: string
  bar: string
}

/**
 * Resolve a CSS color (oklch / hsl / space-separated RGB) for canvas fillStyle.
 * Wrapping oklch tokens in `rgb(...)` is invalid and paints black.
 */
export function cssColor(raw: string, fallback: string, alpha?: number): string {
  const v = raw.trim() || fallback
  const withAlpha = (solid: string): string => {
    if (alpha == null) return solid
    return `color-mix(in oklab, ${solid} ${Math.round(alpha * 100)}%, transparent)`
  }
  // Legacy shadcn space-separated channels: "37 99 235"
  if (/^[\d.]+\s+[\d.]+\s+[\d.]+$/.test(v)) {
    return alpha != null ? `rgb(${v} / ${alpha})` : `rgb(${v})`
  }
  return withAlpha(v)
}

export function readCanvasTheme(el: HTMLElement | null): CanvasTheme {
  const styles = el ? getComputedStyle(el) : null
  const primary =
    styles?.getPropertyValue("--primary").trim() || "oklch(0.58 0.13 215)"
  const muted =
    styles?.getPropertyValue("--muted").trim() || "oklch(0.96 0.01 240)"
  const foreground =
    styles?.getPropertyValue("--foreground").trim() || "oklch(0.2 0.02 240)"
  const mutedForeground =
    styles?.getPropertyValue("--muted-foreground").trim() ||
    "oklch(0.5 0.02 240)"
  return {
    primary: cssColor(primary, "oklch(0.58 0.13 215)"),
    muted: cssColor(muted, "oklch(0.96 0.01 240)"),
    foreground: cssColor(foreground, "oklch(0.2 0.02 240)", 0.9),
    mutedForeground: cssColor(mutedForeground, "oklch(0.5 0.02 240)"),
    bar: cssColor(primary, "oklch(0.58 0.13 215)", 0.85),
  }
}

export interface HitCell {
  row: number
  col: number
  nodeId: string
  gene: string
  taxonLabel: string
  k: number
  /** Matches at least one gene in the set. */
  n: number
  /** Every annotation (or species) in the clade. */
  total: number
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export interface GenesHeatmapCanvasProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  /** Clade total per row (same order as `rows`). */
  rowTotals: number[]
  layout: HeatmapLayout
  colStart: number
  colEnd: number
  offsetX: number
  shade: HeatmapShade
  unit: CountUnit
  tipRef: RefObject<HeatmapTooltipHandle | null>
}

export const GenesHeatmapCanvas = memo(function GenesHeatmapCanvas({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  layout,
  colStart,
  colEnd,
  offsetX,
  shade,
  unit,
  tipRef,
}: GenesHeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoverRef = useRef<{ row: number; col: number } | null>(null)
  const themeRef = useRef<CanvasTheme>(readCanvasTheme(null))

  const { rowH, tileH, gap, cellW, stride, radius, showCounts } = layout
  const visibleCount = Math.max(0, colEnd - colStart)
  const canvasCssW = Math.max(1, visibleCount * stride)
  const canvasCssH = Math.max(1, rows.length * rowH)
  const unitLabel = unit === "species" ? "species" : "annotations"

  const refreshTheme = useCallback(() => {
    themeRef.current = readCanvasTheme(canvasRef.current)
  }, [])

  const hitAt = useCallback(
    (localX: number, localY: number): HitCell | null => {
      if (localX < 0 || localY < 0) return null
      const col = colStart + Math.floor(localX / stride)
      const row = Math.floor(localY / rowH)
      if (col < colStart || col >= colEnd || row < 0 || row >= rows.length) {
        return null
      }
      const item = rows[row]
      const colDef = columns[col]
      if (!item || !colDef) return null
      const counts = rowCounts[row] ?? EMPTY_COUNTS
      const activeIdx = col < activeColumnCount ? col : -1
      if (activeIdx < 0) return null
      return {
        row,
        col,
        nodeId: item.node.id,
        gene: colDef.name,
        taxonLabel: item.node.label,
        k: counts.byName[activeIdx] ?? 0,
        n: counts.n,
        total: Math.max(rowTotals[row] ?? 0, counts.n),
      }
    },
    [
      activeColumnCount,
      colEnd,
      colStart,
      columns,
      rowCounts,
      rowTotals,
      rowH,
      rows,
      stride,
    ],
  )

  const paint = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = canvasCssW
    const h = canvasCssH
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const hover = hoverRef.current
    const theme = themeRef.current
    ctx.textBaseline = "middle"

    for (let ri = 0; ri < rows.length; ri++) {
      const counts = rowCounts[ri] ?? EMPTY_COUNTS
      const n = counts.n
      const total = Math.max(rowTotals[ri] ?? 0, n)
      const base = shadeBase(shade, n, total)
      const tileY = ri * rowH + gap / 2

      for (let ci = colStart; ci < colEnd; ci++) {
        const col = columns[ci]
        if (!col) continue
        const activeIdx = ci < activeColumnCount ? ci : -1
        const k = activeIdx >= 0 ? (counts.byName[activeIdx] ?? 0) : 0
        const hasValue = k > 0
        const tileX = (ci - colStart) * stride

        ctx.textAlign = "center"
        if (hasValue) {
          ctx.fillStyle = cellBackground(k, base) ?? theme.muted
        } else {
          ctx.fillStyle = theme.muted
        }
        roundRect(ctx, tileX, tileY, cellW, tileH, radius)
        ctx.fill()
        if (hasValue && showCounts) {
          ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif"
          ctx.fillStyle = cellTextIsDark(k, base)
            ? theme.foreground
            : "rgba(255, 255, 255, 0.95)"
          ctx.fillText(k.toLocaleString(), tileX + cellW / 2, tileY + tileH / 2)
        }

        if (hover && hover.row === ri && hover.col === ci && hasValue) {
          ctx.strokeStyle = theme.primary
          ctx.lineWidth = 2
          roundRect(ctx, tileX, tileY, cellW, tileH, radius)
          ctx.stroke()
        }
      }
    }
  }, [
    activeColumnCount,
    canvasCssH,
    canvasCssW,
    cellW,
    colEnd,
    colStart,
    columns,
    gap,
    radius,
    rowCounts,
    rowH,
    rowTotals,
    rows,
    shade,
    showCounts,
    stride,
    tileH,
  ])

  useLayoutEffect(() => {
    refreshTheme()
    paint()
  }, [paint, refreshTheme])

  useLayoutEffect(() => {
    refreshTheme()
    const root = document.documentElement
    const mo = new MutationObserver(() => {
      refreshTheme()
      paint()
    })
    mo.observe(root, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    })
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onScheme = () => {
      refreshTheme()
      paint()
    }
    mq.addEventListener("change", onScheme)
    return () => {
      mo.disconnect()
      mq.removeEventListener("change", onScheme)
    }
  }, [refreshTheme, paint])

  const showTipForHit = useCallback(
    (hit: HitCell, clientX: number, clientY: number) => {
      const parts: string[] = [
        `${hit.k.toLocaleString()} of ${hit.total.toLocaleString()} ${unitLabel} in the clade (${formatShare(hit.k, hit.total)})`,
      ]
      if (hit.n !== hit.k) {
        parts.push(
          `${hit.n.toLocaleString()} (${formatShare(hit.n, hit.total)}) match at least one gene`,
        )
      }
      tipRef.current?.show({
        x: clientX,
        y: clientY,
        primary: `${hit.taxonLabel} / ${hit.gene}`,
        secondary: parts.join(" · "),
      })
    },
    [tipRef, unitLabel],
  )

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "touch") return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const localX = e.clientX - rect.left
      const localY = e.clientY - rect.top
      const hit = hitAt(localX, localY)
      const nextHover = hit ? { row: hit.row, col: hit.col } : null
      const prev = hoverRef.current
      if (prev?.row !== nextHover?.row || prev?.col !== nextHover?.col) {
        hoverRef.current = nextHover
        paint()
      }
      if (hit && hit.k > 0) {
        showTipForHit(hit, e.clientX, e.clientY)
        canvas.style.cursor = "pointer"
      } else {
        tipRef.current?.hide()
        canvas.style.cursor = "default"
      }
    },
    [hitAt, paint, showTipForHit, tipRef],
  )

  const onPointerLeave = useCallback(() => {
    hoverRef.current = null
    tipRef.current?.hide()
    paint()
    if (canvasRef.current) canvasRef.current.style.cursor = "default"
  }, [paint, tipRef])

  // Screen-reader summary for the matrix.
  const ariaLabel = useMemo(() => {
    const parts: string[] = []
    for (let ri = 0; ri < Math.min(rows.length, 3); ri++) {
      const item = rows[ri]!
      for (let ci = colStart; ci < Math.min(colEnd, colStart + 3); ci++) {
        const col = columns[ci]
        if (!col) continue
        const counts = rowCounts[ri] ?? EMPTY_COUNTS
        const activeIdx = ci < activeColumnCount ? ci : -1
        const k = activeIdx >= 0 ? (counts.byName[activeIdx] ?? 0) : 0
        if (counts.n > 0 && k > 0) {
          const total = Math.max(rowTotals[ri] ?? 0, counts.n)
          parts.push(cellTooltip(item.node.label, col.name, k, total, unit))
        }
      }
    }
    return parts.length
      ? `Gene matrix. Examples: ${parts.slice(0, 3).join("; ")}`
      : "Gene distribution matrix"
  }, [
    activeColumnCount,
    colEnd,
    colStart,
    columns,
    rowCounts,
    rowTotals,
    rows,
    unit,
  ])

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={ariaLabel}
      width={canvasCssW}
      height={canvasCssH}
      className="block"
      style={{
        width: canvasCssW,
        height: canvasCssH,
        marginLeft: offsetX,
      }}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    />
  )
})
