"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"

import { ChevronRight } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import type { DistributionPointRow } from "@/lib/api/xrefs-types"
import {
  countInRange,
  findOutlier,
  sharedDotsAxis,
  type DotsRow,
} from "@/lib/genes/gene-dots"
import { formatBp, hash01, logPosition, logTicks } from "@/lib/genes/lengths"
import { useGenePointsByClade } from "@/lib/hooks/use-gene-points-by-clade"
import { cn } from "@/lib/utils"

const ROW_H = 56
const AXIS_H = 30
const LABEL_W = 270
const RANGE_W = 64
const PAD_X = 10
const AMBER = "#f5a524"

export interface DotsClade {
  id: string
  label: string
  rank: string | null
  depth: number
  hasKids: boolean
  open: boolean
  /** Annotations of the clade in scope (0 until the summary arrives). */
  total: number
  /** The clade has at least one annotation with the gene; only these fetch their dots. */
  present: boolean
}

interface GenesGeneDotsProps {
  gene: string
  clades: DotsClade[]
  onToggleExpand: (id: string) => void
  remaining?: number
  onLoadMore?: () => void
  className?: string
}

/**
 * One gene, one row per clade, one dot per annotation on a shared log length axis. The bar next
 * to the clade is the share of its annotations that have the gene. Amber dots have two or more
 * copies (their mean length). Drag across the plot to pick a length range and see how many
 * annotations of each clade fall in it.
 */
export function GenesGeneDots({ gene, clades, onToggleExpand, remaining = 0, onLoadMore, className }: GenesGeneDotsProps) {
  const fetched = useMemo(() => clades.filter((c) => c.present), [clades])
  const { items, loading, errorMessage } = useGenePointsByClade(gene, fetched)
  const rows: DotsRow[] = useMemo(() => {
    const byId = new Map(items.map((i) => [i.id, i.data]))
    return clades.map((c) => {
      const data = byId.get(c.id)
      return {
        id: c.id,
        label: c.label,
        total: data?.n_annotations ?? c.total,
        points: data?.rows ?? [],
      }
    })
  }, [clades, items])
  const axis = useMemo(() => sharedDotsAxis(rows), [rows])
  const outlier = useMemo(() => findOutlier(rows), [rows])

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [width, setWidth] = useState(0)
  const [brush, setBrush] = useState<{ lo: number; hi: number } | null>(null)
  const dragRef = useRef<{ x0: number } | null>(null)
  const [hover, setHover] = useState<{ row: DotsRow; p: DistributionPointRow } | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const plotW = Math.max(0, width - PAD_X * 2)
  const height = rows.length * ROW_H + AXIS_H
  const xOf = useCallback(
    (len: number) => (axis ? PAD_X + logPosition(len, axis.lo, axis.hi) * plotW : 0),
    [axis, plotW],
  )
  const lenOf = useCallback(
    (x: number) =>
      axis
        ? 10 ** (Math.log10(axis.lo) + ((x - PAD_X) / Math.max(1, plotW)) * (Math.log10(axis.hi) - Math.log10(axis.lo)))
        : 0,
    [axis, plotW],
  )

  const dots = useMemo(
    () =>
      rows.flatMap((r, ri) =>
        r.points.map((p) => ({ row: r, p, x: xOf(p[2]), y: ri * ROW_H + 8 + hash01(p[0]) * (ROW_H - 16) })),
      ),
    [rows, xOf],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !axis || width <= 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const style = getComputedStyle(canvas)
    const ink = style.color
    const muted = style.getPropertyValue("--muted-foreground") || "#888"
    const border = style.getPropertyValue("--border") || "#444"
    const plotBottom = rows.length * ROW_H

    if (brush) {
      const x0 = xOf(brush.lo)
      const x1 = xOf(brush.hi)
      ctx.fillStyle = AMBER
      ctx.globalAlpha = 0.16
      ctx.fillRect(x0, 0, x1 - x0, plotBottom)
      ctx.globalAlpha = 1
      ctx.strokeStyle = AMBER
      ctx.lineWidth = 1.3
      ctx.strokeRect(x0 + 0.5, 0.5, x1 - x0, plotBottom - 1)
      ctx.lineWidth = 1
    }

    ctx.strokeStyle = border
    for (let i = 1; i <= rows.length; i++) {
      ctx.beginPath()
      ctx.moveTo(0, i * ROW_H - 0.5)
      ctx.lineTo(width, i * ROW_H - 0.5)
      ctx.stroke()
    }

    const dense = dots.length > 1500
    for (const copies of [false, true]) {
      ctx.fillStyle = copies ? AMBER : ink
      ctx.globalAlpha = dense ? 0.4 : 0.75
      for (const d of dots) {
        if (d.p[3] > 1 !== copies) continue
        ctx.beginPath()
        ctx.arc(d.x, d.y, 2.8, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1

    if (outlier) {
      const ri = rows.findIndex((r) => r.id === outlier.rowId)
      const x = xOf(outlier.point[2])
      const y = ri * ROW_H + 8 + hash01(outlier.point[0]) * (ROW_H - 16)
      ctx.strokeStyle = ink
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(x, y, 5, 0, Math.PI * 2)
      ctx.stroke()
      ctx.lineWidth = 1
      ctx.fillStyle = muted
      ctx.font = "11px sans-serif"
      ctx.textAlign = x > width / 2 ? "right" : "left"
      ctx.fillText(`${outlier.point[0].slice(0, 8)} · ${formatBp(outlier.point[2])} (outlier)`, x > width / 2 ? x - 8 : x + 8, Math.max(12, y - 8))
    }

    ctx.strokeStyle = muted
    ctx.fillStyle = muted
    ctx.font = "11px sans-serif"
    ctx.textAlign = "center"
    ctx.beginPath()
    ctx.moveTo(PAD_X, plotBottom + 4)
    ctx.lineTo(PAD_X + plotW, plotBottom + 4)
    ctx.stroke()
    for (const t of logTicks(axis.lo, axis.hi)) {
      const x = xOf(t)
      ctx.beginPath()
      ctx.moveTo(x, plotBottom + 4)
      ctx.lineTo(x, plotBottom + 9)
      ctx.stroke()
      ctx.fillText(formatBp(t), x, plotBottom + 22)
    }
  }, [axis, width, height, rows, dots, brush, outlier, xOf, plotW])

  const localX = (e: PointerEvent<HTMLCanvasElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!axis) return
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x0: localX(e) }
  }
  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const x = localX(e)
    const drag = dragRef.current
    if (drag && Math.abs(x - drag.x0) > 3) {
      const a = lenOf(Math.min(drag.x0, x))
      const b = lenOf(Math.max(drag.x0, x))
      setBrush({ lo: a, hi: b })
      setHover(null)
      return
    }
    if (drag) return
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
    let best: (typeof dots)[number] | null = null
    let bestD = 100
    for (const d of dots) {
      const dd = (d.x - x) ** 2 + (d.y - y) ** 2
      if (dd < bestD) {
        bestD = dd
        best = d
      }
    }
    setHover(best ? { row: best.row, p: best.p } : null)
  }
  const onUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    if (drag && Math.abs(localX(e) - drag.x0) <= 3) setBrush(null)
  }

  const brushedTotal = brush ? rows.reduce((s, r) => s + countInRange(r.points, brush.lo, brush.hi), 0) : 0
  const noData = !loading && rows.every((r) => r.points.length === 0)

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col overflow-auto", className)}>
      {errorMessage ? <GenesErrorAlert message={errorMessage} /> : null}
      {noData ? (
        <p className="p-4 text-sm text-muted-foreground">No annotation of these clades has {gene}.</p>
      ) : (
        <div className="flex min-w-[560px] items-start">
          <div className="shrink-0" style={{ width: LABEL_W }}>
            {rows.map((r, i) => {
              const c = clades[i]!
              const n = r.points.length
              const share = r.total > 0 ? Math.min(1, n / r.total) : 0
              return (
                <div key={r.id} className="flex items-center gap-1.5 border-b border-border/40 pr-2" style={{ height: ROW_H, paddingLeft: c.depth * 12 + 4 }}>
                  {c.hasKids ? (
                    <button
                      type="button"
                      aria-expanded={c.open}
                      aria-label={c.open ? `Collapse ${r.label}` : `Expand ${r.label}`}
                      onClick={() => onToggleExpand(c.id)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                    >
                      <ChevronRight className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", c.open && "rotate-90")} />
                    </button>
                  ) : (
                    <span className="w-6 shrink-0" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="truncate text-sm font-medium">{r.label}</div>
                    <div className="text-xs tabular-nums text-muted-foreground">
                      {n.toLocaleString()} / {r.total ? r.total.toLocaleString() : "…"}
                    </div>
                  </div>
                  <div
                    className="h-2.5 w-14 shrink-0 overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={`${Math.round(share * 100)}% of the clade's annotations have ${gene}`}
                    data-tip-primary={`${Math.round(share * 100)}% of ${r.label} annotations have ${gene}`}
                  >
                    <div className="h-full rounded-full bg-primary/85" style={{ width: `${share * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
          <div ref={wrapRef} className="min-w-0 flex-1" style={{ height }}>
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Length of ${gene} for each annotation, one row per clade`}
              className="block cursor-crosshair touch-none text-primary"
              style={{ width, height }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerLeave={() => setHover(null)}
            />
          </div>
          <div className="shrink-0 text-right text-xs tabular-nums text-amber-600 dark:text-amber-400" style={{ width: RANGE_W }}>
            {brush
              ? rows.map((r) => (
                  <div key={r.id} className="flex items-center justify-end" style={{ height: ROW_H }}>
                    {countInRange(r.points, brush.lo, brush.hi).toLocaleString()}
                  </div>
                ))
              : null}
          </div>
        </div>
      )}
      {remaining > 0 && onLoadMore ? (
        <div className="p-3">
          <button type="button" className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted" onClick={onLoadMore}>
            Show {Math.min(remaining, 50)} more of {remaining.toLocaleString()}
          </button>
        </div>
      ) : null}
      <div className="space-y-1 px-1 pt-2 text-xs text-muted-foreground">
        <p className="h-4 truncate font-mono text-[11px]">
          {hover
            ? `${hover.p[0]} · ${hover.row.label} · taxid ${hover.p[1]} · ${formatBp(hover.p[2])}${hover.p[3] > 1 ? ` (mean of ${hover.p[3]} copies)` : ""}`
            : ""}
        </p>
        <p className="min-h-4 text-amber-600 dark:text-amber-400">
          {brush
            ? `Selected ${formatBp(brush.lo)} – ${formatBp(brush.hi)} · ${brushedTotal.toLocaleString()} annotations (count per clade on the right). Click the plot to clear.`
            : ""}
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>One dot = one annotation of the clade that has {gene}. Bar = share of the clade&apos;s annotations that contain it. Drag across the plot to select a length range.</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-primary" />one copy</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />two or more copies</span>
        </p>
      </div>
    </div>
  )
}
