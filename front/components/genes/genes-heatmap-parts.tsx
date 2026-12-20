"use client"

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { ChevronRight } from "lucide-react"

import { fillLength, formatShare, trackLength } from "@/lib/genes/heatmap-layout"
import { type CountUnit, unitNoun } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { HIT_AREA_CHIP } from "@/lib/genes/hit-area"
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
        className="pointer-events-none fixed z-50 max-w-sm rounded-md border border-border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
        style={{
          left: tip.x + 12,
          top: tip.y + 12,
        }}
      >
        <div className="font-medium leading-snug">{tip.primary}</div>
        {tip.secondary ? (
          <div className="mt-0.5 whitespace-pre-line text-xs text-muted-foreground">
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
  /** The gene the list is filtered by. */
  selected?: boolean
}

export const ColumnHeader = memo(function ColumnHeader({
  col,
  selected,
  cellW,
  headerH,
  rotateHeaders,
  scrolledY,
}: ColumnHeaderProps) {
  // `col.count` is annotations in scope whatever the count unit is.
  const tipPrimary = `${col.name} · ${col.count.toLocaleString()} annotations`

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
      <div className={cn("flex h-full w-full flex-col items-center justify-end pb-2", selected ? "text-primary" : "text-foreground")}>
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
      </div>
    </div>
  )
})

/** The clade's size under its name ("5,696 / 8,956"), its tooltip, and what clicking it does. */
export interface CladeSize {
  text: string
  primary: string
  secondary?: string
  /** Lists every annotation of the clade. */
  onOpen?: () => void
}

interface TaxonCellProps {
  /** The name is a button too: it does what the size number does. */
  nameOpens?: boolean
  selected?: boolean
  nodeId: string
  label: string
  rank: string | null
  depth: number
  hasKids: boolean
  open: boolean
  scrolledX: boolean
  taxonW: number
  rowH: number
  /** Room for a second line (rank · size); otherwise the size sits at the row's end. */
  twoLines: boolean
  /** Leave the clade's size out of the row (it stays in the tooltip). */
  hideSize?: boolean
  size?: CladeSize | null
  /** The pinned "All clades" row: no chevron, a quiet band. */
  summary?: boolean
  onToggleExpand?: (id: string) => void
}

export const TaxonCell = memo(function TaxonCell({
  nodeId,
  label,
  rank,
  depth,
  hasKids,
  open,
  scrolledX,
  taxonW,
  rowH,
  twoLines,
  hideSize = false,
  size,
  summary,
  nameOpens,
  selected,
  onToggleExpand,
}: TaxonCellProps) {
  const tipPrimary = summary
    ? label
    : rank
      ? `${label} · ${rank} · taxid ${nodeId}`
      : `${label} · taxid ${nodeId}`

  const sizeEl = size && !hideSize ? (
    size.onOpen ? (
      <button
        type="button"
        onClick={size.onOpen}
        data-tip-primary={size.primary}
        data-tip-secondary={size.secondary}
        aria-label={`${size.primary}: ${size.text}. List them`}
        className={cn(HIT_AREA_CHIP, "rounded-sm tabular-nums underline decoration-dotted decoration-muted-foreground/60 underline-offset-2 hover:text-foreground hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
      >
        {size.text}
      </button>
    ) : (
      <span className="tabular-nums" data-tip-primary={size.primary} data-tip-secondary={size.secondary}>
        {size.text}
      </span>
    )
  ) : null
  // A narrow clade column keeps the size (clickable) and leaves the rank to the tooltip.
  const rankText = summary || taxonW < 200 ? null : rank

  return (
    <div
      role="rowheader"
      data-heatmap-taxon={nodeId}
      data-tip-primary={tipPrimary}
      data-tip-secondary={hideSize && size ? `${size.primary}: ${size.text}` : undefined}
      className={cn(
        summary ? "bg-muted/60" : "bg-background group-hover/row:bg-muted/50",
        selected && "bg-muted text-primary ring-1 ring-inset ring-primary",
        "text-left font-normal",
        scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
      )}
      style={{ width: taxonW, minWidth: taxonW, height: rowH }}
    >
      <div
        className="relative flex h-full min-w-0 items-center gap-1.5 pr-2.5"
        style={{ paddingLeft: depth * INDENT_PX + 6 }}
      >
        {hasKids && onToggleExpand ? (
          <button
            type="button"
            className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground before:absolute before:-inset-1 before:content-[''] hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          {nameOpens && size?.onOpen ? (
            <button
              type="button"
              onClick={size.onOpen}
              aria-pressed={summary ? undefined : selected}
              // Its ::before covers the whole row cell (a 32px target); the size button below sits above it.
              className="block w-full truncate rounded-sm text-left text-sm font-medium leading-tight before:absolute before:inset-0 before:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {label}
            </button>
          ) : (
            <span className="block truncate text-sm font-medium leading-tight">
              {label}
            </span>
          )}
          {twoLines && (rankText || sizeEl) ? (
            <span className="block truncate text-xs leading-tight text-muted-foreground">
              {rankText}
              {rankText && sizeEl ? " · " : null}
              {sizeEl}
            </span>
          ) : null}
        </div>
        {!twoLines && sizeEl ? (
          <span className="shrink-0 text-xs text-muted-foreground">{sizeEl}</span>
        ) : null}
      </div>
    </div>
  )
})

interface CladeBarCellProps {
  nodeId: string
  /** Annotations (or species) in the clade that have the name as a gene symbol. */
  n: number
  /** Annotations (or species) that have it only as an alias. */
  alias?: number
  /** Every annotation (or species) in the clade. */
  total: number
  maxTotal: number
  trackMax: number
  barW: number
  rowH: number
  unit: CountUnit
  /** A narrow column: the label sits under the track, not beside it. */
  stacked?: boolean
  /** "Metazoa · BRCA1", for the tooltip and the button name. */
  label?: string
  /** Lists the annotations behind the bar. */
  onOpen?: () => void
}

/**
 * One gene: a full-width bar per clade. The track is the clade's size (against the largest
 * clade), the fill the share that has the name as a symbol. Clicking lists those annotations.
 */
export const CladeBarCell = memo(function CladeBarCell({
  nodeId,
  n,
  alias = 0,
  total,
  maxTotal,
  trackMax,
  barW,
  rowH,
  unit,
  stacked = false,
  label,
  onOpen,
}: CladeBarCellProps) {
  const unitLabel = unitNoun(unit)
  const track = trackLength(total, maxTotal, trackMax)
  const fill = fillLength(n, total, track)
  const primary = `${label ? `${label} · ` : ""}${n.toLocaleString()} of ${total.toLocaleString()} ${unitLabel} (${formatShare(n, total)}) have it as a gene symbol`
  const secondary = [
    alias > 0 ? `+${alias.toLocaleString()} only through an alias` : null,
    onOpen ? "Click to see them one by one, by length" : null,
  ]
    .filter(Boolean)
    .join(" · ")
  const body = (
    <>
      <span
        className={cn(
          "relative block h-2.5 shrink-0 overflow-hidden rounded-full bg-muted",
          n === 0 && alias > 0 && "ring-2 ring-inset ring-primary",
        )}
        style={{ width: track }}
        aria-hidden
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-primary"
          style={{ width: fill }}
        />
      </span>
      <span className={cn("text-xs tabular-nums", stacked ? "flex flex-wrap gap-x-1.5 leading-tight" : "whitespace-nowrap")}>
        <span className="whitespace-nowrap">
          <span className="font-medium text-foreground">{n.toLocaleString()}</span>
          <span className="text-muted-foreground"> / {total.toLocaleString()}</span>
        </span>
        {alias > 0 ? (
          <span className="whitespace-nowrap text-muted-foreground">{stacked ? "" : "· "}+{alias.toLocaleString()} alias</span>
        ) : null}
      </span>
    </>
  )
  if (onOpen) {
    return (
      <button
        type="button"
        data-heatmap-bar={nodeId}
        data-tip-primary={primary}
        data-tip-secondary={secondary || undefined}
        onClick={onOpen}
        aria-label={`${primary}. List them`}
        className={cn(
          "flex w-full rounded-sm pl-1 pr-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          stacked ? "flex-col items-start justify-center gap-1" : "items-center gap-2.5",
        )}
        style={{ width: barW, height: rowH }}
      >
        {body}
      </button>
    )
  }
  return (
    <div
      data-heatmap-bar={nodeId}
      data-tip-primary={primary}
      data-tip-secondary={secondary || undefined}
      className={cn("flex pl-1 pr-3", stacked ? "flex-col items-start justify-center gap-1" : "items-center gap-2.5")}
      style={{ width: barW, height: rowH }}
    >
      {body}
    </div>
  )
})
