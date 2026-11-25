"use client"

import { memo, useCallback, useLayoutEffect, useMemo, useRef, type PointerEvent, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"

import {
  readCanvasTheme,
  type CanvasTheme,
} from "@/components/genes/genes-heatmap-canvas"
import { cellBackground, cellTextIsDark, cellTooltip, type NodeNameCounts } from "@/lib/genes/heatmap"
import type { FlatHitTreeRow } from "@/lib/genes/tree"
import type { CountUnit } from "@/lib/genes/view"
import { ROW_H, TILE_H, GAP, EMPTY_COUNTS } from "@/components/genes/genes-heatmap-constants"

import type { HeatmapTooltipHandle } from "@/components/genes-flow/flow-heatmap-parts"

interface HitCell {
  row: number
  col: number
  nodeId: string
  gene: string
  taxonLabel: string
  k: number
  n: number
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

export interface FlowHeatmapCanvasProps {
  columns: HeatmapNameColumn[]
  activeColumnCount: number
  rows: FlatHitTreeRow[]
  rowCounts: NodeNameCounts[]
  cellW: number
  stride: number
  colStart: number
  colEnd: number
  offsetX: number
  showCounts: boolean
  singleGeneBars: boolean
  maxK: number
  unit: CountUnit
  tipRef: RefObject<HeatmapTooltipHandle | null>
}

export const FlowHeatmapCanvas = memo(function FlowHeatmapCanvas({
  columns,
  activeColumnCount,
  rows,
  rowCounts,
  cellW,
  stride,
  colStart,
  colEnd,
  offsetX,
  showCounts,
  singleGeneBars,
  maxK,
  unit,
  tipRef,
}: FlowHeatmapCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hoverRef = useRef<{ row: number; col: number } | null>(null)
  const themeRef = useRef<CanvasTheme>(readCanvasTheme(null))

  const visibleCount = Math.max(0, colEnd - colStart)
  const canvasCssW = Math.max(1, visibleCount * stride)
  const canvasCssH = Math.max(1, rows.length * ROW_H)
  const tileW = Math.max(cellW - GAP * 2, 20)

  const refreshTheme = useCallback(() => {
    themeRef.current = readCanvasTheme(canvasRef.current)
  }, [])

  const hitAt = useCallback(
    (localX: number, localY: number): HitCell | null => {
      if (localX < 0 || localY < 0) return null
      const col = colStart + Math.floor(localX / stride)
      const row = Math.floor(localY / ROW_H)
      if (col < colStart || col >= colEnd || row < 0 || row >= rows.length) {
        return null
      }
      const item = rows[row]
      const colDef = columns[col]
      if (!item || !colDef) return null
      const counts = rowCounts[row] ?? EMPTY_COUNTS
      const n = counts.n
      const activeIdx = col < activeColumnCount ? col : -1
      if (activeIdx < 0) return null
      const k = counts.byName[activeIdx] ?? 0
      return {
        row,
        col,
        nodeId: item.node.id,
        gene: colDef.name,
        taxonLabel: item.node.label,
        k,
        n,
      }
    },
    [activeColumnCount, colEnd, colStart, columns, rowCounts, rows, stride],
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
    if (showCounts) {
      ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif"
    }
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"

    for (let ri = 0; ri < rows.length; ri++) {
      const counts = rowCounts[ri] ?? EMPTY_COUNTS
      const n = counts.n
      const y0 = ri * ROW_H
      const tileY = y0 + (ROW_H - TILE_H) / 2

      for (let ci = colStart; ci < colEnd; ci++) {
        const col = columns[ci]
        if (!col) continue
        const activeIdx = ci < activeColumnCount ? ci : -1
        const k = activeIdx >= 0 ? (counts.byName[activeIdx] ?? 0) : 0
        const hasValue = k > 0
        const localCol = ci - colStart
        const cellX = localCol * stride
        const tileX = cellX + (cellW - tileW) / 2

        if (hasValue) {
          if (singleGeneBars) {
            const barFrac = maxK > 0 ? Math.min(1, k / maxK) : 0
            const barW = Math.max(barFrac * tileW, tileW * 0.04)
            ctx.fillStyle = theme.bar
            roundRect(ctx, tileX, tileY + 4, barW, TILE_H - 8, 6)
            ctx.fill()
            if (showCounts) {
              ctx.fillStyle = theme.foreground
              ctx.fillText(k.toLocaleString(), tileX + tileW / 2, tileY + TILE_H / 2)
            }
          } else {
            const bg = cellBackground(k, n) ?? theme.muted
            ctx.fillStyle = bg
            roundRect(ctx, tileX, tileY, tileW, TILE_H, 6)
            ctx.fill()
            if (showCounts) {
              ctx.fillStyle = cellTextIsDark(k, n)
                ? theme.foreground
                : "rgba(255, 255, 255, 0.95)"
              ctx.fillText(k.toLocaleString(), tileX + tileW / 2, tileY + TILE_H / 2)
            }
          }
        }

        if (hover && hover.row === ri && hover.col === ci && hasValue) {
          ctx.strokeStyle = theme.primary
          ctx.lineWidth = 2
          if (singleGeneBars) {
            roundRect(ctx, tileX, tileY + 4, tileW, TILE_H - 8, 6)
          } else {
            roundRect(ctx, tileX, tileY, tileW, TILE_H, 6)
          }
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
    maxK,
    rowCounts,
    rows,
    showCounts,
    singleGeneBars,
    stride,
    tileW,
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
      const unitLabel = unit === "species" ? "species" : "annotations"
      const pct = hit.n > 0 ? Math.round((hit.k / hit.n) * 100) : 0
      tipRef.current?.show({
        x: clientX,
        y: clientY,
        primary: `${hit.taxonLabel} / ${hit.gene}: ${hit.k.toLocaleString()} ${unitLabel}`,
        secondary:
          hit.n > 0
            ? `${hit.k.toLocaleString()} of ${hit.n.toLocaleString()} (${pct}%)`
            : undefined,
      })
    },
    [tipRef, unit],
  )

  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "touch") return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const hit = hitAt(e.clientX - rect.left, e.clientY - rect.top)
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
          parts.push(cellTooltip(item.node.label, col.name, k, counts.n, unit))
        }
      }
    }
    return parts.length
      ? `Gene matrix. Examples: ${parts.slice(0, 3).join("; ")}`
      : "Gene distribution matrix"
  }, [activeColumnCount, colEnd, colStart, columns, rowCounts, rows, unit])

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
