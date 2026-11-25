"use client"

import { memo, useMemo } from "react"

import { AXIS_PAD } from "@/components/genes/genes-gene-axis"
import {
  axisTicks,
  binCoord,
  describeCell,
  formatBp,
  isBimodal,
  logPosition,
  ridgeHeights,
  type LengthCell,
} from "@/lib/genes/lengths"
import { cn } from "@/lib/utils"

/** Under this many annotations a violin would invent a shape: draw the median and range only. */
export const VIOLIN_MIN_N = 5
/** Share of annotations with several copies past which the cell carries the ⁺ mark. */
export const MULTI_COPY_FLAG = 0.1

interface CellProps {
  gene: string
  clade: string
  cell: LengthCell | undefined
  cladeTotal: number
  width: number
  height: number
  /** The gene's axis, shared by its whole column. */
  axis: { lo: number; hi: number } | null
  /** Lists the annotations behind the cell (same as a Presence tile). */
  onOpen?: () => void
  /** Drawn in a pinned summary row: no ticks, tighter. */
  compact?: boolean
}

function Empty({ gene, clade, width, height }: Pick<CellProps, "gene" | "clade" | "width" | "height">) {
  return (
    <div
      role="gridcell"
      data-tip-primary={`${gene} not found as a gene symbol in ${clade}`}
      className="flex shrink-0 items-center justify-center text-muted-foreground/50"
      style={{ width, height }}
    >
      <span aria-hidden>·</span>
      <span className="sr-only">{gene} not found</span>
    </div>
  )
}

/** Mirrored outline of the histogram between the axis ends, as an SVG path. */
function violinPath(
  hist: number[],
  axis: { lo: number; hi: number },
  left: number,
  plotW: number,
  mid: number,
  half: number,
): string {
  const from = binCoord(axis.lo)
  const to = binCoord(axis.hi)
  const heights = ridgeHeights(hist, from, to, 3, 0.9)
  if (heights.length < 2) return ""
  const step = plotW / (heights.length - 1)
  const top = heights.map((h, i) => `${(left + i * step).toFixed(1)},${(mid - h * half).toFixed(1)}`)
  const bottom = heights
    .map((h, i) => `${(left + i * step).toFixed(1)},${(mid + h * half).toFixed(1)}`)
    .reverse()
  return `M${top.join("L")}L${bottom.join("L")}Z`
}

/**
 * A violin on the gene's log axis: the length histogram mirrored around a centre line, the middle
 * half (p25–p75) as a dark bar, the median as a light tick, p5–p95 as a thin whisker. Amber with
 * ↕ when the lengths form two size groups; ⁺ when many annotations carry several copies.
 */
export const LengthViolinCell = memo(function LengthViolinCell(p: CellProps) {
  const { cell, axis, width, height, onOpen, compact } = p
  const path = useMemo(() => {
    if (!cell || !axis || cell.n < VIOLIN_MIN_N) return ""
    const plotW = width - AXIS_PAD * 2
    return violinPath(cell.hist, axis, AXIS_PAD, plotW, height / 2, height / 2 - (compact ? 3 : 5))
  }, [cell, axis, width, height, compact])

  if (!cell || !axis) return <Empty {...p} />
  const tip = describeCell(p.gene, p.clade, cell, p.cladeTotal)
  const w = width - AXIS_PAD * 2
  const x = (v: number) => AXIS_PAD + logPosition(v, axis.lo, axis.hi) * w
  const mid = height / 2
  const bimodal = isBimodal(cell.hist)
  const manyCopies = cell.n > 0 && cell.nMulti / cell.n > MULTI_COPY_FLAG
  const few = cell.n < VIOLIN_MIN_N
  const flags = [
    bimodal ? "two size groups" : null,
    manyCopies ? `${Math.round((cell.nMulti / cell.n) * 100)}% with several copies` : null,
  ].filter(Boolean)
  const primary = flags.length ? `${tip.primary} · ${flags.join(" · ")}` : tip.primary
  const secondary = onOpen ? `${tip.secondary} · Click to list them` : tip.secondary

  const svg = (
    <svg width={width} height={height} aria-hidden className="block">
      {!compact
        ? axisTicks(axis.lo, axis.hi, 4).map((t) => (
            <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={height} className="stroke-border" strokeOpacity={0.5} />
          ))
        : null}
      {few ? (
        <>
          <line x1={x(cell.min)} x2={x(cell.max)} y1={mid} y2={mid} stroke="currentColor" strokeWidth={1.5} />
          <line x1={x(cell.median)} x2={x(cell.median)} y1={mid - 6} y2={mid + 6} stroke="currentColor" strokeWidth={2.5} />
        </>
      ) : (
        <>
          <path d={path} fill="currentColor" fillOpacity={0.22} stroke="currentColor" strokeWidth={1.2} />
          <line x1={x(cell.p5)} x2={x(cell.p95)} y1={mid} y2={mid} stroke="currentColor" strokeWidth={1} />
          <rect
            x={x(cell.p25)}
            y={mid - 2.5}
            width={Math.max(2, x(cell.p75) - x(cell.p25))}
            height={5}
            rx={1.5}
            fill="currentColor"
          />
          <line
            x1={x(cell.median)}
            x2={x(cell.median)}
            y1={mid - 3.5}
            y2={mid + 3.5}
            className="stroke-background"
            strokeWidth={2}
          />
        </>
      )}
    </svg>
  )

  const marks = (
    <>
      {few && width >= 96 ? (
        <span className="pointer-events-none absolute bottom-0.5 left-1 text-[10px] leading-none text-muted-foreground">
          n = {cell.n}
        </span>
      ) : null}
      {bimodal ? (
        <span className="pointer-events-none absolute right-1 top-0.5 text-[11px] font-semibold leading-none" aria-hidden>
          ↕
        </span>
      ) : null}
      {manyCopies ? (
        <span className="pointer-events-none absolute right-1 bottom-0.5 text-[11px] font-semibold leading-none" aria-hidden>
          ⁺
        </span>
      ) : null}
    </>
  )

  const className = cn(
    "relative shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
    bimodal ? "text-amber-600 dark:text-amber-400" : "text-primary",
    onOpen && "cursor-pointer hover:bg-muted/50",
  )
  const label = `${primary}. ${secondary}. Median ${formatBp(cell.median)}`

  if (onOpen) {
    return (
      <button
        type="button"
        role="gridcell"
        data-tip-primary={primary}
        data-tip-secondary={secondary}
        aria-label={label}
        onClick={onOpen}
        className={className}
        style={{ width, height }}
      >
        {svg}
        {marks}
      </button>
    )
  }
  return (
    <div
      role="gridcell"
      data-tip-primary={primary}
      data-tip-secondary={secondary}
      tabIndex={0}
      aria-label={label}
      className={className}
      style={{ width, height }}
    >
      {svg}
      {marks}
    </div>
  )
})
