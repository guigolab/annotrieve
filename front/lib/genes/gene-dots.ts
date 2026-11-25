import type { DistributionPointRow } from "@/lib/api/xrefs-types"
import { pointsAxis, summarisePoints } from "@/lib/genes/lengths"

/** One clade of the single-gene dot plot: its annotations that have the gene. */
export interface DotsRow {
  id: string
  label: string
  /** Annotations of the clade in scope: the denominator of the share bar. */
  total: number
  points: DistributionPointRow[]
}

/** One axis for every row, fitted to all dots. Null when there is nothing to draw. */
export function sharedDotsAxis(rows: DotsRow[]): { lo: number; hi: number } | null {
  const all = rows.flatMap((r) => r.points)
  const s = summarisePoints(all)
  return s ? pointsAxis(s) : null
}

/** Dots whose length is inside `[lo, hi]`. */
export function countInRange(points: DistributionPointRow[], lo: number, hi: number): number {
  let n = 0
  for (const p of points) if (p[2] >= lo && p[2] <= hi) n++
  return n
}

function quantileSorted(sorted: number[], p: number): number {
  const pos = p * (sorted.length - 1)
  const lo = Math.floor(pos)
  const frac = pos - lo
  return lo + 1 < sorted.length ? sorted[lo]! + (sorted[lo + 1]! - sorted[lo]!) * frac : sorted[lo]!
}

export interface DotsOutlier {
  rowId: string
  point: DistributionPointRow
}

/**
 * The most extreme dot that lies far outside its own clade: beyond three times the middle-half
 * width (measured on the log scale) from the quartiles. Clades with few dots are skipped.
 */
export function findOutlier(rows: DotsRow[], minDots = 8): DotsOutlier | null {
  let best: DotsOutlier | null = null
  let bestDist = 0
  for (const row of rows) {
    if (row.points.length < minDots) continue
    const logs = row.points.map((p) => Math.log10(p[2])).sort((a, b) => a - b)
    const q1 = quantileSorted(logs, 0.25)
    const q3 = quantileSorted(logs, 0.75)
    const median = quantileSorted(logs, 0.5)
    const iqr = Math.max(q3 - q1, 0.1)
    for (const p of row.points) {
      const l = Math.log10(p[2])
      if (l > q3 + 3 * iqr || l < q1 - 3 * iqr) {
        const d = Math.abs(l - median)
        if (d > bestDist) {
          bestDist = d
          best = { rowId: row.id, point: p }
        }
      }
    }
  }
  return best
}
