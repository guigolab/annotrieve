import { getAnnotationGene } from "@/lib/api/xrefs"
import {
  MAX_PINS,
  useCompareStore,
  type TranscriptPin,
} from "@/lib/genes/compare-store"
import { pinInputFromGene } from "@/lib/genes/pin-gene"

/** One selected gene model as written in `sel=`. */
export interface SelectionRef {
  annotationId: string
  localId: number
  transcriptId: string | null
}

/**
 * `annotationId:localId[~transcriptId]`, comma-joined. Annotation ids are hex and local ids
 * integers; a transcript id is URI-encoded so a comma or tilde in it cannot break the list.
 */
export function encodeSelection(pins: readonly TranscriptPin[]): string {
  return pins
    .slice(0, MAX_PINS)
    .map((p) => {
      const base = `${p.annotationId}:${p.localId}`
      // encodeURIComponent leaves `~` alone; escape it so the first `~` stays the separator.
      return p.transcriptId
        ? `${base}~${encodeURIComponent(p.transcriptId).replace(/~/g, "%7E")}`
        : base
    })
    .join(",")
}

export function decodeSelection(raw: string | null | undefined): SelectionRef[] {
  if (!raw?.trim()) return []
  const out: SelectionRef[] = []
  const seen = new Set<string>()
  for (const part of raw.split(",")) {
    const item = part.trim()
    const tilde = item.indexOf("~")
    const ref = tilde < 0 ? item : item.slice(0, tilde)
    const tx = tilde < 0 ? "" : item.slice(tilde + 1)
    if (!ref) continue
    const colon = ref.lastIndexOf(":")
    if (colon <= 0) continue
    const annotationId = ref.slice(0, colon)
    const localId = Number(ref.slice(colon + 1))
    if (!/^[\w-]+$/.test(annotationId) || !Number.isInteger(localId) || localId < 0) continue
    const key = `${annotationId}:${localId}`
    if (seen.has(key)) continue
    seen.add(key)
    let transcriptId: string | null = null
    if (tx) {
      try {
        transcriptId = decodeURIComponent(tx) || null
      } catch {
        transcriptId = null
      }
    }
    out.push({ annotationId, localId, transcriptId })
    if (out.length >= MAX_PINS) break
  }
  return out
}

/** True when the store already holds exactly these models (order aside). */
export function selectionMatches(
  pins: readonly TranscriptPin[],
  refs: readonly SelectionRef[],
): boolean {
  if (pins.length !== refs.length) return false
  const have = new Set(pins.map((p) => `${p.annotationId}:${p.localId}`))
  return refs.every((r) => have.has(`${r.annotationId}:${r.localId}`))
}

/**
 * Rebuild a shared selection: fetch each gene card and replace the store's pins.
 * `speciesOf` names the organism when the annotation is in the current hits.
 */
export async function hydrateSelection(
  refs: readonly SelectionRef[],
  speciesOf: (annotationId: string) => { species: string; source: number } | null,
): Promise<{ restored: number; missing: number }> {
  const results = await Promise.all(
    refs.map(async (ref) => {
      try {
        const gene = await getAnnotationGene(ref.annotationId, ref.localId)
        const who = speciesOf(ref.annotationId)
        const input = pinInputFromGene(
          ref.annotationId,
          who?.species ?? "Unknown organism",
          who?.source ?? 0,
          gene,
          gene.primary_name ?? `gene ${ref.localId}`,
        )
        return input ? { ...input, transcriptId: ref.transcriptId } : null
      } catch {
        return null
      }
    }),
  )
  const inputs = results.filter((r): r is NonNullable<typeof r> => r != null)
  const store = useCompareStore.getState()
  store.setPins([])
  store.pinMany(inputs)
  for (const input of inputs) {
    if (input.transcriptId) {
      store.setPinTranscript(`${input.annotationId}:${input.localId}`, input.transcriptId)
    }
  }
  return { restored: inputs.length, missing: refs.length - inputs.length }
}
