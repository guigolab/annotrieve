import { applyKeep, type ScoredAnnotation } from "@/lib/genes/keep"

/**
 * The dataset of a FASTA download is genes × annotations. The genes come from the search; the
 * annotations come from one of these scopes.
 * - listed: every annotation the list shows now (filters and keep policy applied).
 * - selected: the rows the user ticked.
 * - best: the best annotation of each species among the listed ones.
 */
export type DatasetScope = "listed" | "selected" | "best"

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

/** The annotations of one scope. `pool` holds the rows a user can tick, `selected` their ids. */
export function scopeItems(
  scope: DatasetScope,
  listed: readonly ScoredAnnotation[],
  pool: readonly ScoredAnnotation[],
  selected: ReadonlySet<string>,
): ScoredAnnotation[] {
  if (scope === "listed") return [...listed]
  if (scope === "best") return applyKeep([...listed], "best")
  return pool.filter((item) => selected.has(item.row.annotationId))
}

/** The best annotation of each species among `items`, as ids (to tick them all at once). */
export function bestIds(items: readonly ScoredAnnotation[]): string[] {
  return applyKeep([...items], "best").map((item) => item.row.annotationId)
}

/** "Best per species" only says something new when some species has more than one listed annotation. */
export function bestChangesList(listed: readonly ScoredAnnotation[]): boolean {
  return applyKeep([...listed], "best").length < listed.length
}

/** The names a download asks for: the search's genes, minus the ones switched off. */
export function datasetNames(terms: readonly { id: string; termIndex: number }[], excluded: ReadonlySet<number>): string[] {
  return terms.filter((t) => !excluded.has(t.termIndex)).map((t) => t.id)
}
