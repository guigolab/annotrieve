import type { ScoredAnnotation } from "@/lib/genes/keep"

/**
 * One line of the table: a species, shown as its best annotation (the first one listed for it),
 * or one of that species' other annotations, shown under it when it is opened.
 */
export type DisplayRow =
  | {
      kind: "species"
      speciesId: number
      /** The annotation the row stands for; clicking the row opens it. */
      item: ScoredAnnotation
      /** The species' other annotations ("+N more"). */
      more: number
      open: boolean
    }
  | { kind: "annotation"; item: ScoredAnnotation }

/**
 * The table's rows: one per species, led by its best annotation. Its other annotations (the rest
 * of the listed ones, then the ones the keep policy left out) follow only when the species is
 * opened.
 */
export function buildSpeciesRows(
  annotations: ScoredAnnotation[],
  othersBySpecies: Map<number, ScoredAnnotation[]>,
  openSpecies: Set<number>,
): DisplayRow[] {
  const groups = new Map<number, ScoredAnnotation[]>()
  for (const item of annotations) {
    const g = groups.get(item.speciesId)
    if (g) g.push(item)
    else groups.set(item.speciesId, [item])
  }
  const out: DisplayRow[] = []
  for (const [speciesId, items] of groups) {
    const rest = [...items.slice(1), ...(othersBySpecies.get(speciesId) ?? [])]
    const open = rest.length > 0 && openSpecies.has(speciesId)
    out.push({ kind: "species", speciesId, item: items[0]!, more: rest.length, open })
    if (open) for (const it of rest) out.push({ kind: "annotation", item: it })
  }
  return out
}
