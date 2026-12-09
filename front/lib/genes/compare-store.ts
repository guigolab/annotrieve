import { create } from "zustand"

/** One gene model on the Compare tab: a gene in one annotation, with the transcript drawn for it. */
export interface TranscriptPin {
  /** Stable key: `${annotationId}:${localId}` */
  id: string
  annotationId: string
  localId: number
  species: string
  source: number
  geneName: string
  /** Lowercased queried / matched names of the gene. */
  queryNames: string[]
  seqid: string
  geneStart: number
  geneEnd: number
  strand: string
  sourceGeneId: string | null
  /** null = use longest; otherwise a user-picked transcript id */
  transcriptId: string | null
  /** The gene carries the queried name only as an alias (drawn hollow, ▢). */
  viaAlias?: boolean
  /** The gene record's type and biotype: what it is before its GFF slice is read. */
  featureType?: string | null
  biotype?: string | null
}

export function pinIdFor(annotationId: string, localId: number): string {
  return `${annotationId}:${localId}`
}

export type PinGeneInput = Omit<
  TranscriptPin,
  "id" | "transcriptId" | "queryNames"
> & {
  transcriptId?: string | null
  queryNames?: string[]
}

function normalizeQueryNames(
  input: Pick<PinGeneInput, "geneName" | "queryNames">,
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of [
    ...(input.queryNames ?? []),
    input.geneName,
  ]) {
    const id = raw.trim().toLowerCase()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function toPin(input: PinGeneInput): TranscriptPin {
  return {
    id: pinIdFor(input.annotationId, input.localId),
    annotationId: input.annotationId,
    localId: input.localId,
    species: input.species,
    source: input.source,
    geneName: input.geneName,
    queryNames: normalizeQueryNames(input),
    seqid: input.seqid,
    geneStart: input.geneStart,
    geneEnd: input.geneEnd,
    strand: input.strand,
    sourceGeneId: input.sourceGeneId,
    transcriptId: input.transcriptId ?? null,
    viaAlias: input.viaAlias ?? false,
    featureType: input.featureType ?? null,
    biotype: input.biotype ?? null,
  }
}

interface CompareState {
  /** The models the Compare tab is drawing now; the downloads read them. Not persisted. */
  pins: TranscriptPin[]
  /**
   * Transcript drawn for each model (`transcriptId`, or the longest it picked), so a download
   * sends what was drawn.
   */
  resolved: Record<string, string | null>
  setResolved: (map: Record<string, string | null>) => void
  setPins: (pins: TranscriptPin[]) => void
}

export const useCompareStore = create<CompareState>()((set, get) => ({
  pins: [],
  resolved: {},
  setResolved: (map) => {
    const prev = get().resolved
    const keys = Object.keys(map)
    if (keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === map[k])) return
    set({ resolved: map })
  },
  setPins: (pins) => set({ pins }),
}))
