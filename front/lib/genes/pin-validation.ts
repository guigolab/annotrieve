import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { TranscriptPin } from "@/lib/genes/compare-store"

/** What the index says about one pinned gene. */
export type PinVerdict =
  /** Same gene, same place. */
  | { kind: "ok" }
  /** Same gene, but the annotation was rebuilt and it moved: keep the pin, refresh its place. */
  | { kind: "moved"; update: PinPlace }
  /** The annotation or the gene is not in the index, or that id now holds another gene. */
  | { kind: "gone" }
  /** The index could not answer (network, 5xx, 429): the pin stays and is checked again later. */
  | { kind: "unknown" }

export type PinPlace = Pick<TranscriptPin, "seqid" | "geneStart" | "geneEnd" | "strand">

export interface PinCheckResult {
  verdicts: Map<string, PinVerdict>
  gone: TranscriptPin[]
  moved: Map<string, PinPlace>
  /** True when at least one pin could not be checked. */
  incomplete: boolean
}

const lower = (s: string | null | undefined) => (s ?? "").trim().toLowerCase()

/**
 * Is the gene now at this id the gene that was pinned? By source gene id when both sides have one;
 * otherwise by name, or by exact place. A rebuilt index can give a local id to another gene.
 */
export function isSameGene(pin: TranscriptPin, row: AnnotationGeneRow): boolean {
  if (pin.sourceGeneId && row.source_gene_id) return pin.sourceGeneId === row.source_gene_id
  const names = [row.primary_name, ...(row.matches ?? []).map((m) => m.input)].map(lower).filter(Boolean)
  if (names.includes(lower(pin.geneName))) return true
  return row.seqid === pin.seqid && row.start === pin.geneStart && row.end === pin.geneEnd
}

/** The verdict for one pin, from the gene card the index returned for it. */
export function judgePin(pin: TranscriptPin, row: AnnotationGeneRow): PinVerdict {
  if (!isSameGene(pin, row)) return { kind: "gone" }
  const strand = row.strand ?? pin.strand
  if (row.seqid === pin.seqid && row.start === pin.geneStart && row.end === pin.geneEnd && strand === pin.strand) {
    return { kind: "ok" }
  }
  return { kind: "moved", update: { seqid: row.seqid, geneStart: row.start, geneEnd: row.end, strand } }
}

/** A 404 that says the annotation or the gene is not there (a bare 404 from a proxy is not that). */
export function isGoneError(error: unknown): boolean {
  const e = error as { status?: number; code?: string | null } | null
  return e?.status === 404 && (e.code === "gene_not_found" || e.code === "shard_not_found")
}

/**
 * Asks the index about every pin, `concurrency` at a time. `fetchGene` returns the gene card, or
 * throws; only a "not found" error drops a pin, any other failure leaves it as it is.
 */
export async function checkPins(
  pins: readonly TranscriptPin[],
  fetchGene: (annotationId: string, localId: number) => Promise<AnnotationGeneRow>,
  { concurrency = 6, signal }: { concurrency?: number; signal?: AbortSignal } = {},
): Promise<PinCheckResult> {
  const verdicts = new Map<string, PinVerdict>()
  let next = 0
  const worker = async () => {
    while (next < pins.length) {
      if (signal?.aborted) return
      const pin = pins[next++]!
      try {
        verdicts.set(pin.id, judgePin(pin, await fetchGene(pin.annotationId, pin.localId)))
      } catch (error) {
        verdicts.set(pin.id, isGoneError(error) ? { kind: "gone" } : { kind: "unknown" })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, pins.length)) }, worker))
  const gone: TranscriptPin[] = []
  const moved = new Map<string, PinPlace>()
  let incomplete = false
  for (const pin of pins) {
    const v = verdicts.get(pin.id)
    if (!v) incomplete = true
    else if (v.kind === "gone") gone.push(pin)
    else if (v.kind === "moved") moved.set(pin.id, v.update)
    else if (v.kind === "unknown") incomplete = true
  }
  return { verdicts, gone, moved, incomplete }
}

/** "TP53 (Homo sapiens), BRCA1 (Ovis aries), MDM2 (Sus scrofa) and 4 more", for the notice. */
export function describeDropped(pins: readonly TranscriptPin[], shown = 3): string {
  const label = (p: TranscriptPin) => `${p.geneName || `gene ${p.localId}`} (${p.species || "unknown species"})`
  const head = pins.slice(0, shown).map(label)
  const more = pins.length - head.length
  if (more <= 0) return head.length > 1 ? `${head.slice(0, -1).join(", ")} and ${head[head.length - 1]}` : (head[0] ?? "")
  return `${head.join(", ")} and ${more} more`
}
