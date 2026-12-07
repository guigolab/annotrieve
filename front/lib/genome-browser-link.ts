/**
 * Links into the genome browser at a locus: /jbrowse/?accession=…&annotationId=…&loc=seqid:start..end
 * `loc` is a 1-based, inclusive span in JBrowse's own syntax; its seqid is the GFF's, which the
 * browser maps to its sequence names (the seqid may be an accession the browser shows by name).
 */

export interface Locus {
  seqid: string
  start: number
  end: number
}

/** Smallest margin shown on each side of a locus, in bp. */
const MIN_FLANK = 500
/** Margin on each side, as a share of the locus length. */
const FLANK_SHARE = 0.1

export function locString({ seqid, start, end }: Locus): string {
  return `${seqid}:${start}..${end}`
}

/** href (without the app's base path: Next's Link adds it) of the browser opened on a locus. */
export function genomeBrowserHref(opts: { accession: string; annotationId?: string | null; locus?: Locus | null }): string {
  const params = new URLSearchParams({ accession: opts.accession })
  if (opts.annotationId) params.set('annotationId', opts.annotationId)
  if (opts.locus) params.set('loc', locString(opts.locus))
  return `/jbrowse/?${params.toString()}`
}

/**
 * `seqid:start..end` (or `start-end`, commas allowed) -> locus; null when malformed. The seqid
 * may itself hold colons (the coordinates are after the last one).
 */
export function parseLocParam(value: string | null | undefined): Locus | null {
  const text = (value ?? '').trim()
  const match = /^(.+):([\d,]+)(?:\.\.|-)([\d,]+)$/.exec(text)
  if (!match) return null
  const seqid = match[1].trim()
  const a = Number(match[2].replace(/,/g, ''))
  const b = Number(match[3].replace(/,/g, ''))
  if (!seqid || !Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < 1) return null
  return { seqid, start: Math.min(a, b), end: Math.max(a, b) }
}

/** The span to open on: the locus with a margin each side, kept within the sequence. */
export function locusWindow(locus: Locus, sequenceLength?: number | null): { start: number; end: number } {
  const flank = Math.max(MIN_FLANK, Math.round((locus.end - locus.start + 1) * FLANK_SHARE))
  const max = sequenceLength && sequenceLength > 0 ? sequenceLength : Number.MAX_SAFE_INTEGER
  return {
    start: Math.max(1, locus.start - flank),
    end: Math.min(max, locus.end + flank),
  }
}
