/** A taxon chosen for include/exclude scoping on the Genes page. */
export interface SelectedTaxon {
  taxid: number
  label: string
}

export function taxidsOf(taxa: SelectedTaxon[]): number[] {
  return taxa.map((t) => t.taxid)
}

/** Build SelectedTaxon list from URL taxids, using labels when available. */
export function taxaFromIds(
  ids: number[],
  labelFor?: (taxid: number) => string | undefined,
): SelectedTaxon[] {
  return ids.map((taxid) => ({
    taxid,
    label: labelFor?.(taxid) ?? String(taxid),
  }))
}

export function sameTaxa(a: SelectedTaxon[], b: SelectedTaxon[]): boolean {
  if (a.length !== b.length) return false
  const ids = new Set(a.map((t) => t.taxid))
  return b.every((t) => ids.has(t.taxid))
}

/**
 * Why `taxon` cannot go on `side` of the scope, or null. A clade inside an excluded one has nothing
 * left, and excluding a clade that holds an included one would cut it away; the picker says so
 * instead of taking the choice. `parentOf` walks the taxonomy up (taxids as strings).
 */
export function scopeBlock(
  taxon: SelectedTaxon,
  side: "include" | "exclude",
  include: readonly SelectedTaxon[],
  exclude: readonly SelectedTaxon[],
  parentOf: (taxid: string) => string | null | undefined,
): string | null {
  const above = (id: number) => {
    const out = new Set<string>()
    for (let p = parentOf(String(id)); p && !out.has(p); p = parentOf(p)) out.add(p)
    return out
  }
  if (side === "include") {
    const up = above(taxon.taxid)
    const cut = exclude.find((t) => t.taxid !== taxon.taxid && up.has(String(t.taxid)))
    return cut ? `${taxon.label} is inside ${cut.label}, which is excluded. Remove ${cut.label} from Exclude to include it.` : null
  }
  const held = include.find((t) => t.taxid !== taxon.taxid && above(t.taxid).has(String(taxon.taxid)))
  return held ? `${taxon.label} contains ${held.label}, which is included. Remove ${held.label} from Include to exclude it.` : null
}
