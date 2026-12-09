import type { HitTerm } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"

/**
 * The gene columns in the order the names were typed (the server may answer in another), each
 * shown as typed ("TP53"): requests are case-folded, so the server echoes "tp53". Names the
 * server matched under another spelling (an alias) keep the server's name and go last.
 */
export function orderTermsAsTyped(
  activeTerms: readonly ResolvedTerm[],
  queryNames: readonly string[],
  hitTerms: readonly HitTerm[] | undefined,
): ResolvedTerm[] {
  const typed = queryNames.map((n) => n.trim())
  const lower = typed.map((n) => n.toLowerCase())
  const indexOf = (t: ResolvedTerm) => lower.indexOf(hitTerms?.[t.termIndex]?.input?.trim().toLowerCase() ?? t.id)
  const rank = (t: ResolvedTerm) => {
    const i = indexOf(t)
    return i < 0 ? lower.length : i
  }
  return [...activeTerms]
    .sort((a, b) => rank(a) - rank(b))
    .map((t) => {
      const i = indexOf(t)
      return i >= 0 && lower[i] === t.name.toLowerCase() ? { ...t, name: typed[i]! } : t
    })
}
