/** Gene lengths on the points card: the log axis, its ticks and the bp labels. */

/** Position of a length on a log axis between `lo` and `hi`, clamped to 0..1. */
export function logPosition(length: number, lo: number, hi: number): number {
  if (!(hi > lo) || !(length > 0)) return 0
  const t = (Math.log10(length) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))
  return Math.min(1, Math.max(0, t))
}

/** 850 bp, 4.2 kb, 1.3 Mb. */
export function formatBp(bp: number): string {
  if (!Number.isFinite(bp)) return "–"
  if (bp < 1000) return `${Math.round(bp)} bp`
  if (bp < 1_000_000) return `${trim(bp / 1000)} kb`
  return `${trim(bp / 1_000_000)} Mb`
}

function trim(x: number): string {
  return x >= 100 ? String(Math.round(x)) : x.toFixed(x >= 10 ? 1 : 2).replace(/\.?0+$/, "")
}

/** Tick values (1, 2, 5 per decade) inside a log axis, for the labels under a dot plot. */
export function logTicks(lo: number, hi: number): number[] {
  const out: number[] = []
  const start = Math.floor(Math.log10(lo))
  const end = Math.ceil(Math.log10(hi))
  for (let e = start; e <= end; e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e
      if (v >= lo && v <= hi) out.push(v)
    }
  }
  // Too many ticks crowd the labels: fall back to powers of ten.
  return out.length > 9 ? out.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9) : out
}

/**
 * A few tick values for a column header: powers of ten when the axis spans several decades,
 * otherwise 1-2-5 steps, thinned to at most `max` so the labels fit.
 */
export function axisTicks(lo: number, hi: number, max = 3): number[] {
  const all = logTicks(lo, hi)
  const decades = all.filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9)
  const pool = decades.length >= 2 ? decades : all
  if (pool.length <= max) return pool
  const out: number[] = []
  for (let i = 0; i < max; i++) out.push(pool[Math.round((i * (pool.length - 1)) / (max - 1))]!)
  return [...new Set(out)]
}
