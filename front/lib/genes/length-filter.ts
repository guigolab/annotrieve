import type { IntentRange } from "@/lib/genes/list-intent"
import type { ScoredAnnotation } from "@/lib/genes/keep"

/**
 * The list cut to a gene-length range and sorted by length. The range applies to a species' other
 * annotations ("+N more") too: they can be opened, ticked and downloaded.
 */
export function applyLength<P extends { annotations: ScoredAnnotation[]; othersBySpecies: Map<number, ScoredAnnotation[]> }>(
  pipeline: P,
  lengths: ReadonlyMap<string, { length: number }>,
  range: IntentRange | null,
  sort: "asc" | "desc" | null,
): P {
  if (!range && !sort) return pipeline
  let annotations = pipeline.annotations
  let othersBySpecies = pipeline.othersBySpecies
  if (range) {
    const inside = (it: ScoredAnnotation) => {
      const length = lengths.get(it.row.annotationId)?.length
      return length != null && length >= range.min && length <= range.max
    }
    annotations = annotations.filter(inside)
    othersBySpecies = new Map([...othersBySpecies].map(([id, items]) => [id, items.filter(inside)]))
  }
  if (sort) {
    const sign = sort === "asc" ? 1 : -1
    const len = (it: ScoredAnnotation) => lengths.get(it.row.annotationId)?.length
    // A row with no length ("—" in the list") goes last, whichever way the rest is sorted.
    annotations = [...annotations].sort((a, b) => {
      const la = len(a)
      const lb = len(b)
      if (la == null || lb == null) return la == null ? (lb == null ? 0 : 1) : -1
      return sign * (la - lb)
    })
  }
  return { ...pipeline, annotations, othersBySpecies }
}
