import type { CladeCoverage } from "@/lib/api/xrefs"
import { formatShare } from "@/lib/genes/heatmap-layout"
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

type TaxonParents = ReadonlyMap<string, { parentId: string | null }>

/** Strictly below one of `outer` in the tree. */
function isInside(id: string, outer: ReadonlySet<string>, index: TaxonParents): boolean {
  for (let cur = index.get(id)?.parentId ?? null; cur; cur = index.get(cur)?.parentId ?? null) {
    if (outer.has(cur)) return true
  }
  return false
}

/**
 * What the size of `roots` minus `excluded` is made of: the roots to add up (a root inside
 * another is already counted, an excluded one counts nothing) and the excluded clades to take
 * off (only those inside a root: an exclusion elsewhere takes nothing off).
 */
export function scopeParts(
  roots: readonly string[],
  excluded: readonly string[],
  index: TaxonParents,
): { plus: string[]; minus: string[] } {
  const all = new Set(roots)
  const out = new Set(excluded)
  const plus = [...all].filter((id) => !isInside(id, all, index) && !out.has(id) && !isInside(id, out, index))
  const kept = new Set(plus)
  return { plus, minus: [...out].filter((id) => !isInside(id, out, index) && isInside(id, kept, index)) }
}

/** Sum of disjoint clades, minus the excluded ones inside them (see `scopeParts`). */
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
  /** Of `alias`, from annotations with none of the searched names as a symbol: no clade row lists them. */
  aliasUnlisted?: number
  /** "All clades" only: scope members that sit under none of the rows (a lineage without that rank). */
  outsideRows?: number
  /** The tile's denominator: the clade's named annotations (or species). */
  base: number
  counts: CladeCounts | null
  unit: CountUnit
}): Described {
  const { clade, gene, found, alias, aliasUnlisted = 0, outsideRows = 0, base, counts, unit } = opts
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
    aliasUnlisted > 0
      ? `${fmt(aliasUnlisted)} of them ${aliasUnlisted === 1 ? "has" : "have"} none of your genes as a symbol, so no clade row below counts ${aliasUnlisted === 1 ? "it" : "them"}`
      : null,
    outsideRows > 0
      ? `${fmt(outsideRows)} of the ${fmt(base)} sit in lineages with no row at this grouping, so the rows below add up to less`
      : null,
    found > 0 ? `Click to see the ${fmt(found)} one by one, by length` : null,
  ].filter((l): l is string => l != null)
  return { primary, secondary: lines.join("\n") }
}
