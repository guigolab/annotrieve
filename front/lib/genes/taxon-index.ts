import type { FlatTreeNode } from "@/lib/api/taxons"

// One index per loaded tree, shared by whoever asks (the explorer, the scope picker).
const built = new WeakMap<FlatTreeNode[], Map<string, FlatTreeNode>>()

export function buildTaxonIndex(
  flatNodes: FlatTreeNode[],
): Map<string, FlatTreeNode> {
  let index = built.get(flatNodes)
  if (!index) {
    index = new Map(flatNodes.map((n) => [n.id, n] as const))
    built.set(flatNodes, index)
  }
  return index
}
