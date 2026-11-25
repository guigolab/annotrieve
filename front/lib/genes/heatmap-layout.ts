import type { NodeNameCounts } from "@/lib/genes/heatmap"

/**
 * What a tile's colour is a share of:
 * - `clade`: every annotation (or species) in the clade, matched or not
 * - `matched`: only those that match at least one gene in the set
 */
export const HEATMAP_SHADES = ["clade", "matched"] as const
export type HeatmapShade = (typeof HEATMAP_SHADES)[number]
export const DEFAULT_HEATMAP_SHADE: HeatmapShade = "clade"

/** Denominator for a tile's colour. */
export function shadeBase(
  shade: HeatmapShade,
  matchedAny: number,
  cladeTotal: number,
): number {
  return shade === "clade" ? cladeTotal : matchedAny
}

/**
 * Clade totals come from the taxon tree and the matched counts from the hits, so they
 * can disagree by a few records. A clade can never hold fewer than it matched.
 */
export function reconcileTotals(
  rowCounts: readonly NodeNameCounts[],
  totals: readonly number[],
): number[] {
  return rowCounts.map((counts, i) => Math.max(totals[i] ?? 0, counts.n))
}

/** Rounded whole percent; `<1` for a non-zero share that would round to 0. */
export function formatShare(part: number, whole: number): string {
  if (whole <= 0 || part <= 0) return "0%"
  const pct = (part / whole) * 100
  if (pct < 1) return "<1%"
  return `${Math.round(pct)}%`
}

/**
 * One grammar from 1 to 50 genes: a tile per gene (coloured by share of the clade) and a
 * clade bar on the right (clade total as the track, matches as the fill). Only the tile
 * size changes with the gene count, and the bar takes whatever width is left over.
 */
export type HeatmapDensity = "single" | "comfortable" | "compact" | "dense"

export function heatmapDensity(geneCount: number): HeatmapDensity {
  if (geneCount <= 1) return "single"
  if (geneCount <= 6) return "comfortable"
  if (geneCount <= 24) return "compact"
  return "dense"
}

export interface HeatmapLayout {
  density: HeatmapDensity
  taxonW: number
  rowH: number
  /** Space between tiles, both ways. */
  gap: number
  /** Tile width. Tiles never grow past their tier, they only shrink to fit. */
  cellW: number
  /** Column pitch: `cellW + gap`. */
  stride: number
  /** Tile height. */
  tileH: number
  radius: number
  headerH: number
  rotateHeaders: boolean
  /** Whether the counts fit inside tiles. */
  showCounts: boolean
  /** Whether the row header has room for the rank line. */
  showRank: boolean
  /** Width of the tile columns together (0 for a single gene: the bar says it all). */
  heatW: number
  /** Space between the tiles and the clade bar. */
  barGap: number
  /** Width of the clade bar column; it absorbs the leftover width. */
  barW: number
  /** Longest a track can be (the largest clade). */
  trackMax: number
}

interface Tier {
  rowH: number
  gap: number
  maxW: number
  minW: number
  radius: number
}

const TAXON_W = 208
/** Room for the "1,068 / 2,139" label after a track. */
export const HEATMAP_BAR_LABEL_W = 104
const BAR_PAD = 12
const BAR_MIN = 168
const BAR_MAX = 1400
const BAR_GAP = 16

const TIERS: Record<HeatmapDensity, Tier> = {
  single: { rowH: 44, gap: 4, maxW: 0, minW: 0, radius: 4 },
  comfortable: { rowH: 40, gap: 3, maxW: 64, minW: 40, radius: 4 },
  compact: { rowH: 34, gap: 3, maxW: 40, minW: 20, radius: 3 },
  dense: { rowH: 28, gap: 2, maxW: 18, minW: 14, radius: 2 },
}

const MONO_CHAR_W = 6.9
const COUNT_CHAR_W = 6.6

/**
 * Layout for the on-screen matrix. `viewW` is the scroll viewport's width. Tiles keep
 * their tier's size and only shrink when the matrix would not leave the clade bar its
 * minimum; the bar column takes the rest.
 */
export function heatmapLayout(input: {
  geneCount: number
  viewW?: number
  longestName?: number
  /** Characters in the widest count, for deciding whether counts fit in tiles. */
  maxCountChars?: number
}): HeatmapLayout {
  const { geneCount, viewW = 0, longestName = 8, maxCountChars = 4 } = input
  const density = heatmapDensity(geneCount)
  const tier = TIERS[density]
  const count = Math.max(1, geneCount)
  const single = density === "single"

  let cellW = tier.maxW
  if (!single && viewW > 0) {
    const room = viewW - TAXON_W - BAR_GAP - BAR_MIN
    const fit = Math.floor(room / count) - tier.gap
    // Past the tier's floor the matrix scrolls sideways instead of shrinking further.
    cellW = Math.max(tier.minW, Math.min(tier.maxW, fit))
  }
  // Without a measured width (exports, first paint) use the tier's own size.

  const stride = cellW + tier.gap
  const heatW = single ? 0 : count * stride
  const barGap = single ? 0 : BAR_GAP
  const rest = viewW > 0 ? viewW - TAXON_W - heatW - barGap : BAR_MIN
  const barW = Math.round(Math.max(BAR_MIN, Math.min(BAR_MAX, rest)))

  const rotateHeaders = density === "compact" || density === "dense"
  const headerH = single
    ? 40
    : rotateHeaders
      ? Math.round(
          Math.max(
            64,
            Math.min(124, Math.min(longestName, 18) * MONO_CHAR_W + 32),
          ),
        )
      : 52

  const showCounts =
    !single &&
    density !== "dense" &&
    cellW >= Math.ceil(maxCountChars * COUNT_CHAR_W) + 8

  return {
    density,
    taxonW: TAXON_W,
    rowH: tier.rowH,
    gap: tier.gap,
    cellW,
    stride,
    tileH: tier.rowH - tier.gap,
    radius: tier.radius,
    headerH,
    rotateHeaders,
    showCounts,
    showRank: tier.rowH >= 34,
    heatW,
    barGap,
    barW,
    trackMax: Math.max(40, barW - HEATMAP_BAR_LABEL_W - BAR_PAD),
  }
}

/** Track length for a clade: its size against the biggest clade, with a floor so tiny clades show. */
export function trackLength(
  total: number,
  maxTotal: number,
  trackMax: number,
): number {
  if (maxTotal <= 0 || total <= 0) return 0
  return Math.max(10, Math.round((trackMax * total) / maxTotal))
}

/** Fill length inside a track: the matched share, never invisible when something matched. */
export function fillLength(matched: number, total: number, track: number): number {
  if (total <= 0 || matched <= 0) return 0
  return Math.max(2, Math.min(track, Math.round((track * matched) / total)))
}
