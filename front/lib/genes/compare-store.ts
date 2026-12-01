import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

export const MAX_PINS = 40

export interface TranscriptPin {
  /** Stable key: `${annotationId}:${localId}` */
  id: string
  annotationId: string
  localId: number
  species: string
  source: number
  geneName: string
  /**
   * Lowercased queried / matched names that identify this pin in the
   * Annotations table (covers alias hits).
   */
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

/** A pin as persisted by an older or damaged store: keep it only if it can still be used. */
export function sanitizePins(raw: unknown): TranscriptPin[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: TranscriptPin[] = []
  for (const p of raw as Partial<TranscriptPin>[]) {
    if (!p || typeof p.annotationId !== "string" || !p.annotationId || !Number.isInteger(p.localId)) continue
    const id = pinIdFor(p.annotationId, p.localId as number)
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      annotationId: p.annotationId,
      localId: p.localId as number,
      species: typeof p.species === "string" ? p.species : "",
      source: typeof p.source === "number" ? p.source : 0,
      geneName: typeof p.geneName === "string" ? p.geneName : "",
      queryNames: Array.isArray(p.queryNames) ? p.queryNames.filter((n): n is string => typeof n === "string") : [],
      seqid: typeof p.seqid === "string" ? p.seqid : "",
      geneStart: typeof p.geneStart === "number" ? p.geneStart : 0,
      geneEnd: typeof p.geneEnd === "number" ? p.geneEnd : 0,
      strand: typeof p.strand === "string" ? p.strand : ".",
      sourceGeneId: typeof p.sourceGeneId === "string" ? p.sourceGeneId : null,
      transcriptId: typeof p.transcriptId === "string" ? p.transcriptId : null,
      viaAlias: Boolean(p.viaAlias),
    })
    if (out.length >= MAX_PINS) break
  }
  return out
}

function toPin(input: PinGeneInput): TranscriptPin {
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
  }
}

interface CompareState {
  pins: TranscriptPin[]
  /** The index version (`data_version`) the pins were last checked against; null = never. */
  validatedVersion: string | null
  /**
   * After checking the pins against the index: drop `dropIds`, refresh the place of `moved`
   * ones. Works on the current pins by id, so a pin added meanwhile is untouched.
   */
  applyValidation: (
    dropIds: readonly string[],
    moved: ReadonlyMap<string, Pick<TranscriptPin, "seqid" | "geneStart" | "geneEnd" | "strand">>,
    version: string | null,
  ) => void
  /**
   * Transcript the structure view drew for each pin (`pin.transcriptId`, or the longest it
   * picked). Kept here so the header Download sends what was drawn from any level.
   */
  resolved: Record<string, string | null>
  setResolved: (map: Record<string, string | null>) => void
  pinGene: (input: PinGeneInput) => boolean
  pinMany: (inputs: PinGeneInput[]) => { added: number; truncated: boolean }
  unpin: (id: string) => void
  unpinMatching: (annotationId: string, name: string) => number
  togglePin: (input: PinGeneInput) => boolean
  setPinTranscript: (id: string, transcriptId: string | null) => void
  setPins: (pins: TranscriptPin[]) => void
  clearPins: () => void
}

export const useCompareStore = create<CompareState>()(
  persist(
    (set, get) => ({
  pins: [],
  validatedVersion: null,
  applyValidation: (dropIds, moved, version) => {
    const drop = new Set(dropIds)
    const pins = get()
      .pins.filter((p) => !drop.has(p.id))
      .map((p) => (moved.has(p.id) ? { ...p, ...moved.get(p.id)! } : p))
    set({ pins, validatedVersion: version })
  },
  resolved: {},

  setResolved: (map) => {
    const prev = get().resolved
    const keys = Object.keys(map)
    if (
      keys.length === Object.keys(prev).length &&
      keys.every((k) => prev[k] === map[k])
    ) {
      return
    }
    set({ resolved: map })
  },

  pinGene: (input) => {
    const id = pinIdFor(input.annotationId, input.localId)
    const { pins } = get()
    if (pins.some((p) => p.id === id)) return true
    if (pins.length >= MAX_PINS) return false
    set({ pins: [...pins, toPin(input)] })
    return true
  },

  pinMany: (inputs) => {
    const { pins } = get()
    const byId = new Map(pins.map((p) => [p.id, p]))
    let added = 0
    let truncated = false
    for (const input of inputs) {
      const id = pinIdFor(input.annotationId, input.localId)
      if (byId.has(id)) continue
      if (byId.size >= MAX_PINS) {
        truncated = true
        break
      }
      byId.set(id, toPin(input))
      added += 1
    }
    if (added > 0) set({ pins: [...byId.values()] })
    return { added, truncated }
  },

  unpin: (id) => {
    set({ pins: get().pins.filter((p) => p.id !== id) })
  },

  unpinMatching: (annotationId, name) => {
    const needle = name.trim().toLowerCase()
    const before = get().pins
    const next = before.filter((p) => {
      if (p.annotationId !== annotationId) return true
      if (p.geneName.toLowerCase() === needle) return false
      return !p.queryNames.some((n) => n === needle)
    })
    const removed = before.length - next.length
    if (removed > 0) set({ pins: next })
    return removed
  },

  togglePin: (input) => {
    const id = pinIdFor(input.annotationId, input.localId)
    if (get().pins.some((p) => p.id === id)) {
      get().unpin(id)
      return true
    }
    return get().pinGene(input)
  },

  setPinTranscript: (id, transcriptId) => {
    set({
      pins: get().pins.map((p) =>
        p.id === id ? { ...p, transcriptId } : p,
      ),
    })
  },

  setPins: (pins) => set({ pins: [...pins] }),

  clearPins: () => set({ pins: [] }),
    }),
    {
      name: "annotrieve.genes.selection",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Only the selection itself; resolved transcripts are recomputed from the GFF.
      partialize: (state) => ({ pins: state.pins, validatedVersion: state.validatedVersion }),
      // Whatever is in localStorage (an older build, a hand edit) is cleaned before it is used.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as { pins?: unknown; validatedVersion?: unknown }
        return {
          ...current,
          pins: sanitizePins(p.pins),
          validatedVersion: typeof p.validatedVersion === "string" ? p.validatedVersion : null,
        }
      },
    },
  ),
)
