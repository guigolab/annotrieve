import type { HitTerm } from "@/lib/api/xrefs-types"

/** Stable lowercase id of a search term (exact names only: the page never sends a prefix). */
export function termId(term: HitTerm): string {
  return term.name.toLowerCase()
}

/** Label to show for a term. */
export function termLabel(term: HitTerm): string {
  return term.name
}
