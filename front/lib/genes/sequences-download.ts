import { hasGene, locusRef, type CompareSet } from "@/lib/genes/compare-set"
import type { TranscriptPin } from "@/lib/genes/compare-store"
import { XrefsApiError } from "@/lib/api/xrefs"
import type {
  DownloadEstimate,
  DownloadStatus,
  NcbiStatus,
  SequenceAction,
  DownloadBody,
  SequencesLocus,
  TranscriptPreset,
} from "@/lib/api/xrefs-types"

export const MAX_SEQUENCES_BUFFER_BP = 10_000

/** The server never returns more than this many sequences from one download. */
/** The sequence types a flank (`buffer_bp`) applies to: the transcript and the whole gene. */
export function usesFlank(action: SequenceAction): boolean {
  return action === "transcript" || action === "genomic"
}

export const MAX_FASTA_SEQUENCES = 5000

/** Which transcript of each gene a gene-level download takes. The server's default is the longest. */
export const FASTA_TRANSCRIPT_CHOICES: { id: TranscriptPreset; label: string }[] = [
  { id: "longest", label: "Longest" },
  { id: "longest_cds", label: "Longest CDS" },
  { id: "all", label: "All" },
]

/**
 * What a transcript choice gives for this sequence type. "Longest" is the longest coding sequence
 * for CDS and protein, but the longest spliced transcript for transcript (checked on
 * 2,233 genes: the CDS pick equals "Longest CDS" every time, the transcript pick differs for 386).
 */
export function transcriptHelp(id: TranscriptPreset, action: SequenceAction): string {
  if (id === "longest_cds") return "The transcript with the longest coding sequence."
  if (id === "longest") {
    return action === "cds" || action === "protein"
      ? "The transcript with the longest coding sequence of each gene."
      : "The longest spliced transcript of each gene."
  }
  return "Every transcript of each gene, one sequence each."
}

/** Genomic is the whole gene, start to end (one record per gene), so there is no transcript to choose. */
export function usesTranscript(action: SequenceAction): boolean {
  return action !== "genomic"
}

/** The server counts sequences from the GFFs only up to this many genes. */
const COUNT_MAX_GENES = 1000

/**
 * Genomic needs no dry run: one record per gene, so the genes we already know are the count. Ticked
 * genes were listed one by one (`body.loci`): exact. Otherwise the list's count is a floor (a name
 * with several copies gives more). `ready` is false while there is nothing to download yet.
 */
export function genomicSize(body: DownloadBody | null, listedGenes: number): { count: number; exact: boolean; ready: boolean } {
  const ticked = body?.loci?.length
  return ticked != null ? { count: ticked, exact: true, ready: true } : { count: listedGenes, exact: false, ready: body != null }
}

/**
 * Why the sequence count is only a floor: more genes than the server counts, and a transcript rule
 * that can give several sequences per gene. Null when the count is sound (or the download is refused anyway).
 */
export function uncountedNote(e: DownloadEstimate, transcript: TranscriptPreset | undefined, action: SequenceAction): string | null {
  if (e.over_limit || e.n_sequences != null || !usesTranscript(action) || transcript !== "all") return null
  if ((e.n_genes ?? e.n_genes_at_least) <= COUNT_MAX_GENES) return null
  return (
    e.note ||
    `Sequences not counted for more than ${COUNT_MAX_GENES.toLocaleString()} genes. One gene can give several sequences; a download over ${MAX_FASTA_SEQUENCES.toLocaleString()} sequences is refused after it has started.`
  )
}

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

/** The flank to apply for what is typed: null while the field is empty (mid-edit) or already applied. */
export function flankToCommit(draft: string, current: number | undefined): number | null {
  if (draft === "") return null
  const v = clampBufferBp(draft)
  return v === (current ?? 0) ? null : v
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
  const action = params.action
  const loci: SequencesLocus[] = []
  const seen = new Set<string>()
  for (const pin of pins) {
    const locus_ref = `${pin.annotationId}:${pin.localId}`
    if (action === "genomic") {
      // The whole gene, whatever transcript was pinned: one record per gene.
      if (!seen.has(locus_ref)) loci.push({ locus_ref })
      seen.add(locus_ref)
      continue
    }
    const transcriptId = pin.transcriptId ?? resolvedTranscripts[pin.id]
    loci.push(transcriptId ? { locus_ref, transcript_id: transcriptId } : { locus_ref })
  }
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
    ...(params.transcript && usesTranscript(params.action) ? { transcript: params.transcript } : {}),
    max_genes: MAX_FASTA_SEQUENCES,
    on_error: "skip",
    buffer_bp: usesFlank(params.action) ? clampBufferBp(params.bufferBp) : 0,
    include_exon_coords: Boolean(params.includeExonCoords),
  }
}

/**
 * A `/downloads` body for ticked rows where some genes are unticked: of the genes the search
 * matched (`loci`), only those of a whole-ticked annotation or ticked on their own. Null if none.
 */
export function buildTickedBody(
  loci: readonly { annotation_id: string; local_id: number }[],
  set: CompareSet,
  params: SequencesDownloadParams,
): DownloadBody | null {
  const refs = new Set<string>()
  for (const l of loci) if (hasGene(set, l.annotation_id, l.local_id)) refs.add(locusRef(l.annotation_id, l.local_id))
  if (!refs.size) return null
  return {
    action: params.action,
    loci: [...refs].map((locus_ref) => ({ locus_ref })),
    ...(params.transcript && usesTranscript(params.action) ? { transcript: params.transcript } : {}),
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

const NCBI_DOWN = "NCBI is not answering, so new FASTA downloads are paused. Searches, counts and downloads already prepared still work."

function ncbiDownText(retryAfterS: number | null | undefined): string {
  return retryAfterS && retryAfterS >= 30 ? `${NCBI_DOWN} Try again in about ${waitText(retryAfterS)}.` : NCBI_DOWN
}

/**
 * What to tell the person about NCBI (the server's status object), or null when there is nothing
 * to say (`ok`, `unknown`, or an older server). `degraded` for the server's own limits (rate limit,
 * key) is not an NCBI outage, so it stays mild.
 */
export function ncbiNotice(status: NcbiStatus | null | undefined): { level: "down" | "degraded"; text: string } | null {
  if (status?.status === "down") return { level: "down", text: ncbiDownText(status.retry_after_s) }
  if (status?.status !== "degraded") return null
  const text =
    status.reason === "rate_limited"
      ? "NCBI is limiting this server's requests right now, so FASTA downloads may be slow."
      : status.reason === "api_key_rejected"
        ? "NCBI is not accepting the server's key right now, so FASTA downloads may be slow."
        : "NCBI is slow or returning errors, so FASTA downloads may take longer or fail."
  return { level: "degraded", text }
}

/** A message a person can act on, from what the API answered to a download request. */
export function downloadErrorMessage(err: unknown): string {
  if (err instanceof XrefsApiError) {
    switch (err.code) {
      case "daily_quota_exceeded":
        return err.retryAfter
          ? `You have used today's downloads. The next one is free in about ${waitText(err.retryAfter)}.`
          : "You have used today's downloads. Try again later."
      case "invalid_ncbi_api_key":
      case "ncbi_api_key_rejected":
        return "NCBI did not accept your API key. Check it, or remove it and try again."
      case "ncbi_key_lost":
        return "The server restarted and no longer has your NCBI key. Enter it again if needed, then run it again."
      case "ncbi_key_rate_limited":
        return "Your NCBI key is over its request limit. Try again in a moment."
      case "ncbi_unavailable":
        return ncbiDownText((err.detail?.ncbi as NcbiStatus | undefined)?.retry_after_s ?? err.retryAfter)
      case "ncbi_unreachable":
        return "NCBI could not be reached to check your key. Try again in a moment."
      case "too_many_active_downloads":
        if (err.detail?.lane === "user_key") return "You already have downloads with your NCBI key waiting or running. Wait for one to finish."
        return "You already have downloads waiting or running. Wait for one to finish."
      case "downloads_queue_full":
      case "downloads_capacity":
        return "The download queue is full. Try again in a few minutes."
      case "too_many_genes":
      case "too_many_sequences":
        return `This selection is more than one download can hold (${MAX_FASTA_SEQUENCES.toLocaleString()} sequences). Narrow it and try again.`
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

/** Why the server skips a gene, in words a person can use. */
const SKIP_REASON_TEXT: Record<string, string> = {
  no_cds: "no coding sequence",
  no_transcript: "no transcript with exons",
  filtered_out: "no transcript passed the filters",
  annotation_not_found: "annotation not found",
  locus_not_found: "gene not found",
  window_too_large: "gene too long",
}

/** What a dry run says the FASTA will hold. */
export interface SequenceCount {
  /** Sequences: exact, or a bound when `kind` says so. */
  n: number
  /** exact: counted from the GFFs · at_least: counting stopped or was not done · up_to: genes, some may be skipped. */
  kind: "exact" | "at_least" | "up_to"
  /** Genes the download will skip, with the reason; null when unknown. */
  skipped: number | null
  skipReason: string | null
}

/**
 * The count to show for an estimate. The server counts the sequences when it can (genes without a
 * coding sequence give none, "all transcripts" gives several). An older server, or a request too
 * large to count, only knows the genes: that is a ceiling for one transcript per gene and a floor
 * for all of them.
 */
export function sequenceCount(e: DownloadEstimate, transcript?: TranscriptPreset): SequenceCount {
  if (e.n_sequences != null) {
    const reasons = Object.entries(e.skip_reasons ?? {}).sort((a, b) => b[1] - a[1])
    return {
      n: e.n_sequences,
      kind: "exact",
      skipped: e.n_skipped ?? 0,
      skipReason: reasons.length ? reasons.map(([r]) => SKIP_REASON_TEXT[r] ?? r.replace(/_/g, " ")).join(", ") : null,
    }
  }
  // Counting stopped above the limit: what it had counted is a floor.
  if (e.n_sequences_at_least != null) {
    return { n: e.n_sequences_at_least, kind: "at_least", skipped: null, skipReason: null }
  }
  const genes = e.n_genes ?? e.n_genes_at_least
  return { n: genes, kind: transcript === "all" || !e.complete ? "at_least" : "up_to", skipped: null, skipReason: null }
}

/**
 * Sequences beyond one per listed gene: a gene with several copies in an annotation, or another gene
 * that carries the name as an alias. Zero for a lower bound, or when all transcripts are asked. An "up to" count (the genes the server found, copies included) gives the most it can be.
 */
export function extraSequences(c: SequenceCount, listedGenes: number, transcript?: TranscriptPreset): number {
  if (c.kind === "at_least" || transcript === "all") return 0
  return Math.max(0, c.n - (listedGenes - (c.skipped ?? 0)))
}

/** "41 sequences", "at least 7 sequences", "up to 10 sequences" (or only the number part with `noun: false`). */
export function formatSequenceCount(c: SequenceCount, { noun = true }: { noun?: boolean } = {}): string {
  const prefix = c.kind === "exact" ? "" : c.kind === "at_least" ? "at least " : "up to "
  const word = noun ? ` sequence${c.n === 1 && c.kind === "exact" ? "" : "s"}` : ""
  return `${prefix}${c.n.toLocaleString()}${word}`
}

/** "3 genes skipped: no coding sequence", or null when none are. */
export function skippedNote(c: SequenceCount): string | null {
  if (!c.skipped) return null
  return `${c.skipped.toLocaleString()} gene${c.skipped === 1 ? "" : "s"} skipped${c.skipReason ? `: ${c.skipReason}` : ""}`
}
