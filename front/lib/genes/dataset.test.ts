import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { locusRef } from "./compare-set"
import { countSequences, countTicked, datasetNames, itemTerms, poolOf, scopeItems, withTicked } from "./dataset"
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
    assert.deepEqual(ids(scopeItems("selected", listed, pool, new Set(["b", "c"]))), ["b", "c"])
    const hidden = poolOf([A], new Map([[1, [B]]]))
    assert.deepEqual(ids(scopeItems("selected", [A], hidden, new Set(["b"]))), ["b"])
  })

  it("counts a whole ticked annotation's genes and one per single gene of a partly ticked one", () => {
    const set = { ticked: new Set(["a"]), genes: new Set([locusRef("c", 7), locusRef("c", 8)]) }
    assert.equal(countTicked([A, B, C], set), 3 + 0 + 2)
    assert.equal(countTicked([A, B, C], set, new Set([0])), 2 + 0 + 2)
  })

  it("adds back the ticked annotations the pool no longer holds", () => {
    const find = (want: ReadonlySet<string>) => [A, B, C].filter((it) => want.has(it.row.annotationId))
    assert.deepEqual(ids(withTicked([A], new Set(["a", "c"]), find)), ["a", "c"])
    const pool = [A]
    assert.equal(withTicked(pool, new Set(["a"]), find), pool)
    assert.equal(withTicked(pool, new Set(), find), pool)
  })
})
