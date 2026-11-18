import type { TranscriptPin } from "@/lib/genes/compare-store"
import type {
  SequenceAction,
  SequencesBody,
  SequencesLocus,
} from "@/lib/api/xrefs-types"

export const MAX_SEQUENCES_BUFFER_BP = 10_000

export interface SequencesDownloadParams {
  action: SequenceAction
  bufferBp?: number
  includeExonCoords?: boolean
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.rel = "noopener"
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function clampBufferBp(raw: number | string | null | undefined): number {
  const n = typeof raw === "number" ? raw : Number(raw)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(MAX_SEQUENCES_BUFFER_BP, Math.floor(n))
}

/**
 * Build a `/sequences` body from Compare pins and the resolved transcript map.
 * Returns null when any pin lacks a resolved transcript id.
 */
export function buildSequencesBody(
  pins: readonly TranscriptPin[],
  resolvedTranscripts: Record<string, string | null | undefined>,
  params: SequencesDownloadParams,
): SequencesBody | null {
  if (!pins.length) return null
  const loci: SequencesLocus[] = []
  for (const pin of pins) {
    const transcriptId = resolvedTranscripts[pin.id]
    if (!transcriptId) return null
    loci.push({
      locus_ref: `${pin.annotationId}:${pin.localId}`,
      transcript_id: transcriptId,
    })
  }
  const action = params.action
  const buffer_bp =
    action === "transcript" ? clampBufferBp(params.bufferBp) : 0
  return {
    action,
    loci,
    on_error: "skip",
    buffer_bp,
    include_exon_coords: Boolean(params.includeExonCoords),
  }
}

export function sequencesDownloadReady(
  pins: readonly TranscriptPin[],
  resolvedTranscripts: Record<string, string | null | undefined>,
): boolean {
  return (
    pins.length > 0 &&
    pins.every((pin) => Boolean(resolvedTranscripts[pin.id]))
  )
}
