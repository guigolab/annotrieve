import type { FlatTreeNode } from "@/lib/api/taxons"

const EXCLUDE_TAXIDS = new Set(["root", "131567"])

/** Nearest species-rank ancestor, or the organism itself when none exists. */
export function speciesForTaxid(
  taxid: number,
  index: Map<string, FlatTreeNode>,
): { id: number; label: string } {
  let currentId: string | null = String(taxid)
  const self = index.get(currentId)
  while (currentId && !EXCLUDE_TAXIDS.has(currentId)) {
    const node = index.get(currentId)
    if (!node) break
    if ((node.rank || "").toLowerCase() === "species") {
      const id = Number(node.id)
      return {
        id: Number.isFinite(id) ? id : taxid,
        label: node.scientific_name || node.id,
      }
    }
    currentId = node.parentId
  }
  return {
    id: taxid,
    label: self?.scientific_name || String(taxid),
  }
}
