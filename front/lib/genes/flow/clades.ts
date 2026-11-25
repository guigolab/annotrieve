import type { DecodedHitRow } from "@/lib/genes/hits"
import { applyKeep, type ScoredAnnotation } from "@/lib/genes/keep"

/**
 * `/hits` only lists annotations that carry at least one gene of the set, so a species is
 * described by k, the number of the set's genes it has (k >= 1). Bands group k so the bar of
 * a clade keeps the same width for a set of 2 genes and of 200.
 */
export interface BandScheme {
  /** One label per band, lowest coverage first. */
  labels: string[]
  /** Lowest k that falls in each band. */
  minK: number[]
  bandOf: (k: number) => number
}

export function bandScheme(termCount: number): BandScheme {
  const n = Math.max(1, termCount)
  if (n === 1) {
    return { labels: ["Has it"], minK: [1], bandOf: () => 0 }
  }
  if (n <= 5) {
    const labels = Array.from({ length: n }, (_, i) => `${i + 1}/${n}`)
    return {
      labels,
      minK: labels.map((_, i) => i + 1),
      bandOf: (k) => Math.min(n, Math.max(1, k)) - 1,
    }
  }
  const labels = ["≤20%", "20–40%", "40–60%", "60–80%", "80–100%"]
  const minK = [1, 2, 3, 4, 5].map((b) => Math.max(1, Math.floor((n * (b - 1)) / 5) + 1))
  return {
    labels,
    minK,
    bandOf: (k) => {
      const share = k / n
      if (share <= 0.2) return 0
      if (share <= 0.4) return 1
      if (share <= 0.6) return 2
      if (share <= 0.8) return 3
      return 4
    },
  }
}

export interface CladeStat {
  /** Species with at least one annotation carrying a gene of the set. */
  species: number
  annotations: number
  /** Species per coverage band. */
  bands: number[]
  /** Sum of k over species (best annotation each), for the mean. */
  sumK: number
}

export function meanShare(stat: CladeStat, termCount: number): number {
  if (!stat.species || termCount <= 0) return 0
  return stat.sumK / stat.species / termCount
}

interface ScoreContext {
  rows: DecodedHitRow[]
  activeTermIdx: Set<number>
  sources: Set<number>
}

function scoreRows(ctx: ScoreContext): { row: DecodedHitRow; k: number }[] {
  const out: { row: DecodedHitRow; k: number }[] = []
  for (const row of ctx.rows) {
    if (!ctx.sources.has(row.source)) continue
    let k = 0
    for (const ti of row.matchedTerms) if (ctx.activeTermIdx.has(ti)) k += 1
    if (k > 0) out.push({ row, k })
  }
  return out
}

export interface CladeStatsOptions extends ScoreContext {
  nodeIds: string[]
  lineageByTaxid: Map<number, Set<string>>
  speciesOf: (taxid: number) => number
  scheme: BandScheme
}

/** Stats for the given clades in one pass over the rows. */
export function computeCladeStats(
  opts: CladeStatsOptions,
): Map<string, CladeStat> {
  const wanted = new Set(opts.nodeIds)
  const out = new Map<string, CladeStat>()
  for (const id of wanted) {
    out.set(id, {
      species: 0,
      annotations: 0,
      bands: opts.scheme.labels.map(() => 0),
      sumK: 0,
    })
  }

  const best = new Map<number, { k: number; taxid: number }>()
  const annsBySpecies = new Map<number, number>()
  for (const { row, k } of scoreRows(opts)) {
    const sp = opts.speciesOf(row.taxid)
    annsBySpecies.set(sp, (annsBySpecies.get(sp) ?? 0) + 1)
    const cur = best.get(sp)
    if (!cur || k > cur.k) best.set(sp, { k, taxid: row.taxid })
  }

  for (const [sp, { k, taxid }] of best) {
    const lineage = opts.lineageByTaxid.get(taxid)
    if (!lineage) continue
    const band = opts.scheme.bandOf(k)
    const anns = annsBySpecies.get(sp) ?? 1
    for (const id of lineage) {
      const stat = out.get(id)
      if (!stat) continue
      stat.species += 1
      stat.annotations += anns
      stat.bands[band] += 1
      stat.sumK += k
    }
  }
  return out
}

export interface SelectionOptions extends ScoreContext {
  selectedNodeIds: Set<string>
  lineageByTaxid: Map<number, Set<string>>
  speciesOf: (taxid: number) => number
  speciesLabel: (taxid: number) => string
  scheme: BandScheme
  /** Keep species whose best annotation falls in this band or above. */
  minBand: number
  /** One annotation per species (most genes, then newest). */
  oneBest: boolean
  /**
   * Keep one species per group at a coarser rank (genus, family, ...). `groupOf` returns the
   * group key for a taxid, or null when it has no ancestor at that rank (then kept as is).
   */
  groupOf: ((taxid: number) => string | null) | null
}

export interface Selection {
  items: { row: DecodedHitRow; k: number }[]
  annotationIds: string[]
  species: number
  /** Genes of the set found across the selected annotations (sum of k). */
  genes: number
}

export function selectAnnotations(opts: SelectionOptions): Selection {
  const minK = opts.scheme.minK[Math.min(opts.minBand, opts.scheme.minK.length - 1)] ?? 1
  let scored: ScoredAnnotation[] = []
  for (const { row, k } of scoreRows(opts)) {
    if (k < minK) continue
    const lineage = opts.lineageByTaxid.get(row.taxid)
    if (!lineage) continue
    let inside = false
    for (const id of opts.selectedNodeIds) {
      if (lineage.has(id)) {
        inside = true
        break
      }
    }
    if (!inside) continue
    scored.push({
      row,
      k,
      speciesId: opts.speciesOf(row.taxid),
      speciesLabel: opts.speciesLabel(row.taxid),
    })
  }

  if (opts.oneBest || opts.groupOf) scored = applyKeep(scored, "best")

  if (opts.groupOf) {
    const byGroup = new Map<string, ScoredAnnotation>()
    const ungrouped: ScoredAnnotation[] = []
    for (const item of scored) {
      const key = opts.groupOf(item.row.taxid)
      if (key == null) {
        ungrouped.push(item)
        continue
      }
      const cur = byGroup.get(key)
      if (!cur || item.k > cur.k) byGroup.set(key, item)
    }
    scored = [...byGroup.values(), ...ungrouped]
  }

  const items = scored.map((s) => ({ row: s.row, k: s.k }))
  return {
    items,
    annotationIds: items.map((i) => i.row.annotationId),
    species: new Set(scored.map((s) => s.speciesId)).size,
    genes: items.reduce((a, i) => a + i.k, 0),
  }
}

/** A selection without the annotations the user unticked. Totals are recomputed. */
export function excludeAnnotations(
  selection: Selection,
  excluded: ReadonlySet<string>,
  speciesOf: (taxid: number) => number,
): Selection {
  if (!excluded.size) return selection
  const items = selection.items.filter((i) => !excluded.has(i.row.annotationId))
  return {
    items,
    annotationIds: items.map((i) => i.row.annotationId),
    species: new Set(items.map((i) => speciesOf(i.row.taxid))).size,
    genes: items.reduce((a, i) => a + i.k, 0),
  }
}

/**
 * Rough server throughput for sequence jobs. It comes from the observed "6,000 annotations
 * with 20 genes each takes about two days", i.e. about 0.7 sequences per second.
 */
export const SEQUENCES_PER_SECOND = 0.7

export type SizeLevel = "small" | "medium" | "large"

/** Seconds a sequence job of this size would take, and how to present it. */
export function sequenceCost(sequences: number): {
  seconds: number
  level: SizeLevel
} {
  const seconds = sequences / SEQUENCES_PER_SECOND
  return {
    seconds,
    level: seconds < 600 ? "small" : seconds < 7200 ? "medium" : "large",
  }
}

export function formatDuration(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} s`
  if (seconds < 5400) return `${Math.round(seconds / 60)} min`
  if (seconds < 172800) return `${(seconds / 3600).toFixed(1)} h`
  return `${(seconds / 86400).toFixed(1)} days`
}

/** "1 sequence", "2 sequences". */
export function plural(n: number, word: string): string {
  return `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`
}
