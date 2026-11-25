"use client"

import { memo } from "react"

import { AXIS_PAD } from "@/components/genes/genes-gene-axis"
import {
  axisTicks,
  describeCell,
  isBimodal,
  logPosition,
  type LengthCell,
} from "@/lib/genes/lengths"
import { cn } from "@/lib/utils"

interface CellProps {
  gene: string
  clade: string
  cell: LengthCell | undefined
  cladeTotal: number
  width: number
  height: number
  /** The gene's own axis, shared by its whole column. */
  axis: { lo: number; hi: number } | null
}

function Empty({ gene, clade, width, height }: Pick<CellProps, "gene" | "clade" | "width" | "height">) {
  return (
    <div
      role="gridcell"
      data-tip-primary={`${gene} not found in ${clade}`}
      className="flex shrink-0 items-center justify-center text-muted-foreground/40"
      style={{ width, height }}
    >
      <span aria-hidden>·</span>
      <span className="sr-only">no {gene}</span>
    </div>
  )
}

/**
 * A box plot on the gene's own log axis: the box is the middle half of the annotations, the line
 * in it the median, the whiskers the 5th to 95th percentile. Amber when the lengths form two
 * separate groups, where one box would hide it.
 */
export const LengthBoxCell = memo(function LengthBoxCell(p: CellProps) {
  const { cell, axis, width, height } = p
  if (!cell || !axis) return <Empty {...p} />
  const tip = describeCell(p.gene, p.clade, cell, p.cladeTotal)
  const w = width - AXIS_PAD * 2
  const x = (v: number) => AXIS_PAD + logPosition(v, axis.lo, axis.hi) * w
  const mid = height / 2
  const bimodal = isBimodal(cell.hist)
  const boxL = x(cell.p25)
  const boxW = Math.max(3, x(cell.p75) - boxL)
  return (
    <div
      role="gridcell"
      data-tip-primary={bimodal ? `${tip.primary} · two size groups` : tip.primary}
      data-tip-secondary={tip.secondary}
      tabIndex={0}
      aria-label={`${tip.primary}. ${tip.secondary}`}
      className={cn(
        "shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
        bimodal ? "text-amber-600 dark:text-amber-400" : "text-primary",
      )}
      style={{ width, height }}
    >
      <svg width={width} height={height} aria-hidden>
        {axisTicks(axis.lo, axis.hi, 4).map((t) => (
          <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={height} className="stroke-border" strokeOpacity={0.5} />
        ))}
        <line x1={x(cell.p5)} x2={x(cell.p95)} y1={mid} y2={mid} stroke="currentColor" strokeWidth={1.5} />
        <line x1={x(cell.p5)} x2={x(cell.p5)} y1={mid - 4} y2={mid + 4} stroke="currentColor" strokeWidth={1.5} />
        <line x1={x(cell.p95)} x2={x(cell.p95)} y1={mid - 4} y2={mid + 4} stroke="currentColor" strokeWidth={1.5} />
        <rect x={boxL} y={mid - 8} width={boxW} height={16} rx={2} fill="currentColor" fillOpacity={0.25} stroke="currentColor" strokeWidth={1.3} />
        <line x1={x(cell.median)} x2={x(cell.median)} y1={mid - 8} y2={mid + 8} stroke="currentColor" strokeWidth={2.5} />
      </svg>
    </div>
  )
})
