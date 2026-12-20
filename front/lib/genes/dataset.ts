import { annotationOfRef, type CompareSet } from "@/lib/genes/compare-set"
import type { ScoredAnnotation } from "@/lib/genes/keep"

/**
 * The dataset of a FASTA download is genes × annotations. The genes come from the search; the
 * annotations come from one of these scopes.
 * - listed: every annotation the list shows now (filters and keep policy applied).
 * - selected: the rows the user ticked.
 */
export type DatasetScope = "listed" | "selected"

const NO_TERMS: ReadonlySet<number> = new Set()

/** Term indexes an annotation has, by symbol or by alias (the download includes aliases). */
export function itemTerms(item: ScoredAnnotation): number[] {
  const terms = new Set<number>(item.row.matchedTerms)
  for (const t of item.row.aliasTerms ?? []) terms.add(t)
  return [...terms]
}

/**
 * Sequences these annotations give, one per gene they have, minus the genes the user switched
 * off. Exact for the single-transcript presets; a lower bound with "all transcripts".
 */
export function countSequences(items: readonly ScoredAnnotation[], excluded: ReadonlySet<number> = NO_TERMS): number {
  let n = 0
  for (const item of items) for (const t of itemTerms(item)) if (!excluded.has(t)) n++
  return n
}

/** As `countSequences`, for ticked annotations: a partly ticked one gives one per ticked gene. */
export function countTicked(items: readonly ScoredAnnotation[], set: CompareSet, excluded: ReadonlySet<number> = NO_TERMS): number {
  const genes = new Map<string, number>()
  for (const ref of set.genes) genes.set(annotationOfRef(ref), (genes.get(annotationOfRef(ref)) ?? 0) + 1)
  let n = 0
  for (const item of items) {
    const id = item.row.annotationId
    n += set.ticked.has(id) ? countSequences([item], excluded) : (genes.get(id) ?? 0)
  }
  return n
}

/** Everything the list can show: the listed annotations plus each species' other ones. */
export function poolOf(listed: readonly ScoredAnnotation[], others: ReadonlyMap<number, ScoredAnnotation[]>): ScoredAnnotation[] {
  const seen = new Set<string>()
  const out: ScoredAnnotation[] = []
  for (const item of [...listed, ...[...others.values()].flat()]) {
    const id = item.row.annotationId
    if (seen.has(id)) continue
    seen.add(id)
    out.push(item)
  }
  return out
}

/** `pool` plus the ticked annotations it no longer holds (hidden by the search or a filter). */
export function withTicked(
  pool: ScoredAnnotation[],
  selected: ReadonlySet<string>,
  find: ((ids: ReadonlySet<string>) => ScoredAnnotation[]) | undefined,
): ScoredAnnotation[] {
  if (!selected.size || !find) return pool
  const missing = new Set(selected)
  for (const item of pool) missing.delete(item.row.annotationId)
  return missing.size ? [...pool, ...find(missing)] : pool
}

/** The annotations of one scope. `pool` holds the rows a user can tick, `selected` their ids. */
export function scopeItems(
  scope: DatasetScope,
  listed: readonly ScoredAnnotation[],
  pool: readonly ScoredAnnotation[],
  selected: ReadonlySet<string>,
): ScoredAnnotation[] {
  if (scope === "listed") return [...listed]
  return pool.filter((item) => selected.has(item.row.annotationId))
}

/** The names a download asks for: the search's genes, minus the ones switched off. */
export function datasetNames(terms: readonly { id: string; termIndex: number }[], excluded: ReadonlySet<number>): string[] {
  return terms.filter((t) => !excluded.has(t.termIndex)).map((t) => t.id)
}
