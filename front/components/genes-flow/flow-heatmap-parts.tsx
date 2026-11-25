"use client"

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState, type RefObject } from "react"
import type { HeatmapNameColumn } from "@/components/genes/genes-heatmap-constants"
import { ChevronRight } from "lucide-react"

import { Checkbox } from "@/components/ui/checkbox"

import type { CountUnit } from "@/lib/genes/view"
import { cn } from "@/lib/utils"
import { INDENT_PX, TAXON_COL_W, ROW_H } from "@/components/genes/genes-heatmap-constants"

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
  unit: CountUnit
}

export const ColumnHeader = memo(function ColumnHeader({
  col,
  cellW,
  headerH,
  rotateHeaders,
  scrolledY,
  unit,
}: ColumnHeaderProps) {
  const unitLabel = unit === "species" ? "species" : "annotations"
  const tipPrimary = `${col.name} · ${col.count.toLocaleString()} ${unitLabel}`

  return (
    <div
      role="columnheader"
      data-heatmap-col={col.id}
      data-tip-primary={tipPrimary}
      tabIndex={0}
      aria-label={`${col.name}, ${col.count.toLocaleString()} ${unitLabel}`}
      className={cn(
        "shrink-0 bg-card/95 p-0 backdrop-blur supports-[backdrop-filter]:bg-card/80",
        "shadow-[0_1px_0_0_var(--border)]",
        scrolledY && "shadow-[0_4px_8px_-4px_rgba(0,0,0,0.12)]",
      )}
      style={{
        width: cellW,
        minWidth: cellW,
        height: headerH,
      }}
    >
      <div className="relative flex h-full w-full items-end justify-center px-0.5 pb-1.5 text-foreground">
        <span
          className={cn(
            "max-h-full overflow-hidden text-ellipsis font-mono text-[11px] font-semibold uppercase leading-none tracking-wide",
            rotateHeaders
              ? "[writing-mode:vertical-rl] rotate-180"
              : "max-w-full truncate",
          )}
        >
          {col.name}
        </span>
      </div>
    </div>
  )
})

interface TaxonCellProps {
  nodeId: string
  label: string
  rank: string | null
  depth: number
  n: number
  unit: CountUnit
  hasKids: boolean
  open: boolean
  scrolledX: boolean
  onToggleExpand: (id: string) => void
  /** When set, the row shows a checkbox (used to pick clades). */
  selected?: boolean
  onToggleSelect?: (id: string) => void
}

export const TaxonCell = memo(function TaxonCell({
  nodeId,
  label,
  rank,
  depth,
  n,
  unit,
  hasKids,
  open,
  scrolledX,
  onToggleExpand,
  selected,
  onToggleSelect,
}: TaxonCellProps) {
  const tipPrimary = rank
    ? `${label} · ${rank} · taxid ${nodeId}`
    : `${label} · taxid ${nodeId}`
  const unitLabel = unit === "species" ? "species" : "annotations"

  return (
    <div
      role="rowheader"
      data-heatmap-taxon={nodeId}
      data-tip-primary={tipPrimary}
      className={cn(
        "border-r border-border bg-card text-left font-normal",
        "group-hover/row:bg-muted/50",
        selected && "bg-primary/10",
        scrolledX && "shadow-[4px_0_8px_-4px_rgba(0,0,0,0.08)]",
      )}
      style={{
        width: TAXON_COL_W,
        minWidth: TAXON_COL_W,
        height: ROW_H,
      }}
    >
      <div
        className="relative flex h-full min-w-0 items-center gap-1.5 pr-2"
        style={{ paddingLeft: depth * INDENT_PX + 8 }}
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
        {onToggleSelect ? (
          <Checkbox
            checked={Boolean(selected)}
            onCheckedChange={() => onToggleSelect(nodeId)}
            aria-label={`Select ${label}`}
            className="shrink-0"
          />
        ) : null}
        <div className="min-w-0 flex-1 text-left">
          <span className="block truncate text-sm font-medium leading-tight">
            {label}
          </span>
          {rank ? (
            <span className="block truncate text-xs leading-tight text-muted-foreground">
              {rank}
            </span>
          ) : null}
        </div>
        <span
          className="ml-auto shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground"
          aria-label={`${n.toLocaleString()} ${unitLabel}`}
        >
          {n.toLocaleString()}
        </span>
      </div>
    </div>
  )
})

