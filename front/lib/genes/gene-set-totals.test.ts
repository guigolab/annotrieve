import { describe, it } from "node:test"
import assert from "node:assert/strict"

import type { FlatTreeNode } from "@/lib/api/taxons"
import { geneSetTotals, scopeTotal } from "@/lib/genes/gene-set-totals"
import type { DecodedHitRow } from "@/lib/genes/hits"

function row(id: string, taxid: number, matched: number[], alias: number[] = []): DecodedHitRow {
  return { annotationId: id, taxid, source: 1, matchedTerms: matched, releaseDate: null, assemblyName: null, aliasTerms: alias }
}

const index = new Map<string, FlatTreeNode>([
  ["9606", { id: "9606", scientific_name: "Homo sapiens", rank: "species", parentId: "1" } as FlatTreeNode],
  ["10090", { id: "10090", scientific_name: "Mus musculus", rank: "species", parentId: "1" } as FlatTreeNode],
])

describe("geneSetTotals", () => {
  const rows = [
    row("a", 9606, [0, 1]),
    row("b", 9606, [0], [1]),
    row("c", 10090, [1], [0]),
    row("d", 10090, [], [0]),
  ]

  it("counts symbol matches and alias-only annotations apart", () => {
    assert.deepEqual(geneSetTotals(rows, [0, 1], "annotations", index), [
      { found: 2, aliasOnly: 2, aliasOnlyUnlisted: 1 },
      { found: 2, aliasOnly: 1, aliasOnlyUnlisted: 0 },
    ])
  })

  it("in species, a species found by symbol anywhere is never alias-only", () => {
    assert.deepEqual(geneSetTotals(rows, [0, 1], "species", index), [
      { found: 1, aliasOnly: 1, aliasOnlyUnlisted: 0 },
      { found: 2, aliasOnly: 0, aliasOnlyUnlisted: 0 },
    ])
  })

  it("names the alias-only annotations that no clade row can list (no symbol hit at all)", () => {
    // d has only aliases, so the tree built from annotations with a symbol hit never shows it
    const [tp53] = geneSetTotals(rows, [0], "annotations", index)
    assert.equal(tp53!.aliasOnly - tp53!.aliasOnlyUnlisted, 1)
  })

  it("scope total ignores rows matched only through an alias", () => {
    assert.equal(scopeTotal(rows, "annotations", index), 3)
    assert.equal(scopeTotal(rows, "species", index), 2)
  })
})
