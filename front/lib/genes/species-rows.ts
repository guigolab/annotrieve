import { applyKeep, type ScoredAnnotation } from "@/lib/genes/keep"

/**
 * One line of the table: a species, shown as the best of its listed annotations,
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
  /** Closes a long species' first few other annotations: "Show all N". `item` is the species' lead. */
  | { kind: "rest"; speciesId: number; item: ScoredAnnotation; total: number }

/** An opened species shows this many of its other annotations until "Show all". */
export const FIRST_OTHERS = 5

/**
 * The table's rows: one per species, led by its best annotation. Its other annotations (the rest
 * of the listed ones, then the ones the keep policy left out) follow only when the species is
 * opened.
 *
 * `sortValue` is what the list is sorted by, when it is: the lead is then the best of the
 * annotations that share the first one's value, so "longest first" shows the longest.
 */
export function buildSpeciesRows(
  annotations: ScoredAnnotation[],
  othersBySpecies: Map<number, ScoredAnnotation[]>,
  openSpecies: Set<number>,
  sortValue: (item: ScoredAnnotation) => unknown = () => null,
  showAll: ReadonlySet<number> = new Set(),
): DisplayRow[] {
  const groups = new Map<number, ScoredAnnotation[]>()
  for (const item of annotations) {
    const g = groups.get(item.speciesId)
    if (g) g.push(item)
    else groups.set(item.speciesId, [item])
  }
  const out: DisplayRow[] = []
  for (const [speciesId, items] of groups) {
    const top = sortValue(items[0]!)
    const lead = applyKeep(items.filter((it) => sortValue(it) === top), "best")[0]!
    const rest = [...items.filter((it) => it !== lead), ...(othersBySpecies.get(speciesId) ?? [])]
    const open = rest.length > 0 && openSpecies.has(speciesId)
    out.push({ kind: "species", speciesId, item: lead, more: rest.length, open })
    if (!open) continue
    // One row more than the limit is shown as it is: "Show all" would take that row's place.
    const cut = !showAll.has(speciesId) && rest.length > FIRST_OTHERS + 1
    for (const it of cut ? rest.slice(0, FIRST_OTHERS) : rest) out.push({ kind: "annotation", item: it })
    if (cut) out.push({ kind: "rest", speciesId, item: lead, total: rest.length })
  }
  return out
}
