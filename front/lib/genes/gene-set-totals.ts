import type { FlatTreeNode } from "@/lib/api/taxons"
import type { DecodedHitRow } from "@/lib/genes/hits"
import { speciesForTaxid } from "@/lib/genes/species"
import type { CountUnit } from "@/lib/genes/view"

/** One gene's totals over the whole scope, for the pinned "All clades" rows. */
export interface GeneTotal {
  /** Annotations (or species) whose GFF has the name as a gene symbol. */
  found: number
  /** Annotations (or species) that have it only as an alias, never as a symbol. */
  aliasOnly: number
  /**
   * Of `aliasOnly`, those from an annotation that has none of the searched names as a symbol. The
   * clade rows list only annotations with at least one symbol hit, so no clade row counts these.
   */
  aliasOnlyUnlisted: number
}

/**
 * Per active term: how many annotations (or species) have it, and how many only as an alias.
 * A species counts as found when any of its annotations has the symbol; it counts as alias-only
 * when none does but at least one has the alias.
 */
export function geneSetTotals(
  rows: readonly DecodedHitRow[],
  termIndexes: readonly number[],
  unit: CountUnit,
  taxonIndex: Map<string, FlatTreeNode>,
): GeneTotal[] {
  const col = new Map(termIndexes.map((ti, i) => [ti, i]))
  const found = termIndexes.map(() => new Set<number | string>())
  const alias = termIndexes.map(() => new Set<number | string>())
  const aliasListed = termIndexes.map(() => new Set<number | string>())
  const speciesCache = new Map<number, number>()
  const keyOf = (row: DecodedHitRow): number | string => {
    if (unit === "annotations") return row.annotationId
    let id = speciesCache.get(row.taxid)
    if (id == null) {
      id = speciesForTaxid(row.taxid, taxonIndex).id
      speciesCache.set(row.taxid, id)
    }
    return id
  }
  for (const row of rows) {
    const key = keyOf(row)
    const listed = row.matchedTerms.length > 0
    for (const ti of row.matchedTerms) {
      const i = col.get(ti)
      if (i != null) found[i]!.add(key)
    }
    for (const ti of row.aliasTerms ?? []) {
      const i = col.get(ti)
      if (i == null) continue
      alias[i]!.add(key)
      if (listed) aliasListed[i]!.add(key)
    }
  }
  return termIndexes.map((_, i) => {
    let aliasOnly = 0
    let aliasOnlyUnlisted = 0
    for (const key of alias[i]!) {
      if (found[i]!.has(key)) continue
      aliasOnly += 1
      if (!aliasListed[i]!.has(key)) aliasOnlyUnlisted += 1
    }
    return { found: found[i]!.size, aliasOnly, aliasOnlyUnlisted }
  })
}

/** Distinct annotations (or species) in the scope that carry at least one name of the set. */
export function scopeTotal(
  rows: readonly DecodedHitRow[],
  unit: CountUnit,
  taxonIndex: Map<string, FlatTreeNode>,
): number {
  if (unit === "annotations") return rows.filter((r) => r.matchedTerms.length > 0).length
  const species = new Set<number>()
  for (const row of rows) {
    if (row.matchedTerms.length) species.add(speciesForTaxid(row.taxid, taxonIndex).id)
  }
  return species.size
}
