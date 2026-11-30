import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ScoredAnnotation } from "./keep"
import { buildSpeciesRows } from "./species-rows"

function ann(id: string, speciesId: number): ScoredAnnotation {
  return {
    row: { annotationId: id, taxid: speciesId, source: 1, matchedTerms: [0], aliasTerms: [], releaseDate: null, assemblyName: null },
    k: 1,
    speciesId,
    speciesLabel: `sp-${speciesId}`,
  }
}

const NONE = new Map<number, ScoredAnnotation[]>()
const id = (r: ReturnType<typeof buildSpeciesRows>[number]) => r.item.row.annotationId

describe("buildSpeciesRows", () => {
  it("makes one row per species, led by its first listed annotation, in first-seen order", () => {
    const rows = buildSpeciesRows([ann("a", 2), ann("b", 1), ann("c", 2)], NONE, new Set())
    assert.deepEqual(rows.map(id), ["a", "b"])
    assert.ok(rows.every((r) => r.kind === "species"))
  })

  it("counts the other annotations: the rest of the listed ones plus those the keep policy left out", () => {
    const others = new Map([[2, [ann("z", 2)]]])
    const [row] = buildSpeciesRows([ann("a", 2), ann("c", 2)], others, new Set())
    assert.ok(row && row.kind === "species")
    assert.equal(row.more, 2)
    assert.equal(row.open, false)
  })

  it("lists the others under an opened species, listed ones first", () => {
    const others = new Map([[1, [ann("z", 1)]]])
    const rows = buildSpeciesRows([ann("a", 1), ann("b", 1)], others, new Set([1]))
    assert.deepEqual(rows.map((r) => `${r.kind}:${id(r)}`), ["species:a", "annotation:b", "annotation:z"])
  })

  it("keeps other species folded and never opens a species with nothing more", () => {
    const rows = buildSpeciesRows([ann("a", 1), ann("b", 2), ann("c", 2)], NONE, new Set([1, 2]))
    assert.deepEqual(rows.map(id), ["a", "b", "c"])
    const first = rows[0]!
    assert.ok(first.kind === "species" && first.more === 0 && !first.open)
  })
})
