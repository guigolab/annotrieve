import type { ScoredAnnotation } from "@/lib/genes/keep"

/** Annotations the Compare tab draws at most. Their gene slices are read only while on screen. */
export const COMPARE_MAX = 100

const ID = /^[\w-]{8,64}$/

/** Annotation ids of a `cp=` list: valid ones, once each, up to the limit. */
export function parseComparePicks(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(",")) {
    const id = part.trim()
    if (!ID.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= COMPARE_MAX) break
  }
  return out
}

/** How many of the searched genes this annotation has (by symbol or as an alias). */
export function genesIn(item: ScoredAnnotation, termIndexes: readonly number[]): number {
  const matched = new Set(item.row.matchedTerms)
  const alias = new Set(item.row.aliasTerms ?? [])
  return termIndexes.filter((t) => matched.has(t) || alias.has(t)).length
}

export interface CompareSelection {
  /** Annotations drawn: the chosen ones that have a gene, up to the cap. */
  shown: ScoredAnnotation[]
  /** Chosen annotations that have at least one gene, before the cap. */
  withGenes: number
  /** Gene tracks of the annotations drawn, and of all those with a gene. */
  tracks: number
  totalTracks: number
  /** Ids chosen in the link that are not in the current list. */
  unknownPicks: number
}

/**
 * Which annotations Compare draws: the link's picks, else the ticked rows, else the list's own
 * order; only those with at least one of the genes, and at most `COMPARE_MAX`.
 */
export function selectCompare(args: {
  pool: readonly ScoredAnnotation[]
  listed: readonly ScoredAnnotation[]
  picks: readonly string[]
  ticked: ReadonlySet<string>
  termIndexes: readonly number[]
}): CompareSelection {
  const { pool, listed, picks, ticked, termIndexes } = args
  let wanted: readonly ScoredAnnotation[]
  let unknownPicks = 0
  if (picks.length) {
    const byId = new Map(pool.map((i) => [i.row.annotationId, i]))
    wanted = picks.map((id) => byId.get(id)).filter((i): i is ScoredAnnotation => i != null)
    unknownPicks = picks.length - wanted.length
  } else {
    const t = pool.filter((i) => ticked.has(i.row.annotationId))
    wanted = t.length ? t : listed
  }
  const withGene = wanted.filter((i) => genesIn(i, termIndexes) > 0)
  const shown = withGene.slice(0, COMPARE_MAX)
  const count = (xs: readonly ScoredAnnotation[]) => xs.reduce((n, i) => n + genesIn(i, termIndexes), 0)
  return { shown, withGenes: withGene.length, tracks: count(shown), totalTracks: count(withGene), unknownPicks }
}
