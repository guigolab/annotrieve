"use client"

import { memo } from "react"

import { axisTicks, formatBp, logPosition } from "@/lib/genes/lengths"

export const AXIS_PAD = 8

interface GeneAxisProps {
  axis: { lo: number; hi: number } | null
  width: number
  height?: number
}

/**
 * The gene's own log length axis, a few labelled ticks under its name. Every cell of the column
 * is drawn on this axis, so a box can be read off against it.
 */
export const GeneAxis = memo(function GeneAxis({ axis, width, height = 22 }: GeneAxisProps) {
  if (!axis) return <div style={{ width, height }} />
  const w = width - AXIS_PAD * 2
  const max = Math.max(2, Math.min(4, Math.floor(w / 46)))
  const ticks = axisTicks(axis.lo, axis.hi, max)
  return (
    <svg width={width} height={height} aria-hidden className="text-muted-foreground">
      <line x1={AXIS_PAD} x2={width - AXIS_PAD} y1={height - 10} y2={height - 10} stroke="currentColor" strokeOpacity={0.35} />
      {ticks.map((t) => {
        const x = AXIS_PAD + logPosition(t, axis.lo, axis.hi) * w
        return (
          <g key={t}>
            <line x1={x} x2={x} y1={height - 10} y2={height - 6} stroke="currentColor" strokeOpacity={0.6} />
            <text x={x} y={height - 1} textAnchor="middle" className="fill-current text-[9px]">
              {formatBp(t)}
            </text>
          </g>
        )
      })}
    </svg>
  )
})
