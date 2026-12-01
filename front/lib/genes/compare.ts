/** Gene models the Compare tab draws at most (one per annotation). Set by what renders smoothly. */
export const COMPARE_MAX = 50

const ID = /^[\w-]{8,64}$/

/** Annotation ids of a `cp=` list: valid ones, once each, up to the limit. */
export function parseComparePicks(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const part of raw.split(",")) {
    const id = part.trim()
    if (!ID.test(id) || seen.has(id)) continue
    seen.add(id)
    out.push(id)
    if (out.length >= COMPARE_MAX) break
  }
  return out
}
