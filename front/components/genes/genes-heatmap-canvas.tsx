"use client"

import { memo, useCallback, useLayoutEffect, useMemo, useRef, type FocusEvent,
  type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"

import { describeTile, type CladeCounts, type Described } from "@/lib/genes/clade-counts"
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
  /** Annotations (or species) that have the name only as an alias. */
  alias: number
  /** Matches at least one gene in the set. */
  n: number
  /** No annotation of the clade carries gene names. */
  unsearchable?: boolean
  /** The tile's denominator: the clade's annotations (or species) with gene names. */
  total: number
  /** The clade's sizes (catalogue and gene index), for the tooltip. */
  counts: CladeCounts | null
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
  /** Denominator per row (same order as `rows`). */
  rowTotals: number[]
  /** Rows whose clade has no annotation with gene names: drawn hatched. */
  unsearchable?: boolean[] | null
  /** Per row: the clade's sizes, for the tooltip. */
  cladeCounts?: (CladeCounts | null)[] | null
  layout: HeatmapLayout
  colStart: number
  colEnd: number
  offsetX: number
  shade: HeatmapShade
  unit: CountUnit
  tipRef: RefObject<HeatmapTooltipHandle | null>
  /** The tile the list is filtered by: outlined. */
  selectedCell?: { taxid: string; gene: string } | null
  /** A tile with a match (symbol or alias) was clicked or activated with Enter. */
  onOpenCell?: (hit: HitCell) => void
  /** Keyboard focus moved to a tile: scroll it into view and announce it. */
  onFocusCell?: (hit: HitCell | null) => void
}

/** Plain-language tile summary, shared by the tooltip and the screen-reader announcement. */
export function describeHit(hit: HitCell, unit: CountUnit): Described {
  return describeTile({
    clade: hit.taxonLabel,
    gene: hit.gene,
    found: hit.k,
    alias: hit.alias,
    base: hit.total,
    counts: hit.unsearchable && !hit.counts ? { catalogue: 0, indexed: null, named: 0 } : hit.counts,
    unit,
  })
}

export const GenesHeatmapCanvas = memo(function GenesHeatmapCanvas({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  rowTotals,
  unsearchable = null,
  cladeCounts = null,
  layout,
  colStart,
  colEnd,
  offsetX,
  shade,
  unit,
  tipRef,
  selectedCell = null,
  onOpenCell,
  onFocusCell,
}: GenesHeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoverRef = useRef<{ row: number; col: number } | null>(null)
  const focusRef = useRef<{ row: number; col: number } | null>(null)
  const themeRef = useRef<CanvasTheme>(readCanvasTheme(null))

  const { rowH, tileH, gap, cellW, stride, radius, showCounts } = layout
  const visibleCount = Math.max(0, colEnd - colStart)
  const canvasCssW = Math.max(1, visibleCount * stride)
  const canvasCssH = Math.max(1, rows.length * rowH)

  const refreshTheme = useCallback(() => {
    themeRef.current = readCanvasTheme(canvasRef.current)
  }, [])

  const cellAt = useCallback(
    (row: number, col: number): HitCell | null => {
      if (row < 0 || row >= rows.length || col < 0 || col >= activeColumnCount) return null
      const item = rows[row]
      const colDef = columns[col]
      if (!item || !colDef) return null
      const counts = rowCounts[row] ?? EMPTY_COUNTS
      return {
        row,
        col,
        nodeId: item.node.id,
        gene: colDef.name,
        taxonLabel: item.node.label,
        k: counts.byName[col] ?? 0,
        alias: counts.aliasByName?.[col] ?? 0,
        n: counts.n,
        total: Math.max(rowTotals[row] ?? 0, counts.n),
        unsearchable: unsearchable?.[row] ?? false,
        counts: cladeCounts?.[row] ?? null,
      }
    },
    [activeColumnCount, cladeCounts, columns, rowCounts, rowTotals, rows, unsearchable],
  )

  const hitAt = useCallback(
    (localX: number, localY: number): HitCell | null => {
      if (localX < 0 || localY < 0) return null
      const col = colStart + Math.floor(localX / stride)
      const row = Math.floor(localY / rowH)
      if (col < colStart || col >= colEnd) return null
      return cellAt(row, col)
    },
    [cellAt, colEnd, colStart, rowH, stride],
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
    const focus = focusRef.current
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
        const alias = activeIdx >= 0 ? (counts.aliasByName?.[activeIdx] ?? 0) : 0
        const hasValue = k > 0
        const tileX = (ci - colStart) * stride

        ctx.textAlign = "center"
        if (unsearchable?.[ri] && !hasValue && alias === 0) {
          // ▨ no gene names in this clade's GFFs: hatched, nothing can be found or missed.
          ctx.save()
          roundRect(ctx, tileX, tileY, cellW, tileH, radius)
          ctx.clip()
          ctx.strokeStyle = theme.mutedForeground
          ctx.globalAlpha = 0.35
          ctx.lineWidth = 1
          for (let d = -tileH; d < cellW; d += 5) {
            ctx.beginPath()
            ctx.moveTo(tileX + d, tileY + tileH)
            ctx.lineTo(tileX + d + tileH, tileY)
            ctx.stroke()
          }
          ctx.restore()
        } else if (hasValue) {
          // ■ found by symbol: filled, shade = share of the clade.
          ctx.fillStyle = cellBackground(k, base) ?? theme.muted
          roundRect(ctx, tileX, tileY, cellW, tileH, radius)
          ctx.fill()
        } else if (alias > 0) {
          // ▢ alias only: hollow, a 2 px outline.
          ctx.strokeStyle = theme.primary
          ctx.lineWidth = 2
          roundRect(ctx, tileX + 1, tileY + 1, cellW - 2, tileH - 2, radius)
          ctx.stroke()
        } else {
          // · not found: a faint dot, no tile.
          ctx.fillStyle = theme.mutedForeground
          ctx.globalAlpha = 0.45
          ctx.beginPath()
          ctx.arc(tileX + cellW / 2, tileY + tileH / 2, 1.75, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 1
        }
        if (hasValue && showCounts) {
          ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif"
          ctx.fillStyle = cellTextIsDark(k, base)
            ? theme.foreground
            : "rgba(255, 255, 255, 0.95)"
          ctx.fillText(
            formatShare(k, base),
            tileX + cellW / 2,
            tileY + tileH / 2,
          )
        }

        const isHover = hover && hover.row === ri && hover.col === ci && (hasValue || alias > 0)
        const isFocus = focus && focus.row === ri && focus.col === ci
        if (isHover || isFocus) {
          ctx.strokeStyle = isFocus ? theme.foreground : theme.primary
          ctx.lineWidth = 2
          roundRect(ctx, tileX - 1, tileY - 1, cellW + 2, tileH + 2, radius + 1)
          ctx.stroke()
        }
        if (selectedCell && rows[ri]!.node.id === selectedCell.taxid && col.name.toLowerCase() === selectedCell.gene.toLowerCase()) {
          // Drawn inside the tile, so the first column and row are not clipped.
          ctx.strokeStyle = theme.foreground
          ctx.lineWidth = 2
          roundRect(ctx, tileX + 1, tileY + 1, cellW - 2, tileH - 2, radius)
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
    selectedCell,
    shade,
    unsearchable,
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
      const tip = describeHit(hit, unit)
      tipRef.current?.show({ x: clientX, y: clientY, ...tip })
    },
    [tipRef, unit],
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
      if (hit) {
        showTipForHit(hit, e.clientX, e.clientY)
        canvas.style.cursor = hit.k > 0 || hit.alias > 0 ? "pointer" : "default"
      } else {
        tipRef.current?.hide()
        canvas.style.cursor = "default"
      }
    },
    [hitAt, paint, showTipForHit, tipRef],
  )

  const onClick = useCallback(
    (e: MouseEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current
      if (!canvas || !onOpenCell) return
      const rect = canvas.getBoundingClientRect()
      const hit = hitAt(e.clientX - rect.left, e.clientY - rect.top)
      if (hit && (hit.k > 0 || hit.alias > 0)) onOpenCell(hit)
    },
    [hitAt, onOpenCell],
  )

  const moveFocus = useCallback(
    (row: number, col: number) => {
      const r = Math.max(0, Math.min(rows.length - 1, row))
      const c = Math.max(0, Math.min(activeColumnCount - 1, col))
      focusRef.current = { row: r, col: c }
      paint()
      onFocusCell?.(cellAt(r, c))
    },
    [activeColumnCount, cellAt, onFocusCell, paint, rows.length],
  )

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLCanvasElement>) => {
      const at = focusRef.current ?? { row: 0, col: colStart }
      const step: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      }
      if (step[e.key]) {
        e.preventDefault()
        const [dr, dc] = step[e.key]!
        moveFocus(at.row + dr, at.col + dc)
        return
      }
      if (e.key === "Home") {
        e.preventDefault()
        moveFocus(at.row, 0)
      } else if (e.key === "End") {
        e.preventDefault()
        moveFocus(at.row, activeColumnCount - 1)
      } else if (e.key === "Enter" || e.key === " ") {
        const hit = cellAt(at.row, at.col)
        if (hit && (hit.k > 0 || hit.alias > 0)) {
          e.preventDefault()
          onOpenCell?.(hit)
        }
      }
    },
    [activeColumnCount, cellAt, colStart, moveFocus, onOpenCell],
  )

  const onFocus = useCallback((e: FocusEvent<HTMLCanvasElement>) => {
    // Keyboard only: picking a tile scrolls to it, and on a click that would move the clicked one away.
    if (!e.currentTarget.matches(":focus-visible")) return
    if (!focusRef.current) moveFocus(0, colStart)
    else onFocusCell?.(cellAt(focusRef.current.row, focusRef.current.col))
  }, [cellAt, colStart, moveFocus, onFocusCell])

  const onBlur = useCallback(() => {
    focusRef.current = null
    paint()
    onFocusCell?.(null)
  }, [onFocusCell, paint])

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
      role="application"
      aria-roledescription="gene matrix"
      aria-label={`${ariaLabel}. Use the arrow keys to move between tiles and Enter to list the annotations behind one.`}
      tabIndex={0}
      width={canvasCssW}
      height={canvasCssH}
      className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{
        width: canvasCssW,
        height: canvasCssH,
        marginLeft: offsetX,
      }}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
    />
  )
})
