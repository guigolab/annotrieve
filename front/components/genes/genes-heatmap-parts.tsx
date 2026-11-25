"use client"

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { ChevronRight } from "lucide-react"

import { fillLength, formatShare, trackLength } from "@/lib/genes/heatmap-layout"
import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { INDENT_PX } from "@/components/genes/genes-heatmap-constants"

interface TooltipState {
  x: number
  y: number
  primary: string
  secondary?: string
}

export interface HeatmapTooltipHandle {
  show: (state: TooltipState) => void
  move: (x: number, y: number) => void
  hide: () => void
}

export function useScrollShadows(ref: RefObject<HTMLElement | null>) {
  const [scrolledX, setScrolledX] = useState(false)
  const [scrolledY, setScrolledY] = useState(false)
  const [canScrollX, setCanScrollX] = useState(false)
  const rafRef = useRef(0)

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    setScrolledX(el.scrollLeft > 1)
    setScrolledY(el.scrollTop > 1)
    setCanScrollX(el.scrollWidth - el.clientWidth > 2)
  }, [ref])

  const onScroll = useCallback(() => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      update()
    })
  }, [update])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [ref, update])

  return { scrolledX, scrolledY, canScrollX, onScroll, refresh: update }
}

/** Owns tip state so pointer moves do not re-render the heatmap hosts. */
export const HeatmapFloatingTooltip = forwardRef<HeatmapTooltipHandle>(
  function HeatmapFloatingTooltip(_props, ref) {
    const [tip, setTip] = useState<TooltipState | null>(null)

    useImperativeHandle(
      ref,
      () => ({
        show: (state) => setTip(state),
        move: (x, y) =>
          setTip((prev) => (prev ? { ...prev, x, y } : null)),
        hide: () => setTip(null),
      }),
      [],
    )

    if (!tip) return null

    return (
      <div
        role="tooltip"
        className="pointer-events-none fixed z-50 max-w-xs rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
        style={{
          left: tip.x + 12,
          top: tip.y + 12,
        }}
      >
        <div className="font-medium leading-snug">{tip.primary}</div>
        {tip.secondary ? (
          <div className="mt-0.5 text-xs text-muted-foreground">
            {tip.secondary}
          </div>
        ) : null}
      </div>
    )
  },
)

interface ColumnHeaderProps {
  col: HeatmapNameColumn
  cellW: number
  headerH: number
  rotateHeaders: boolean
  scrolledY: boolean
  /** This gene's annotation count relative to the most frequent gene in the set (0..1). */
  prevalence: number
}

export const ColumnHeader = memo(function ColumnHeader({
  col,
  cellW,
  headerH,
  rotateHeaders,
  scrolledY,
  prevalence,
}: ColumnHeaderProps) {
  // `col.count` is annotations in scope whatever the count unit is.
  const tipPrimary = `${col.name} · ${col.count.toLocaleString()} annotations`
  const barW = Math.max(2, Math.round(prevalence * Math.max(0, cellW - 4)))

  return (
    <div
      role="columnheader"
      data-heatmap-col={col.id}
      data-tip-primary={tipPrimary}
      tabIndex={0}
      aria-label={`${col.name}, ${col.count.toLocaleString()} annotations`}
      className={cn(
        "shrink-0 bg-background/95 p-0 backdrop-blur supports-[backdrop-filter]:bg-background/80",
        "shadow-[0_1px_0_0_var(--border)]",
        scrolledY && "shadow-[0_4px_8px_-4px_rgba(0,0,0,0.12)]",
      )}
      style={{
        width: cellW,
        minWidth: cellW,
        height: headerH,
      }}
    >
      <div className="flex h-full w-full flex-col items-center justify-end gap-1 pb-1.5 text-foreground">
        <span
          className={cn(
            "min-h-0 max-w-full overflow-hidden text-ellipsis font-mono text-[11px] font-semibold uppercase leading-none",
            rotateHeaders
              ? "[writing-mode:vertical-rl] rotate-180 tracking-wide"
              : "truncate px-0.5",
          )}
        >
          {col.name}
        </span>
        <span
          aria-hidden
          className="block h-[3px] self-start rounded-full bg-foreground/45"
          style={{ width: barW, marginLeft: 2 }}
        />
      </div>
    </div>
  )
})

interface TaxonCellProps {
  nodeId: string
  label: string
  rank: string | null
  depth: number
  /** Annotations (or species) in the clade that match at least one gene. */
  n: number
  /** Every annotation (or species) in the clade. */
  total: number
  unit: CountUnit
  hasKids: boolean
  open: boolean
  scrolledX: boolean
  taxonW: number
  rowH: number
  showRank: boolean
  onToggleExpand: (id: string) => void
}

export const TaxonCell = memo(function TaxonCell({
  nodeId,
  label,
  rank,
  depth,
  n,
  total,
  unit,
  hasKids,
  open,
  scrolledX,
  taxonW,
  rowH,
  showRank,
  onToggleExpand,
}: TaxonCellProps) {
  const unitLabel = unit === "species" ? "species" : "annotations"
  const tipPrimary = rank
    ? `${label} · ${rank} · taxid ${nodeId}`
    : `${label} · taxid ${nodeId}`
  const tipSecondary =
    total > 0
      ? `${n.toLocaleString()} of ${total.toLocaleString()} ${unitLabel} match at least one gene (${formatShare(n, total)})`
      : undefined

  return (
    <div
      role="rowheader"
      data-heatmap-taxon={nodeId}
      data-tip-primary={tipPrimary}
      data-tip-secondary={tipSecondary}
      className={cn(
        "bg-background text-left font-normal",
        "group-hover/row:bg-muted/50",
        scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
      )}
      style={{ width: taxonW, minWidth: taxonW, height: rowH }}
    >
      <div
        className="relative flex h-full min-w-0 items-center gap-1.5 pr-2.5"
        style={{ paddingLeft: depth * INDENT_PX + 6 }}
      >
        {hasKids ? (
          <button
            type="button"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-expanded={open}
            aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
            onClick={() => onToggleExpand(nodeId)}
          >
            <ChevronRight
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-90",
              )}
            />
          </button>
        ) : (
          <span className="w-6 shrink-0" aria-hidden />
        )}
        <div className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-medium leading-tight">
            {label}
          </span>
          {showRank && rank ? (
            <span className="block truncate text-xs leading-tight text-muted-foreground">
              {rank}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  )
})

interface CladeBarCellProps {
  nodeId: string
  /** Annotations (or species) in the clade that match at least one gene. */
  n: number
  /** Every annotation (or species) in the clade. */
  total: number
  maxTotal: number
  trackMax: number
  barW: number
  rowH: number
  unit: CountUnit
}

/**
 * The clade bar: the track is the clade's size (against the largest clade) and the fill
 * is what matches at least one gene. Shares its row with the tiles, never repeats them.
 */
export const CladeBarCell = memo(function CladeBarCell({
  nodeId,
  n,
  total,
  maxTotal,
  trackMax,
  barW,
  rowH,
  unit,
}: CladeBarCellProps) {
  const unitLabel = unit === "species" ? "species" : "annotations"
  const track = trackLength(total, maxTotal, trackMax)
  const fill = fillLength(n, total, track)
  return (
    <div
      role="gridcell"
      data-heatmap-bar={nodeId}
      data-tip-primary={`${n.toLocaleString()} of ${total.toLocaleString()} ${unitLabel} match (${formatShare(n, total)})`}
      className="flex items-center gap-2.5 pl-1 pr-3"
      style={{ width: barW, height: rowH }}
    >
      <span
        className="relative block h-2.5 shrink-0 overflow-hidden rounded-full bg-muted"
        style={{ width: track }}
        aria-hidden
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-primary"
          style={{ width: fill }}
        />
      </span>
      <span className="whitespace-nowrap text-xs tabular-nums">
        <span className="font-medium text-foreground">{n.toLocaleString()}</span>
        <span className="text-muted-foreground"> / {total.toLocaleString()}</span>
      </span>
    </div>
  )
})
