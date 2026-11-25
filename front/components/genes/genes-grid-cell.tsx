"use client"

import { memo } from "react"

import { AXIS_PAD } from "@/components/genes/genes-gene-axis"
import type { DistributionBins } from "@/lib/api/xrefs-types"
import {
  binCoord,
  describeCell,
  DOT_MAX_ANNOTATIONS,
  dotPositions,
  isBimodal,
  logPosition,
  ridgeHeights,
  type LengthCell,
} from "@/lib/genes/lengths"
import { cn } from "@/lib/utils"

interface GridCellProps {
  gene: string
  clade: string
  cladeId: string
  cell: LengthCell | undefined
  /** Every annotation of the clade in scope: the share bar's denominator. */
  cladeTotal: number
  width: number
  height: number
  /** The gene's own axis, shared by its whole column. */
  axis: { lo: number; hi: number } | null
  bins: DistributionBins
  /** Open the exact points of this cell. */
  onSelect?: (gene: string, cladeId: string, clade: string) => void
  selected?: boolean
}

/**
 * One cell of the clade × gene grid: the gene's length distribution in the clade as a ridge
 * (a few dots when the clade has only a handful of annotations), on the column's own log axis,
 * with a thin bar for how many of the clade's annotations have the gene.
 */
export const GridCell = memo(function GridCell(p: GridCellProps) {
  const { cell, axis, width, height } = p
  if (!cell || !axis) {
    return (
      <div
        role="gridcell"
        data-tip-primary={`${p.gene} not found in ${p.clade}`}
        className="flex shrink-0 items-center justify-center text-muted-foreground/40"
        style={{ width, height }}
      >
        <span aria-hidden>—</span>
        <span className="sr-only">no {p.gene}</span>
      </div>
    )
  }
  const tip = describeCell(p.gene, p.clade, cell, p.cladeTotal)
  const bimodal = isBimodal(cell.hist)
  const iw = width - AXIS_PAD * 2
  const top = 4
  const base = height - 9
  const x = (len: number) => AXIS_PAD + logPosition(len, axis.lo, axis.hi) * iw
  const share = p.cladeTotal > 0 ? Math.min(1, cell.n / p.cladeTotal) : 0

  let shape: React.ReactNode
  if (cell.n <= DOT_MAX_ANNOTATIONS) {
    // Dots sit at their bucket centre, mapped onto the column's axis.
    const lo = Math.log10(p.bins.min_bp)
    const span = Math.log10(p.bins.max_bp) - lo
    shape = dotPositions(cell.hist).map((b, k) => (
      <circle
        key={k}
        cx={x(10 ** (lo + (b / p.bins.n) * span))}
        cy={base - 8 - ((k * 7) % 5) * ((base - top - 10) / 5)}
        r={2.6}
        fill="currentColor"
        fillOpacity={0.85}
      />
    ))
  } else {
    const heights = ridgeHeights(cell.hist, binCoord(axis.lo, p.bins), binCoord(axis.hi, p.bins))
    const stepX = iw / (heights.length - 1 || 1)
    const pts = heights.map((h, i) => `L${(AXIS_PAD + i * stepX).toFixed(1)},${(base - h * (base - top)).toFixed(1)}`)
    const d = `M${AXIS_PAD},${base} ${pts.join(" ")} L${AXIS_PAD + iw},${base} Z`
    shape = <path d={d} fill="currentColor" fillOpacity={0.3} stroke="currentColor" strokeWidth={1.1} />
  }

  return (
    <div
      role="gridcell"
      tabIndex={0}
      data-tip-primary={bimodal ? `${tip.primary} · two size groups` : tip.primary}
      data-tip-secondary={`${tip.secondary}${p.cladeTotal ? ` · in ${Math.round(share * 100)}% of the clade` : ""}`}
      aria-label={`${tip.primary}. ${tip.secondary}. Press Enter to see every annotation.`}
      aria-selected={p.selected || undefined}
      onClick={() => p.onSelect?.(p.gene, p.cladeId, p.clade)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          p.onSelect?.(p.gene, p.cladeId, p.clade)
        }
      }}
      className={cn(
        "shrink-0 cursor-pointer rounded-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
        p.selected && "bg-muted ring-1 ring-ring/60",
        bimodal ? "text-amber-600 dark:text-amber-400" : "text-primary",
      )}
      style={{ width, height }}
    >
      <svg width={width} height={height} aria-hidden>
        {shape}
        <line x1={AXIS_PAD} x2={AXIS_PAD + iw} y1={base} y2={base} stroke="currentColor" strokeOpacity={0.35} />
        <rect x={AXIS_PAD} y={base + 2} width={iw} height={3} rx={1.5} className="fill-border" />
        <rect x={AXIS_PAD} y={base + 2} width={Math.max(share > 0 ? 2 : 0, iw * share)} height={3} rx={1.5} fill="currentColor" fillOpacity={0.8} />
      </svg>
    </div>
  )
})
