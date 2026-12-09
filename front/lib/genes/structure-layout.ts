import { cdsLength, type GffInterval, type GffTranscript } from "@/lib/genes/gff"

/** How a structure track places its features. */
export interface StructureLayoutOptions {
  /** `tx`: 5′→3′ (minus strand flipped); `genomic`: as on the chromosome. */
  orient: "tx" | "genomic"
  /** `true`: exons at true length, every intron a fixed width. */
  compressIntrons: boolean
}

/** Width of an intron when introns are compressed, in px. */
export const COMPRESSED_INTRON_PX = 12

export type FeatureKind = "exon" | "intron" | "cds" | "utr"

/** One feature of a transcript, with its place on the track and its numbers. */
export interface TrackFeature {
  kind: FeatureKind
  interval: GffInterval
  x0: number
  x1: number
  /** 1-based number in transcription order (exons and introns). */
  index: number
  /** Count of that kind in the transcript. */
  of: number
  /** CDS only: first and last coding base of this block within the CDS (1-based). */
  cdsFrom?: number
  cdsTo?: number
}

export interface TrackGeometry {
  /** Ends of the backbone line. */
  x0: number
  x1: number
  exons: TrackFeature[]
  introns: TrackFeature[]
  cds: TrackFeature[]
  utrs: TrackFeature[]
  /** Every feature in left-to-right order, for keyboard stepping. */
  ordered: TrackFeature[]
}

/** The scale every track of one view shares. */
export interface StructureScale {
  /** Pixels per bp along the axis (true or exonic bp). */
  pxPerBp: number
  /** Left padding, px. */
  pad: number
  /** Axis maximum in bp (genomic span, or exonic bp when compressed). */
  axisMax: number
}

const sortByStart = (a: GffInterval, b: GffInterval) => a.start - b.start

function len(iv: GffInterval): number {
  return Math.max(0, iv.end - iv.start + 1)
}

/** Exonic bp of a transcript (the axis unit when introns are compressed). */
export function exonicLength(t: GffTranscript): number {
  return t.exons.reduce((s, e) => s + len(e), 0) || Math.max(1, t.end - t.start + 1)
}

/** Introns between consecutive exons (explicit GFF introns are rare; gaps are what draws). */
export function intronGaps(t: GffTranscript): GffInterval[] {
  const exons = [...t.exons].sort(sortByStart)
  const out: GffInterval[] = []
  for (let i = 1; i < exons.length; i++) {
    const start = exons[i - 1]!.end + 1
    const end = exons[i]!.start - 1
    if (end >= start) out.push({ start, end, type: "intron" })
  }
  return out
}

/**
 * Shared scale for a set of transcripts: the longest one fills `drawW`. Compressed, the axis is
 * exonic bp and the widest intron count's fixed gaps are taken off the width first.
 */
export function structureScale(
  transcripts: readonly GffTranscript[],
  drawW: number,
  pad: number,
  opts: StructureLayoutOptions,
): StructureScale {
  if (!opts.compressIntrons) {
    const axisMax = Math.max(1, ...transcripts.map((t) => t.end - t.start + 1))
    return { pxPerBp: drawW / axisMax, pad, axisMax }
  }
  let axisMax = 1
  let maxGaps = 0
  for (const t of transcripts) {
    axisMax = Math.max(axisMax, exonicLength(t))
    maxGaps = Math.max(maxGaps, intronGaps(t).length)
  }
  const usable = Math.max(40, drawW - maxGaps * COMPRESSED_INTRON_PX)
  return { pxPerBp: usable / axisMax, pad, axisMax }
}

/**
 * Where each feature of `t` sits on a track. Positions run from the transcript's 5′ end when
 * `orient` is `tx`, so plus- and minus-strand models read the same way.
 */
export function layoutTranscript(
  t: GffTranscript,
  scale: StructureScale,
  opts: StructureLayoutOptions,
): TrackGeometry {
  const minus = t.strand === "-"
  const flip = opts.orient === "tx" && minus
  const exons = [...t.exons].sort(sortByStart)
  const gaps = intronGaps(t)

  // Genomic position → px. Compressed: walk exons and gaps; true: linear from the start.
  const toX = (pos: number): number => {
    if (!opts.compressIntrons) {
      const rel = flip ? t.end + 1 - pos : pos - t.start
      return scale.pad + rel * scale.pxPerBp
    }
    // Distance along the compressed track from the genomic left end.
    let x = 0
    for (let i = 0; i < exons.length; i++) {
      const e = exons[i]!
      if (pos <= e.end) {
        if (pos >= e.start) x += (pos - e.start) * scale.pxPerBp
        break
      }
      x += len(e) * scale.pxPerBp
      const gap = gaps[i]
      if (gap && pos > e.end && pos < gap.end + 1) {
        x += ((pos - gap.start) / Math.max(1, len(gap))) * COMPRESSED_INTRON_PX
        return place(x)
      }
      if (gap) x += COMPRESSED_INTRON_PX
    }
    return place(x)
  }
  const totalCompressed = exons.reduce((s, e) => s + len(e), 0) * scale.pxPerBp + gaps.length * COMPRESSED_INTRON_PX
  function place(x: number): number {
    return scale.pad + (flip ? totalCompressed - x : x)
  }

  // Feature edges: an interval covers [start, end + 1) in genomic coordinates.
  const span = (iv: GffInterval) => {
    const a = toX(iv.start)
    const b = toX(iv.end + 1)
    return { x0: Math.min(a, b), x1: Math.max(a, b) }
  }

  const txOrder = <T extends GffInterval>(list: T[]) => (minus ? [...list].sort(sortByStart).reverse() : [...list].sort(sortByStart))

  const numbered = (kind: FeatureKind, list: GffInterval[]): TrackFeature[] => {
    const ordered = txOrder(list)
    return ordered.map((iv, i) => ({ kind, interval: iv, ...span(iv), index: i + 1, of: ordered.length }))
  }

  const exonFeatures = numbered("exon", exons)
  const intronFeatures = numbered("intron", gaps)
  const utrFeatures = numbered("utr", t.utrs)

  let cum = 0
  const cdsTotal = cdsLength(t.cds)
  const cdsFeatures = txOrder(t.cds).map((iv, i, all): TrackFeature => {
    const from = cum + 1
    cum += len(iv)
    return { kind: "cds", interval: iv, ...span(iv), index: i + 1, of: all.length, cdsFrom: from, cdsTo: Math.min(cum, cdsTotal) }
  })

  const ends = span({ start: t.start, end: t.end })
  const ordered = [...exonFeatures, ...intronFeatures].sort((a, b) => a.x0 - b.x0)
  return {
    x0: ends.x0,
    x1: ends.x1,
    exons: exonFeatures,
    introns: intronFeatures,
    cds: cdsFeatures,
    utrs: utrFeatures,
    ordered,
  }
}

/** A transcript id without the GFF type prefix (`transcript:`, `mrna:`, `rna:`). */
export function displayTranscriptId(id: string): string {
  return id.replace(/^(transcript:|mrna:|rna:)/i, "")
}

/** Title and lines of the hover card, shared by the gene card's viewer and Selection. */
export function featureCard(
  feature: Pick<TrackFeature, "kind" | "interval" | "index" | "of" | "cdsFrom" | "cdsTo">,
  transcript: Pick<GffTranscript, "id" | "strand" | "seqid" | "cds">,
  opts: { numbered?: boolean; seqid?: string | null } = {},
): { title: string; lines: string[] } {
  const iv = feature.interval
  const kindLabel =
    feature.kind === "cds" ? "CDS" : feature.kind === "utr" ? (iv.utrKind ? `${iv.utrKind} UTR` : "UTR") : feature.kind === "exon" ? "Exon" : "Intron"
  const title =
    opts.numbered && (feature.kind === "exon" || feature.kind === "intron")
      ? `${kindLabel} ${feature.index} of ${feature.of}`
      : opts.numbered && feature.kind === "cds"
        ? `CDS block ${feature.index} of ${feature.of}`
        : kindLabel
  const total = cdsLength(transcript.cds)
  const lines = [
    `${opts.seqid ?? transcript.seqid ?? "?"}:${iv.start.toLocaleString()}-${iv.end.toLocaleString()} (${transcript.strand || "."})`,
    `${len(iv).toLocaleString()} bp${feature.kind === "cds" && iv.phase != null ? ` · phase ${iv.phase}` : ""}`,
    feature.kind === "cds" && feature.cdsFrom != null && feature.cdsTo != null
      ? `CDS bp ${feature.cdsFrom.toLocaleString()}–${feature.cdsTo.toLocaleString()} of ${total.toLocaleString()}`
      : null,
    `Transcript ${displayTranscriptId(transcript.id)}`,
  ].filter((l): l is string => Boolean(l))
  return { title, lines }
}

/** Protein length implied by a CDS, and whether the CDS is a whole number of codons. */
export function codingSummary(t: Pick<GffTranscript, "cds">): { cdsBp: number; aa: number; frameOk: boolean } {
  const cdsBp = cdsLength(t.cds)
  return { cdsBp, aa: Math.floor(cdsBp / 3), frameOk: cdsBp % 3 === 0 }
}

/** The card behind a track's warning sign; null when the CDS is a whole number of codons (or absent). */
export function frameWarning(t: Pick<GffTranscript, "cds" | "strand">): { title: string; lines: string[] } | null {
  const { cdsBp, frameOk } = codingSummary(t)
  if (!cdsBp || frameOk) return null
  const over = cdsBp % 3
  // The CDS block at the 5′ end: a phase of 1 or 2 there says the model begins inside a codon.
  const first = [...t.cds].sort((a, b) => (t.strand === "-" ? b.end - a.end : a.start - b.start))[0]
  const midCodon = first?.phase === "1" || first?.phase === "2"
  return {
    title: "CDS is not a whole number of codons",
    lines: [
      `${cdsBp.toLocaleString("en-US")} bp of CDS: ${over} bp left over after the last full codon.`,
      midCodon
        ? `The GFF starts it at phase ${first.phase}, inside a codon: the 5′ end is likely incomplete.`
        : "Usual causes: a partial model (start or end missing), a frameshift, or an annotation error.",
      "The protein length shown is rounded down.",
    ],
  }
}
