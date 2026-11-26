import type { CladeCoverage } from "@/lib/api/xrefs"
import { formatShare } from "@/lib/genes/heatmap-layout"
import { formatBp, type LengthCell } from "@/lib/genes/lengths"
import type { CountUnit } from "@/lib/genes/view"

/**
 * How big a clade is, in the count unit, from two independent sources:
 * - `catalogue`: the Annotrieve catalogue (the taxonomy tree)
 * - `indexed` / `named`: the gene index (`/coverage`): GFFs it holds, and those carrying gene
 *   names. Null when the index does not report coverage.
 */
export interface CladeCounts {
  catalogue: number
  indexed: number | null
  named: number | null
}

export function cladeCountsOf(
  catalogue: number,
  coverage: CladeCoverage | undefined,
  unit: CountUnit,
): CladeCounts {
  if (!coverage) return { catalogue, indexed: null, named: null }
  return unit === "species"
    ? { catalogue, indexed: coverage.n_organisms, named: coverage.n_organisms_with_names }
    : { catalogue, indexed: coverage.n_annotations, named: coverage.n_annotations_with_names }
}

/** Sum of disjoint clades, minus the excluded ones inside them (the scope's "All clades"). */
export function scopeCounts(plus: CladeCounts[], minus: CladeCounts[]): CladeCounts {
  const sum = (list: CladeCounts[], key: keyof CladeCounts) =>
    list.reduce<number | null>((acc, c) => (acc == null || c[key] == null ? null : acc + (c[key] as number)), 0)
  const diff = (key: keyof CladeCounts) => {
    const a = sum(plus, key)
    const b = sum(minus, key)
    return a == null || b == null ? null : Math.max(0, a - b)
  }
  return { catalogue: diff("catalogue") ?? 0, indexed: diff("indexed"), named: diff("named") }
}

const fmt = (n: number) => n.toLocaleString("en-US")

function nouns(unit: CountUnit) {
  return unit === "species"
    ? {
        plural: "species",
        named: "species with a GFF carrying gene names",
        indexedNoNames: "in the gene index without a named GFF",
      }
    : {
        plural: "annotations",
        named: "annotations whose GFF carries gene names",
        indexedNoNames: "in the gene index without gene names",
      }
}

/** "1,194 in the gene index without gene names · 2,066 not in the gene index", the parts > 0. */
function breakdown(c: CladeCounts, unit: CountUnit): string | null {
  if (c.indexed == null || c.named == null) return null
  const parts = [
    c.indexed - c.named > 0 ? `${fmt(c.indexed - c.named)} ${nouns(unit).indexedNoNames}` : null,
    c.catalogue - c.indexed > 0 ? `${fmt(c.catalogue - c.indexed)} not in the gene index` : null,
  ].filter(Boolean)
  return parts.length ? parts.join(" · ") : null
}

export interface Described {
  primary: string
  /** Lines, joined with "\n" (tooltips keep the line breaks). */
  secondary: string
}

/** The number under a clade's name: "5,696 / 8,956" (named / catalogue), or the catalogue alone. */
export function cladeSizeText(c: CladeCounts): string {
  return c.named == null ? fmt(c.catalogue) : `${fmt(c.named)} / ${fmt(c.catalogue)}`
}

/** Tooltip of the clade size: what each of the two numbers is, and what is between them. */
export function describeCladeSize(label: string, c: CladeCounts, unit: CountUnit, canOpen: boolean): Described {
  const n = nouns(unit)
  const lines = [
    `${fmt(c.catalogue)} ${n.plural} in Annotrieve`,
    c.named != null ? `${fmt(c.named)} carry gene names in the gene index (${formatShare(c.named, c.catalogue)})` : null,
    breakdown(c, unit),
    canOpen ? "Click to list them" : null,
  ].filter((l): l is string => l != null)
  return { primary: label, secondary: lines.join("\n") }
}

/** A Presence tile: the fraction spelled out, with what sits around its denominator. */
export function describeTile(opts: {
  clade: string
  gene: string
  /** With the name as a gene symbol. */
  found: number
  /** With the name only as an alias. */
  alias: number
  /** The tile's denominator: the clade's named annotations (or species). */
  base: number
  counts: CladeCounts | null
  unit: CountUnit
}): Described {
  const { clade, gene, found, alias, base, counts, unit } = opts
  const n = nouns(unit)
  const primary = `${clade} × ${gene}`
  if (counts?.named === 0 && found === 0 && alias === 0) {
    return {
      primary,
      secondary: `No ${n.plural} of ${clade} carry gene names, so ${gene} cannot be searched here`,
    }
  }
  const rest = counts ? breakdown(counts, unit) : null
  const lines = [
    found > 0 ? `${fmt(found)} ${n.plural} have ${gene} as a gene symbol` : `No ${n.plural} have ${gene} as a gene symbol`,
    `out of ${fmt(base)} ${clade} ${n.named} (${formatShare(found, base)})`,
    counts && rest ? `${clade} has ${fmt(counts.catalogue)} ${n.plural} in Annotrieve: ${rest}` : null,
    alias > 0 ? `+${fmt(alias)} more only as an alias (not counted)` : null,
    found > 0 && alias === 0 ? `Click to list the ${fmt(found)}` : found > 0 || alias > 0 ? "Click to list them" : null,
  ].filter((l): l is string => l != null)
  return { primary, secondary: lines.join("\n") }
}

/** A Length violin: every summary the cell holds, and what it is drawn from. */
export function describeViolin(opts: {
  clade: string
  gene: string
  cell: LengthCell
  bimodal: boolean
  few: boolean
  canOpen: boolean
}): Described {
  const { clade, gene, cell, bimodal, few, canOpen } = opts
  const lines = [
    `Middle half ${formatBp(cell.p25)} – ${formatBp(cell.p75)} · 5th–95th ${formatBp(cell.p5)} – ${formatBp(cell.p95)}`,
    `Range ${formatBp(cell.min)} – ${formatBp(cell.max)} · mean ${formatBp(cell.mean)}`,
    `From ${fmt(cell.n)} annotation${cell.n === 1 ? "" : "s"} with ${gene} as a gene symbol`,
    cell.nMulti > 0
      ? `${formatShare(cell.nMulti, cell.n)} (${fmt(cell.nMulti)}) carry several copies; each counts with their mean length`
      : null,
    bimodal ? "The lengths form two size groups" : null,
    few ? `Only ${fmt(cell.n)}: median and range drawn, no shape` : null,
    canOpen ? "Click to list them, longest first" : null,
  ].filter((l): l is string => l != null)
  return { primary: `${clade} × ${gene} · median ${formatBp(cell.median)}`, secondary: lines.join("\n") }
}
