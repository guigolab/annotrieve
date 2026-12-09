import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { bestChangesList, bestIds, countSequences, datasetNames, itemTerms, poolOf, scopeItems } from "./dataset"
import type { ScoredAnnotation } from "./keep"

function ann(id: string, speciesId: number, matched: number[], alias: number[] = [], release = "2024-01-01"): ScoredAnnotation {
  return {
    row: { annotationId: id, taxid: speciesId, source: 1, matchedTerms: matched, aliasTerms: alias, releaseDate: release, assemblyName: null },
    k: matched.length,
    speciesId,
    speciesLabel: `sp-${speciesId}`,
  }
}

const A = ann("a", 1, [0, 1, 2])
const B = ann("b", 1, [0], [], "2025-01-01")
const C = ann("c", 2, [0, 1], [2])
const ids = (items: ScoredAnnotation[]) => items.map((i) => i.row.annotationId)

describe("dataset", () => {
  it("counts a sequence per gene an annotation has, aliases included", () => {
    assert.deepEqual(itemTerms(C).sort(), [0, 1, 2])
    assert.equal(countSequences([A, B, C]), 3 + 1 + 3)
  })

  it("leaves out the genes switched off", () => {
    assert.equal(countSequences([A, B, C], new Set([0])), 2 + 0 + 2)
    assert.deepEqual(datasetNames([{ id: "tp53", termIndex: 0 }, { id: "mdm2", termIndex: 1 }], new Set([0])), ["mdm2"])
  })

  it("the pool is the listed annotations and the species' other ones, once each", () => {
    const pool = poolOf([A, C], new Map([[1, [B, A]]]))
    assert.deepEqual(ids(pool), ["a", "c", "b"])
  })

  it("scopes: listed, best per species, and the ticked rows (also ones the list hides)", () => {
    const listed = [A, B, C]
    const pool = poolOf(listed, new Map())
    assert.deepEqual(ids(scopeItems("listed", listed, pool, new Set())), ["a", "b", "c"])
    assert.deepEqual(ids(scopeItems("best", listed, pool, new Set())).sort(), ["a", "c"])
    assert.deepEqual(ids(scopeItems("selected", listed, pool, new Set(["b", "c"]))), ["b", "c"])
    const hidden = poolOf([A], new Map([[1, [B]]]))
    assert.deepEqual(ids(scopeItems("selected", [A], hidden, new Set(["b"]))), ["b"])
  })

  it("best per species picks the one with most genes and says whether it changes the list", () => {
    assert.deepEqual(bestIds([A, B, C]).sort(), ["a", "c"])
    assert.equal(bestChangesList([A, B, C]), true)
    assert.equal(bestChangesList([A, C]), false)
  })
})
