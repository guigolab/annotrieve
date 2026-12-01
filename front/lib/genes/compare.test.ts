import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ScoredAnnotation } from "@/lib/genes/keep"

import { COMPARE_MAX, firstWithGene, genesIn, selectCompare } from "./compare"

const item = (id: string, matched: number[], alias: number[] = []) =>
  ({ row: { annotationId: id, matchedTerms: matched, aliasTerms: alias }, k: matched.length, speciesId: 1, speciesLabel: id }) as unknown as ScoredAnnotation

describe("genesIn", () => {
  it("counts symbols and aliases once", () => {
    assert.equal(genesIn(item("a", [0, 1], [1, 2]), [0, 1, 2, 3]), 3)
  })
})

describe("selectCompare", () => {
  const a = item("a".repeat(32), [0, 1])
  const b = item("b".repeat(32), [])
  const c = item("c".repeat(32), [1], [2])
  const base = { pool: [a, b, c], termIndexes: [0, 1, 2] }
  const set = (ticked: string[], genes: string[] = []) => ({ ticked: new Set(ticked), genes: new Set(genes) })
  const idsOf = (r: { shown: ScoredAnnotation[] }) => r.shown.map((i) => i.row.annotationId[0])

  it("draws nothing when nothing is chosen", () => {
    const r = selectCompare({ ...base, set: set([]) })
    assert.deepEqual(idsOf(r), [])
    assert.equal(r.tracks, 0)
  })

  it("offers the list's first annotations that have a gene as a shortcut", () => {
    assert.deepEqual(firstWithGene([a, b, c], [0, 1, 2]).map((i) => i.row.annotationId[0]), ["a", "c"])
  })

  it("draws the whole annotations chosen, and only the chosen genes of the others", () => {
    const r = selectCompare({ ...base, set: set(["c".repeat(32)], [`${"a".repeat(32)}:7`]) })
    assert.deepEqual(idsOf(r), ["a", "c"])
    assert.deepEqual([...r.onlyGenes.get("a".repeat(32))!], [7])
    assert.equal(r.tracks, 1 + 2)
  })

  it("ignores a chosen annotation that is not in the list", () => {
    assert.deepEqual(idsOf(selectCompare({ ...base, set: set(["z".repeat(32)]) })), [])
  })

  it("caps the annotations drawn, and the shortcut", () => {
    const many = Array.from({ length: COMPARE_MAX + 20 }, (_, i) => item(`x${String(i).padStart(8, "0")}`, [0]))
    const ids = many.map((i) => i.row.annotationId)
    const r = selectCompare({ pool: many, set: set(ids), termIndexes: [0] })
    assert.equal(r.shown.length, COMPARE_MAX)
    assert.equal(r.tracks, COMPARE_MAX)
    assert.equal(firstWithGene(many, [0]).length, COMPARE_MAX)
  })
})
