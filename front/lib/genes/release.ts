import type { ScoredAnnotation } from "@/lib/genes/keep"

/** Selected release years: sorted, distinct, non-empty (null elsewhere means no filter). */
export type ReleaseYears = number[]

export interface ReleaseBin {
  year: number
  count: number
}

/** Four-digit year of an ISO release date, or null when absent/invalid. */
export function releaseYear(iso: string | null | undefined): number | null {
  if (!iso) return null
  const m = /^(\d{4})/.exec(iso.trim())
  return m ? Number(m[1]) : null
}

/** One bin per year from the oldest to the newest release (empty years included). */
export function buildReleaseBins(
  rows: readonly ScoredAnnotation[],
): ReleaseBin[] {
  const counts = new Map<number, number>()
  for (const r of rows) {
    const y = releaseYear(r.row.releaseDate)
    if (y == null) continue
    counts.set(y, (counts.get(y) ?? 0) + 1)
  }
  if (!counts.size) return []
  const years = [...counts.keys()]
  const lo = Math.min(...years)
  const hi = Math.max(...years)
  const bins: ReleaseBin[] = []
  for (let y = lo; y <= hi; y++) bins.push({ year: y, count: counts.get(y) ?? 0 })
  return bins
}

/** Rows whose release year is selected; rows without a date are dropped. */
export function applyRelease(
  rows: ScoredAnnotation[],
  years: ReleaseYears | null,
): ScoredAnnotation[] {
  if (!years?.length) return rows
  const set = new Set(years)
  return rows.filter((r) => {
    const y = releaseYear(r.row.releaseDate)
    return y != null && set.has(y)
  })
}

/** Runs of consecutive years: [2019, 2021, 2022, 2023] → [[2019, 2019], [2021, 2023]]. */
export function yearRuns(years: readonly number[]): [number, number][] {
  const sorted = [...new Set(years)].sort((a, b) => a - b)
  const runs: [number, number][] = []
  for (const y of sorted) {
    const last = runs[runs.length - 1]
    if (last && y === last[1] + 1) last[1] = y
    else runs.push([y, y])
  }
  return runs
}

/** Short label: `2021–2026`, or `2019, 2021–2023`. */
export function releaseLabel(years: readonly number[]): string {
  return yearRuns(years)
    .map(([a, b]) => (a === b ? String(a) : `${a}–${b}`))
    .join(", ")
}

/** URL form `2019,2021-2023`. */
export function formatReleaseYears(years: ReleaseYears): string {
  return yearRuns(years)
    .map(([a, b]) => (a === b ? String(a) : `${a}-${b}`))
    .join(",")
}

const MAX_URL_YEARS = 200

export function parseReleaseYears(
  raw: string | null | undefined,
): ReleaseYears | null {
  if (!raw) return null
  const out = new Set<number>()
  for (const part of raw.split(",")) {
    const m = /^(\d{4})(?:-(\d{4}))?$/.exec(part.trim())
    if (!m) continue
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    for (let y = Math.min(a, b); y <= Math.max(a, b); y++) {
      out.add(y)
      if (out.size > MAX_URL_YEARS) return null
    }
  }
  return out.size ? [...out].sort((a, b) => a - b) : null
}
