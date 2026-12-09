import { annotationOfRef, type CompareSet } from "@/lib/genes/compare-set"
import type { ScoredAnnotation } from "@/lib/genes/keep"

/** Annotations the Compare tab draws at most. Their gene slices are read only while on screen. */
export const COMPARE_MAX = 100

/** Tokens a link carries at most. */
const TOKENS_MAX = 400

const TOKEN = /^[\w-]{8,64}(:\d+)?$/

/** The tokens of a `cp=` list (an annotation id, or `id:localId` for one gene): valid ones, once each. */
export function parseComparePicks(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(",")) {
    const id = part.trim()
    if (!TOKEN.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= TOKENS_MAX) break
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
  /** Annotations drawn, up to the cap: the chosen ones. Nothing chosen, nothing drawn. */
  shown: ScoredAnnotation[]
  /** For annotations chosen gene by gene: which of their genes (local ids). Whole ones are absent. */
  onlyGenes: Map<string, Set<number>>
  /** Gene tracks of the annotations drawn. */
  tracks: number
}

/**
 * What Compare draws: the chosen set (whole annotations and single genes) and nothing else; only
 * annotations that have a gene, at most `COMPARE_MAX`. An empty set draws nothing: the view offers
 * `firstWithGene` as a shortcut instead of filling itself.
 */
export function selectCompare(args: {
  pool: readonly ScoredAnnotation[]
  set: CompareSet
  termIndexes: readonly number[]
}): CompareSelection {
  const { pool, set, termIndexes } = args
  const pickedGenes = new Map<string, Set<number>>()
  for (const ref of set.genes) {
    const id = annotationOfRef(ref)
    if (set.ticked.has(id)) continue
    const set_ = pickedGenes.get(id) ?? new Set<number>()
    set_.add(Number(ref.slice(id.length + 1)))
    pickedGenes.set(id, set_)
  }
  const wanted = pool.filter((i) => set.ticked.has(i.row.annotationId) || pickedGenes.has(i.row.annotationId))
  const withGene = wanted.filter((i) => pickedGenes.has(i.row.annotationId) || genesIn(i, termIndexes) > 0)
  const shown = withGene.slice(0, COMPARE_MAX)
  const onlyGenes = new Map<string, Set<number>>()
  let tracks = 0
  for (const i of shown) {
    const only = pickedGenes.get(i.row.annotationId)
    if (only) {
      onlyGenes.set(i.row.annotationId, only)
      tracks += only.size
    } else tracks += genesIn(i, termIndexes)
  }
  return { shown, onlyGenes, tracks }
}

/** The shortcut for an empty Compare: the list's first annotations that have a searched gene. */
export function firstWithGene(listed: readonly ScoredAnnotation[], termIndexes: readonly number[]): ScoredAnnotation[] {
  return listed.filter((i) => genesIn(i, termIndexes) > 0).slice(0, COMPARE_MAX)
}
