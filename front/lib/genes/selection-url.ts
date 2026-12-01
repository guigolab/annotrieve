import { listAnnotationsByMd5Checksums } from "@/lib/api/annotations"
import { getAnnotationGene } from "@/lib/api/xrefs"
import {
  MAX_PINS,
  useCompareStore,
  type TranscriptPin,
} from "@/lib/genes/compare-store"
import { pinInputFromGene } from "@/lib/genes/pin-gene"
import { decodeModels, encodeModels } from "@/lib/genes/url-pack"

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
  const models = pins.slice(0, MAX_PINS).map((p) => ({
    annotationId: p.annotationId,
    localId: p.localId,
    transcriptId: p.transcriptId,
  }))
  return encodeModels(models, (m) => {
    const base = `${m.annotationId}:${m.localId}`
    // encodeURIComponent leaves `~` alone; escape it so the first `~` stays the separator.
    return m.transcriptId ? `${base}~${encodeURIComponent(m.transcriptId).replace(/~/g, "%7E")}` : base
  })
}

export function decodeSelection(raw: string | null | undefined): SelectionRef[] {
  if (!raw?.trim()) return []
  const packed = decodeModels(raw.trim())
  if (packed) return packed.slice(0, MAX_PINS)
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

const SOURCE_CODE: Record<string, number> = { Ensembl: 1, GenBank: 2, RefSeq: 3 }

/** Organism and source of annotations, in one request: a gene card does not say whose it is. */
async function organismsOf(ids: string[]): Promise<Map<string, { species: string; source: number }>> {
  const out = new Map<string, { species: string; source: number }>()
  if (!ids.length) return out
  try {
    const res = (await listAnnotationsByMd5Checksums(ids)) as {
      results?: { annotation_id?: string; organism_name?: string; source_file_info?: { database?: string; source_database?: string } }[]
    }
    for (const r of res.results ?? []) {
      if (r.annotation_id && r.organism_name) {
        out.set(r.annotation_id, { species: r.organism_name, source: SOURCE_CODE[r.source_file_info?.database ?? r.source_file_info?.source_database ?? ""] ?? 0 })
      }
    }
  } catch {
    // Without names the pins say "Unknown organism"; they still work.
  }
  return out
}

/**
 * Pin a shared selection: fetch each gene card, then add the models to the pins or (`replace`)
 * make them the pins. `speciesOf` names the organism when the annotation is in the current hits;
 * otherwise the gene card's own organism is used.
 */
export async function hydrateSelection(
  refs: readonly SelectionRef[],
  speciesOf: (annotationId: string) => { species: string; source: number } | null,
  mode: "add" | "replace" = "replace",
): Promise<{ restored: number; missing: number }> {
  const known = await organismsOf([...new Set(refs.map((r) => r.annotationId))])
  const results = await Promise.all(
    refs.map(async (ref) => {
      try {
        const gene = await getAnnotationGene(ref.annotationId, ref.localId)
        const who = speciesOf(ref.annotationId) ?? known.get(ref.annotationId) ?? null
        const input = pinInputFromGene(
          ref.annotationId,
          who?.species ?? gene.organism_name ?? "Unknown organism",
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
  // One store update: the pinned transcripts travel in the inputs.
  const store = useCompareStore.getState()
  if (mode === "replace") store.setPins([])
  const { added } = store.pinMany(inputs)
  // `restored` counts the models newly pinned; one already pinned is not counted again.
  return { restored: added, missing: refs.length - inputs.length }
}
