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
  it("opens a long species on its first five other annotations, until show all", () => {
    const items = Array.from({ length: 10 }, (_, i) => ann(`x${i}`, 1))
    const cut = buildSpeciesRows(items, NONE, new Set([1]))
    assert.deepEqual(cut.map((r) => r.kind), ["species", ...Array(5).fill("annotation"), "rest"])
    assert.equal(buildSpeciesRows(items, NONE, new Set([1]), undefined, new Set([1])).length, 10)
    assert.equal(buildSpeciesRows(items.slice(0, 7), NONE, new Set([1])).length, 7)
  })

  it("makes one row per species, led by its first listed annotation, in first-seen order", () => {
    const rows = buildSpeciesRows([ann("a", 2), ann("b", 1), ann("c", 2)], NONE, new Set())
    assert.deepEqual(rows.map(id), ["a", "b"])
    assert.ok(rows.every((r) => r.kind === "species"))
  })

  it("leads a species with its best annotation, wherever that one is in the list", () => {
    const at = (id: string, releaseDate: string) => ({ ...ann(id, 1), row: { ...ann(id, 1).row, releaseDate } })
    const rows = buildSpeciesRows([at("a", "2024-01-01"), ann("b", 2), at("c", "2026-11-07")], NONE, new Set([1]))
    assert.deepEqual(rows.map(id), ["c", "a", "b"])
  })

  it("leads with the first in the sort order when a sort is on, and with the best among ties", () => {
    const at = (id: string, releaseDate: string) => ({ ...ann(id, 1), row: { ...ann(id, 1).row, releaseDate } })
    const length: Record<string, number> = { long: 17.4, old: 16.4, new: 16.4 }
    const by = (it: ScoredAnnotation) => length[it.row.annotationId]
    const lead = (items: ScoredAnnotation[]) => id(buildSpeciesRows(items, NONE, new Set(), by)[0]!)
    assert.equal(lead([at("long", "2020-01-01"), at("new", "2026-06-01"), at("old", "2023-01-01")]), "long")
    assert.equal(lead([at("old", "2023-01-01"), at("new", "2026-06-01"), at("long", "2020-01-01")]), "new")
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
