/** Gene name match mode when multiple includeNames are set. */
export type NameMatchMode = "any" | "all"

export interface ListFilterCell {
  taxid: string
  gene: string
}

/**
 * Include-only list filters applied on the Annotations view after
 * Distribution "Show only". Dimensions AND together; values OR within
 * a dimension (except names honour nameMatch).
 */
export interface GenesListFilters {
  includeTaxids: string[]
  includeNames: string[]
  nameMatch: NameMatchMode
  includeCells: ListFilterCell[]
}

export const EMPTY_LIST_FILTERS: GenesListFilters = {
  includeTaxids: [],
  includeNames: [],
  nameMatch: "any",
  includeCells: [],
}

export function listFiltersIsEmpty(f: GenesListFilters): boolean {
  return (
    f.includeTaxids.length === 0 &&
    f.includeNames.length === 0 &&
    f.includeCells.length === 0
  )
}

export function parseNameMatch(
  raw: string | null | undefined,
): NameMatchMode {
  return raw?.trim().toLowerCase() === "all" ? "all" : "any"
}

export function parseCommaList(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return []
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
}
