import type { NodeNameCounts } from "@/lib/genes/heatmap"

/**
 * What a tile's colour is a share of:
 * - `clade`: every annotation (or species) in the clade, matched or not
 * - `matched`: only those that match at least one gene in the set
 */
export const HEATMAP_SHADES = ["clade", "matched"] as const
export type HeatmapShade = (typeof HEATMAP_SHADES)[number]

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
 * One grammar from 1 to 50 genes. Several genes: a tile per gene (share of the clade that has
 * the name); the clade's size sits under its name. One gene: no tiles, a full-width bar per
 * clade instead. Tiles share the width left over, within their tier.
 */
export type HeatmapDensity = "single" | "comfortable" | "compact" | "dense"

export function heatmapDensity(geneCount: number): HeatmapDensity {
  if (geneCount <= 1) return "single"
  if (geneCount <= 6) return "comfortable"
  if (geneCount <= 12) return "compact"
  return "dense"
}

export interface HeatmapLayout {
  density: HeatmapDensity
  taxonW: number
  rowH: number
  /** Space between tiles, both ways. */
  gap: number
  /** Tile width: the width left over shared by the genes, within the tier's limits. */
  cellW: number
  /** Column pitch: `cellW + gap`. */
  stride: number
  /** Tile height. */
  tileH: number
  radius: number
  headerH: number
  rotateHeaders: boolean
  /** Whether tiles print their share: only for a few genes, and only when it fits. */
  showCounts: boolean
  /** Whether the row header has room for the rank line. */
  showRank: boolean
  /** Whether the clade's size is written in its row (a filter panel keeps it in the tooltip). */
  showSize: boolean
  /** Width of the tile columns together (0 for a single gene: the bar says it all). */
  heatW: number
  /** Space before the bar column (0: there is none for several genes). */
  barGap: number
  /** The full-width bar column of a single gene (0 for several genes). */
  barW: number
  /** Longest a track can be (single gene only). */
  trackMax: number
  /** One gene in a bar column too narrow for the label beside the track: the label goes under it. */
  barStacked: boolean
}

interface Tier {
  rowH: number
  gap: number
  maxW: number
  minW: number
  radius: number
}

const TAXON_W = 260
/** Clade column on a phone-width matrix. */
const TAXON_W_NARROW = 140
/** Clade column and tiles of a filter panel with more than three genes: ten genes fit in 400 px. */
const PANEL_TAXON_W = 190
const PANEL_MIN_W = 18
const PANEL_GAP = 2
/** A filter panel's clade rows are one line: the name, with the size in its tooltip. */
const PANEL_ROW_H = 32
/** Below this viewport width the matrix uses the narrow clade column. */
const NARROW_VIEW_W = 640
/** Room for the "1,068 / 2,139" label after a track. */
const HEATMAP_BAR_LABEL_W = 104
const BAR_PAD = 12
/** A bar column narrower than this (a filter panel) stacks the label under the track. */
const BAR_STACK_BELOW = 320
const BAR_MIN = 168
const BAR_MAX = 1400
/** Counts are drawn inside a tile only from this width… */
const COUNT_MIN_W = 56
/** …and only up to this many genes; past it the colour carries the share, the tooltip the number. */
export const COUNTS_MAX_GENES = 4

const TIERS: Record<HeatmapDensity, Tier> = {
  single: { rowH: 44, gap: 4, maxW: 0, minW: 0, radius: 4 },
  comfortable: { rowH: 40, gap: 4, maxW: 200, minW: 56, radius: 4 },
  compact: { rowH: 36, gap: 3, maxW: 120, minW: 40, radius: 3 },
  dense: { rowH: 30, gap: 2, maxW: 74, minW: 40, radius: 2 },
}

const MONO_CHAR_W = 6.9
const COUNT_CHAR_W = 6.6

/**
 * Layout for the on-screen matrix. `viewW` is the scroll viewport's width. Without a measured
 * width (exports, first paint) tiles use their tier's lower size.
 */
export function heatmapLayout(input: {
  geneCount: number
  viewW?: number
  longestName?: number
  /** Characters in the widest count, for deciding whether counts fit in tiles. */
  maxCountChars?: number
  /** A narrow filter panel: the clade column takes what up to three tiles leave over. */
  panel?: boolean
}): HeatmapLayout {
  const { geneCount, viewW = 0, longestName = 8, maxCountChars = 4 } = input
  const density = heatmapDensity(geneCount)
  const count = Math.max(1, geneCount)
  const single = density === "single"
  const packed = Boolean(input.panel) && viewW > 0 && count > 3
  // Rows stay tall enough for the size to sit under the name: beside it, the name has no room.
  const panel = Boolean(input.panel) && !single
  const tier = packed ? { ...TIERS[density], gap: PANEL_GAP, minW: PANEL_MIN_W, rowH: panel ? PANEL_ROW_H : 36 } : panel ? { ...TIERS[density], rowH: PANEL_ROW_H } : TIERS[density]
  const taxonW = input.panel && viewW > 0
    ? Math.max(
        TAXON_W_NARROW,
        packed
          ? Math.min(PANEL_TAXON_W, viewW - 3 * (tier.minW + tier.gap))
          : Math.min(TAXON_W, viewW - (single ? BAR_MIN : count * (tier.minW + tier.gap))),
      )
    : viewW > 0 && viewW < NARROW_VIEW_W ? TAXON_W_NARROW : TAXON_W

  let cellW = single ? 0 : tier.minW
  if (!single && viewW > 0) {
    const room = viewW - taxonW
    const fit = Math.floor(room / count) - tier.gap
    // Past the tier's floor the matrix scrolls sideways instead of shrinking further.
    cellW = Math.max(tier.minW, Math.min(tier.maxW, fit))
  }

  const stride = cellW + tier.gap
  const heatW = single ? 0 : count * stride
  const barGap = 0
  const barW = single
    ? Math.round(
        Math.max(BAR_MIN, Math.min(BAR_MAX, viewW > 0 ? viewW - taxonW : BAR_MIN)),
      )
    : 0

  const barStacked = single && barW < BAR_STACK_BELOW
  const rotateHeaders = density === "dense" || cellW < 56
  const headerH = single
    ? 40
    : rotateHeaders
      ? Math.round(
          Math.max(
            64,
            Math.min(124, Math.min(longestName, 18) * MONO_CHAR_W + 32),
          ),
        )
      : 40

  const showCounts =
    !single &&
    geneCount <= COUNTS_MAX_GENES &&
    cellW >= Math.max(COUNT_MIN_W, Math.ceil(maxCountChars * COUNT_CHAR_W) + 8)

  return {
    density,
    taxonW,
    rowH: tier.rowH,
    gap: tier.gap,
    cellW,
    stride,
    tileH: tier.rowH - tier.gap,
    radius: tier.radius,
    headerH,
    rotateHeaders,
    showCounts,
    showRank: tier.rowH >= 34 && !panel,
    showSize: !panel,
    heatW,
    barGap,
    barW,
    trackMax: single ? Math.max(40, barW - (barStacked ? 0 : HEATMAP_BAR_LABEL_W) - BAR_PAD) : 0,
    barStacked,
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
