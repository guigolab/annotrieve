import type { TranscriptPin } from "@/lib/genes/compare-store"
import { XrefsApiError } from "@/lib/api/xrefs"
import type {
  DownloadStatus,
  SequenceAction,
  DownloadBody,
  SequencesLocus,
  TranscriptPreset,
} from "@/lib/api/xrefs-types"

export const MAX_SEQUENCES_BUFFER_BP = 10_000

/** The server never returns more than this many sequences from one download. */
/** The sequence types a flank (`buffer_bp`) applies to: the transcript and the whole span with introns. */
export function usesFlank(action: SequenceAction): boolean {
  return action === "transcript" || action === "genomic"
}

export const MAX_FASTA_SEQUENCES = 5000

/** Which transcript of each gene a gene-level download takes. The server's default is the longest. */
export const FASTA_TRANSCRIPT_CHOICES: { id: TranscriptPreset; label: string; help: string }[] = [
  { id: "longest", label: "Longest", help: "The longest transcript of each gene." },
  { id: "longest_cds", label: "Longest CDS", help: "The transcript with the longest coding sequence." },
  { id: "all", label: "All", help: "Every transcript of each gene, one sequence each." },
]

export interface SequencesDownloadParams {
  action: SequenceAction
  bufferBp?: number
  includeExonCoords?: boolean
  /** Gene-level downloads only (loci and queries); pinned models carry their own transcript. */
  transcript?: TranscriptPreset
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
 * Build a `/downloads` body from the selection and the transcripts the structure view drew.
 * A pin whose transcript is not known yet (its GFF was never drawn) is sent without one, so
 * the server picks its longest transcript. Returns null for an empty selection.
 */
export function buildSequencesBody(
  pins: readonly TranscriptPin[],
  resolvedTranscripts: Record<string, string | null | undefined>,
  params: SequencesDownloadParams,
): DownloadBody | null {
  if (!pins.length) return null
  const loci: SequencesLocus[] = []
  for (const pin of pins) {
    const transcriptId = pin.transcriptId ?? resolvedTranscripts[pin.id]
    const locus_ref = `${pin.annotationId}:${pin.localId}`
    loci.push(transcriptId ? { locus_ref, transcript_id: transcriptId } : { locus_ref })
  }
  const action = params.action
  const buffer_bp =
    usesFlank(action) ? clampBufferBp(params.bufferBp) : 0
  return {
    action,
    loci,
    on_error: "skip",
    buffer_bp,
    include_exon_coords: Boolean(params.includeExonCoords),
  }
}

/** A `/downloads` body for genes of one annotation, from their `local_id`s. */
export function buildLociBody(
  annotationId: string,
  localIds: readonly number[],
  params: SequencesDownloadParams,
): DownloadBody | null {
  if (!localIds.length) return null
  return {
    action: params.action,
    loci: localIds.map((id) => ({ locus_ref: `${annotationId}:${id}` })),
    ...(params.transcript ? { transcript: params.transcript } : {}),
    on_error: "skip",
    buffer_bp: usesFlank(params.action) ? clampBufferBp(params.bufferBp) : 0,
    include_exon_coords: Boolean(params.includeExonCoords),
  }
}

/**
 * A `/downloads` body for the genes of a gene set in some annotations: one gene per name and
 * annotation, picked by the server. `max_genes` makes an over-large request fail the count
 * instead of being cut. Returns null with no names or no annotations.
 */
export function buildQueryBody(
  names: readonly string[],
  annotationIds: readonly string[],
  params: SequencesDownloadParams,
): DownloadBody | null {
  if (!names.length || !annotationIds.length) return null
  return {
    action: params.action,
    query: { names: [...names], annotation_ids: [...annotationIds], alias: "include" },
    ...(params.transcript ? { transcript: params.transcript } : {}),
    max_genes: MAX_FASTA_SEQUENCES,
    on_error: "skip",
    buffer_bp: usesFlank(params.action) ? clampBufferBp(params.bufferBp) : 0,
    include_exon_coords: Boolean(params.includeExonCoords),
  }
}

/** Whole-number percent of genes done, or null while unknown. */
export function downloadPercent(status: DownloadStatus | null): number | null {
  const total = status?.progress.genes_total
  if (!status || !total) return null
  return Math.min(100, Math.round((status.progress.genes_done / total) * 100))
}

function waitText(seconds: number): string {
  if (seconds >= 3600) return `${Math.ceil(seconds / 3600)} hour${seconds > 3600 * 1.5 ? "s" : ""}`
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} minutes`
  return `${seconds} seconds`
}

/** A message a person can act on, from what the API answered to a download request. */
export function downloadErrorMessage(err: unknown): string {
  if (err instanceof XrefsApiError) {
    switch (err.code) {
      case "daily_quota_exceeded":
        return err.retryAfter
          ? `You have used today's downloads. The next one is free in about ${waitText(err.retryAfter)}.`
          : "You have used today's downloads. Try again later."
      case "too_many_active_downloads":
        return "You already have downloads waiting or running. Wait for one to finish."
      case "downloads_queue_full":
      case "downloads_capacity":
        return "The download queue is full. Try again in a few minutes."
      case "too_many_genes":
      case "too_many_sequences":
        return "This selection is more than one download can hold (1,000 sequences). Narrow it and try again."
      case "no_genes_matched":
        return "No gene matches this selection."
    }
    if (err.status === 429 || err.status === 503) {
      return err.retryAfter
        ? `The server is busy. Try again in ${waitText(err.retryAfter)}.`
        : "The server is busy. Try again in a moment."
    }
    return err.detail?.message ?? err.message
  }
  if (err instanceof Error) return err.message
  return "The request failed. Check your connection and try again."
}
