import { annotationOfRef, fromTokens, type CompareSet } from "@/lib/genes/compare-set"
import { encodeSelection, type PackableSelection } from "@/lib/genes/url-pack"

/** A shared link stays under this many characters: chat apps, mail clients and proxies cut longer ones. */
export const URL_LIMIT = 2000
/** Room kept in front of the query for the host and the path (`https://genome.crg.es/annotrieve/genes/?`). */
export const URL_BASE = 80

/** Characters left for the selection once the rest of the query is written (`&s=` included). */
export const selectionRoom = (restOfQuery: string) => URL_LIMIT - URL_BASE - restOfQuery.length - 3

/** The ticks as a link carries them: the rows ticked, or "every listed row" with the exceptions. */
function candidates(set: CompareSet, listed: readonly string[]): PackableSelection[] {
  const genes = [...set.genes].filter((ref) => !set.ticked.has(annotationOfRef(ref)))
  const out: PackableSelection[] = [{ all: false, ids: [...set.ticked], adds: [], genes }]
  if (listed.length) {
    const inList = new Set(listed)
    out.push({
      all: true,
      ids: listed.filter((id) => !set.ticked.has(id)),
      adds: [...set.ticked].filter((id) => !inList.has(id)),
      genes,
    })
  }
  return out
}

/**
 * The `s=` value for what is ticked: the shorter of the two forms. `omitted` is how many ticks
 * did not fit in `room` (the link then carries none of them, and the page says so).
 */
export function selectionParam(set: CompareSet, listed: readonly string[], room: number): { value: string; omitted: number } {
  const count = set.ticked.size + set.genes.size
  if (!count) return { value: "", omitted: 0 }
  const forms = candidates(set, listed).map(encodeSelection).filter(Boolean)
  const best = forms.sort((a, b) => a.length - b.length)[0]
  return best && best.length <= room ? { value: best, omitted: 0 } : { value: "", omitted: count }
}

/**
 * What a link's "every listed row" does now: `wait` for the list, `drop` (no genes are searched,
 * so there is no list to take every row of), or the ticks, once the list is ready.
 */
export function settleSelection(sel: PackableSelection, hasGenes: boolean, listReady: boolean, listed: readonly string[]): CompareSet | "wait" | "drop" {
  if (!hasGenes) return "drop"
  return listReady ? resolveSelection(sel, listed) : "wait"
}

/** The ticks a link asked for. "Every listed row" is resolved against the rows now listed. */
export function resolveSelection(sel: PackableSelection, listed: readonly string[]): CompareSet {
  if (!sel.all) return fromTokens([...sel.ids, ...sel.genes])
  const left = new Set(sel.ids)
  return fromTokens([...listed.filter((id) => !left.has(id)), ...sel.adds, ...sel.genes])
}
