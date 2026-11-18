import type { HitTerm } from "@/lib/api/xrefs-types"

/** A prefix term as the server resolved it (`seleno*`). */
export function isPrefixHitTerm(term: HitTerm): boolean {
  return term.kind === "prefix"
}

/**
 * Stable lowercase id of a search term. A prefix term is identified by what the user typed
 * (`seleno*`); the server's `name` for it is only the stem, which could collide with an exact
 * name `seleno`.
 */
export function termId(term: HitTerm): string {
  return isPrefixHitTerm(term)
    ? term.input.trim().toLowerCase()
    : term.name.toLowerCase()
}

/** Label to show for a term. */
export function termLabel(term: HitTerm): string {
  return isPrefixHitTerm(term) ? term.input.trim() : term.name
}
