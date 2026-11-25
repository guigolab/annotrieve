"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import { X } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import type { DistributionPointRow } from "@/lib/api/xrefs-types"
import {
  formatBp,
  hash01,
  logPosition,
  logTicks,
  pointsAxis,
} from "@/lib/genes/lengths"
import { useGenePoints } from "@/lib/hooks/use-gene-points"

interface GenesPointsPanelProps {
  gene: string
  cladeId: string
  cladeLabel: string
  onClose: () => void
}

const H = 132
const PAD_X = 14
const AXIS_H = 20

/**
 * The exact numbers behind one grid cell: every annotation of the clade that has the gene, one
 * dot each on a log length axis (a ring when it has several copies, which then show their mean).
 */
export function GenesPointsPanel({ gene, cladeId, cladeLabel, onClose }: GenesPointsPanelProps) {
  const { rows, summary, nAnnotations, loading, errorMessage, refetch } = useGenePoints(
    Number(cladeId),
    gene,
  )
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<DistributionPointRow | null>(null)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const axis = useMemo(() => (summary ? pointsAxis(summary) : null), [summary])
  const layout = useMemo(() => {
    if (!axis || width <= 0) return []
    const w = width - PAD_X * 2
    const plotH = H - AXIS_H - 12
    return rows.map((r) => ({
      row: r,
      x: PAD_X + logPosition(r[2], axis.lo, axis.hi) * w,
      y: 8 + hash01(r[0]) * plotH,
    }))
  }, [rows, axis, width])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !axis || width <= 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(H * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, H)
    const style = getComputedStyle(canvas)
    const ink = style.color
    const muted = style.getPropertyValue("--muted-foreground") || "#888"
    const border = style.getPropertyValue("--border") || "#444"
    const baseY = H - AXIS_H
    const w = width - PAD_X * 2
    ctx.font = "10px sans-serif"
    ctx.textAlign = "center"
    ctx.strokeStyle = border
    ctx.fillStyle = muted
    ctx.beginPath()
    ctx.moveTo(PAD_X, baseY)
    ctx.lineTo(PAD_X + w, baseY)
    ctx.stroke()
    for (const t of logTicks(axis.lo, axis.hi)) {
      const x = PAD_X + logPosition(t, axis.lo, axis.hi) * w
      ctx.beginPath()
      ctx.moveTo(x, baseY)
      ctx.lineTo(x, baseY + 4)
      ctx.stroke()
      ctx.fillText(formatBp(t), x, baseY + 15)
    }
    if (summary) {
      const mx = PAD_X + logPosition(summary.median, axis.lo, axis.hi) * w
      ctx.setLineDash([3, 3])
      ctx.strokeStyle = muted
      ctx.beginPath()
      ctx.moveTo(mx, 2)
      ctx.lineTo(mx, baseY)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.strokeStyle = ink
    ctx.fillStyle = ink
    for (const p of layout) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2)
      if (p.row[3] > 1) {
        ctx.globalAlpha = 0.9
        ctx.stroke()
      } else {
        ctx.globalAlpha = rows.length > 400 ? 0.35 : 0.7
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }, [axis, layout, width, summary, rows.length])

  const onMove = useCallback(
    (e: PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      let best: DistributionPointRow | null = null
      let bestD = 10 * 10
      for (const p of layout) {
        const d = (p.x - x) ** 2 + (p.y - y) ** 2
        if (d < bestD) {
          bestD = d
          best = p.row
        }
      }
      setHover(best)
    },
    [layout],
  )

  return (
    <section
      aria-label={`${gene} in ${cladeLabel}`}
      className="shrink-0 rounded-md border border-border bg-card px-3 py-2"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-medium">
            <span className="font-mono uppercase">{gene}</span> in {cladeLabel}
          </h3>
          <p className="text-xs text-muted-foreground">
            {loading
              ? "Loading every annotation…"
              : summary
                ? `${summary.n.toLocaleString()}${nAnnotations ? ` of ${nAnnotations.toLocaleString()}` : ""} annotations · median ${formatBp(summary.median)} · ${formatBp(summary.min)} – ${formatBp(summary.max)}${summary.nMulti ? ` · ${summary.nMulti.toLocaleString()} with several copies (rings, mean length)` : ""}`
                : "No annotation of this clade has this gene."}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {errorMessage ? <GenesErrorAlert message={errorMessage} onRetry={() => void refetch()} /> : null}
      <div ref={wrapRef} className="relative mt-1 w-full" style={{ height: summary ? H : 0 }}>
        {summary ? (
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${summary.n} annotations of ${gene} in ${cladeLabel}, lengths from ${formatBp(summary.min)} to ${formatBp(summary.max)}`}
            className="block text-primary"
            style={{ width, height: H }}
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        ) : null}
      </div>
      <p className="h-4 truncate font-mono text-[11px] text-muted-foreground">
        {hover
          ? `${hover[0]} · taxid ${hover[1]} · ${formatBp(hover[2])}${hover[3] > 1 ? ` (mean of ${hover[3]} copies)` : ""}`
          : summary
            ? "Hover a dot to see its annotation."
            : ""}
      </p>
    </section>
  )
}
