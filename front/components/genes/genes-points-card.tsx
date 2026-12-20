"use client"

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react"
import { List, X } from "lucide-react"

import { GenesErrorAlert } from "@/components/genes/genes-error-alert"
import type { LengthRange } from "@/components/genes/genes-annotations-toolbar"
import { HeatmapFloatingTooltip, type HeatmapTooltipHandle } from "@/components/genes/genes-heatmap-parts"
import { Button } from "@/components/ui/button"
import type { GenesHitsAdapter } from "@/lib/genes/adapter"
import { axisTicks, formatBp, logPosition } from "@/lib/genes/lengths"
import { countInRange, hash01, pointsAxis, pointsSummary, sourceOf, type CardPoint } from "@/lib/genes/points"
import { SOURCE_DEFS } from "@/lib/genes/ui"
import { useCellPoints } from "@/lib/hooks/use-cell-points"
import { usePhone } from "@/lib/hooks/use-media-query"
import { cn } from "@/lib/utils"

/** What a click on a tile opened. */
export interface PointsTarget {
  /** A clade's taxid, or "all" for the "All clades" row. */
  cladeId: string
  cladeLabel: string
  gene: string
  /** Taxids to ask the points API for (the clade, or the scope's include taxa). */
  taxids: number[]
}

interface GenesPointsCardProps {
  target: PointsTarget
  adapter: GenesHitsAdapter | null
  onClose: () => void
  /** List the tile's annotations in Annotations, optionally only those in a length range. */
  onList: (range: LengthRange | null) => void
  /** The card's height, so the matrix above can leave room to scroll its last rows into view. */
  onHeight?: (px: number) => void
}

const PAD_X = 16
const AXIS_H = 22
/** A dot is hit within this many pixels. */
const HIT_PX = 6
/** A press that moves less than this is a tap, not a range drag. */
const DRAG_PX = 5

function dateOf(iso: string | null): string | null {
  return iso ? iso.slice(0, 10) : null
}

function describePoint(p: CardPoint, gene: string) {
  const assembly = [p.assemblyName, p.accession ? `(${p.accession})` : null].filter(Boolean).join(" ")
  const released = dateOf(p.releaseDate)
  return {
    primary: p.organism,
    secondary: [
      assembly || null,
      [sourceOf(p.source).label, released ? `released ${released}` : null].filter(Boolean).join(" · "),
      `${gene} ${formatBp(p.length)}${p.copies > 1 ? ` · mean of ${p.copies} copies` : ""}`,
    ]
      .filter(Boolean)
      .join("\n"),
  }
}

/**
 * The points card: every annotation behind a tile, one dot each on a log length axis,
 * coloured by source (a ring when the annotation has several copies, drawn at their mean). It
 * floats over the bottom of the matrix; drag across the dots to pick a length range.
 */
export function GenesPointsCard({ target, adapter, onClose, onList, onHeight }: GenesPointsCardProps) {
  const phone = usePhone()
  const { points, loading, fetching, errorMessage, refetch } = useCellPoints({
    adapter,
    gene: target.gene,
    taxids: target.taxids,
  })
  const rootRef = useRef<HTMLDivElement | null>(null)
  const plotRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const tipRef = useRef<HeatmapTooltipHandle | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [range, setRange] = useState<LengthRange | null>(null)
  const dragRef = useRef<{ x0: number; moved: boolean } | null>(null)

  // A new tile starts without a range.
  useEffect(() => setRange(null), [target.cladeId, target.gene])

  useEffect(() => {
    const el = plotRef.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = rootRef.current
    if (!el || !onHeight) return
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight))
    ro.observe(el)
    onHeight(el.offsetHeight)
    return () => {
      ro.disconnect()
      onHeight(0)
    }
  }, [onHeight])

  useEffect(() => {
    // Capture, ahead of the expanded view's own Escape: the first press closes only this card.
    // A menu, popover or dialog that is open on top keeps its Escape.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("[data-radix-popper-content-wrapper]")) return
      const dialog = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null
      if (dialog && !dialog.contains(rootRef.current)) return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [onClose])

  const summary = useMemo(() => (points ? pointsSummary(points) : null), [points])
  const axis = useMemo(() => (points ? pointsAxis(points) : null), [points])
  const plotW = Math.max(0, size.w - PAD_X * 2)
  const plotH = Math.max(0, size.h - AXIS_H - 8)
  const xOf = useCallback((v: number) => (axis ? PAD_X + logPosition(v, axis.lo, axis.hi) * plotW : 0), [axis, plotW])
  const valueAt = useCallback(
    (x: number) =>
      axis ? axis.lo * Math.pow(axis.hi / axis.lo, Math.min(1, Math.max(0, (x - PAD_X) / Math.max(1, plotW)))) : 0,
    [axis, plotW],
  )

  const layout = useMemo(
    () =>
      (points ?? []).map((p) => ({
        p,
        x: xOf(p.length),
        y: 6 + hash01(p.annotationId) * Math.max(1, plotH - 6),
      })),
    [points, xOf, plotH],
  )

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !axis || size.w <= 0 || size.h <= 0) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.w, size.h)
    const style = getComputedStyle(canvas)
    const ink = style.color
    const baseY = size.h - AXIS_H

    // Picked range
    if (range) {
      ctx.fillStyle = ink
      ctx.globalAlpha = 0.08
      ctx.fillRect(xOf(range.min), 0, Math.max(1, xOf(range.max) - xOf(range.min)), baseY)
      ctx.globalAlpha = 1
    }
    // Axis and ticks
    ctx.strokeStyle = ink
    ctx.globalAlpha = 0.25
    ctx.beginPath()
    ctx.moveTo(PAD_X, baseY + 0.5)
    ctx.lineTo(PAD_X + plotW, baseY + 0.5)
    ctx.stroke()
    ctx.font = "10px ui-sans-serif, system-ui, sans-serif"
    ctx.textAlign = "center"
    for (const t of axisTicks(axis.lo, axis.hi, Math.max(3, Math.min(8, Math.floor(plotW / 90))))) {
      const x = xOf(t)
      ctx.globalAlpha = 0.12
      ctx.beginPath()
      ctx.moveTo(x + 0.5, 0)
      ctx.lineTo(x + 0.5, baseY)
      ctx.stroke()
      ctx.globalAlpha = 0.7
      ctx.fillStyle = ink
      ctx.fillText(formatBp(t), x, baseY + 14)
    }
    // Median
    if (summary && summary.n) {
      ctx.globalAlpha = 0.6
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(xOf(summary.median), baseY - 6)
      ctx.lineTo(xOf(summary.median), baseY + 3)
      ctx.stroke()
      ctx.lineWidth = 1
    }
    // Dots
    const dense = layout.length > 1500
    const r = dense ? 2 : 2.75
    for (const { p, x, y } of layout) {
      const inRange = !range || (p.length >= range.min && p.length <= range.max)
      const color = sourceOf(p.source).color
      ctx.globalAlpha = inRange ? (dense ? 0.55 : 0.8) : 0.15
      if (p.copies > 1) {
        ctx.strokeStyle = color
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(x, y, r + 0.75, 0, Math.PI * 2)
        ctx.stroke()
        ctx.lineWidth = 1
      } else {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }, [axis, size, layout, range, summary, xOf, plotW])

  const nearest = useCallback(
    (x: number, y: number) => {
      let best: (typeof layout)[number] | null = null
      let bestD = HIT_PX * HIT_PX
      for (const d of layout) {
        const dd = (d.x - x) ** 2 + (d.y - y) ** 2
        if (dd <= bestD) {
          bestD = dd
          best = d
        }
      }
      return best
    },
    [layout],
  )

  const local = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const showTip = (e: PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = local(e)
    const hit = nearest(x, y)
    if (!hit) {
      tipRef.current?.hide()
      return
    }
    tipRef.current?.show({
      x: e.clientX,
      y: e.clientY,
      ...describePoint(hit.p, target.gene),
    })
  }

  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { x0: local(e).x, moved: false }
  }
  const onPointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    if (drag) {
      const { x } = local(e)
      if (drag.moved || Math.abs(x - drag.x0) > DRAG_PX) {
        drag.moved = true
        tipRef.current?.hide()
        const [a, b] = [valueAt(Math.min(x, drag.x0)), valueAt(Math.max(x, drag.x0))]
        setRange({ min: a, max: b })
      }
      return
    }
    if (e.pointerType !== "touch") showTip(e)
  }
  const onPointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current
    dragRef.current = null
    // A tap shows the tooltip on touch screens (no hover there); a click elsewhere clears a range.
    if (drag && !drag.moved) {
      if (e.pointerType === "touch") showTip(e)
      else if (range && !nearest(local(e).x, local(e).y)) setRange(null)
    }
  }

  // Phones: swipe the sheet's top (handle and header) down to close it.
  const swipeRef = useRef<number | null>(null)
  const onSwipeStart = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") swipeRef.current = e.clientY
  }
  const onSwipeEnd = (e: PointerEvent<HTMLDivElement>) => {
    const y0 = swipeRef.current
    swipeRef.current = null
    if (y0 != null && e.clientY - y0 > 60) onClose()
  }

  const n = summary?.n ?? 0
  const inRange = range && points ? countInRange(points, range) : null
  const listCount = inRange ?? n

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-label={`${target.cladeLabel} × ${target.gene}: lengths of every annotation`}
      className={cn(
        "absolute inset-x-0 bottom-0 z-30 flex flex-col border-t border-border bg-background shadow-[0_-12px_24px_-16px_rgba(0,0,0,0.35)]",
        phone ? "h-[60vh] rounded-t-xl" : "h-72",
      )}
    >
      <div
        onPointerDown={onSwipeStart}
        onPointerUp={onSwipeEnd}
        onPointerCancel={() => (swipeRef.current = null)}
        className="shrink-0"
      >
        {phone ? (
          <div className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-muted-foreground/30" aria-hidden />
        ) : null}
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2.5">
          <p className="text-sm font-semibold">
            {target.cladeLabel} × <span className="font-mono">{target.gene}</span>
          </p>
          <p className="text-xs tabular-nums text-muted-foreground">
            {loading
              ? "Loading the annotations…"
              : summary
                ? `${n.toLocaleString()} annotation${n === 1 ? "" : "s"} with ${target.gene} as a gene symbol${
                    n
                      ? ` · median ${formatBp(summary.median)} · middle half ${formatBp(summary.p25)} – ${formatBp(summary.p75)}`
                      : ""
                  }`
                : null}
          </p>
          <div className="ml-auto flex items-center gap-1.5">
            {range ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {formatBp(range.min)} – {formatBp(range.max)}: {(inRange ?? 0).toLocaleString()}{" "}
                <button
                  type="button"
                  className="underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setRange(null)}
                >
                  Clear
                </button>
              </span>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              disabled={!listCount}
              onClick={() => onList(range)}
            >
              <List className="h-3.5 w-3.5" aria-hidden />
              List {range ? "these" : "all"} {listCount.toLocaleString()}
              <span className="hidden sm:inline">in Annotations</span>
            </Button>
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Close" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-1 text-xs text-muted-foreground">
          {SOURCE_DEFS.map((s) => (
            <span key={s.code} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full border-[1.5px] border-muted-foreground" aria-hidden />
            several copies (their mean)
          </span>
          <span className="hidden sm:inline">· drag across the dots to pick a length range</span>
        </div>
      </div>
      {errorMessage ? <GenesErrorAlert message={errorMessage} onRetry={() => void refetch()} /> : null}
      <div
        ref={plotRef}
        className={cn("relative min-h-0 flex-1 px-0 pb-1 transition-opacity", fetching && "opacity-60")}
      >
        {!loading && points && points.length === 0 ? (
          <p className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            No annotation of {target.cladeLabel} in your results has {target.gene} as a gene symbol with a length.
          </p>
        ) : null}
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none text-foreground"
          style={{ cursor: "crosshair" }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => tipRef.current?.hide()}
          aria-label={`${n.toLocaleString()} dots, one per annotation, on a log length scale. Drag to pick a length range.`}
        />
      </div>
      <HeatmapFloatingTooltip ref={tipRef} />
    </div>
  )
}
