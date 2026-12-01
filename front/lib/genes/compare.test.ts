import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ScoredAnnotation } from "@/lib/genes/keep"

import { COMPARE_MAX, genesIn, selectCompare } from "./compare"

const item = (id: string, matched: number[], alias: number[] = []) =>
  ({ row: { annotationId: id, matchedTerms: matched, aliasTerms: alias }, k: matched.length, speciesId: 1, speciesLabel: id }) as unknown as ScoredAnnotation

describe("genesIn", () => {
  it("counts symbols and aliases once", () => {
    assert.equal(genesIn(item("a", [0, 1], [1, 2]), [0, 1, 2, 3]), 3)
  })
})

describe("selectCompare", () => {
  const a = item("a", [0, 1])
  const b = item("b", [])
  const c = item("c", [1], [2])
  const base = { pool: [a, b, c], listed: [a, b, c], termIndexes: [0, 1, 2] }

  it("takes the list when nothing is chosen, skipping annotations with no gene", () => {
    const r = selectCompare({ ...base, picks: [], ticked: new Set() })
    assert.deepEqual(r.shown.map((i) => i.row.annotationId), ["a", "c"])
    assert.equal(r.tracks, 4)
  })

  it("prefers the link's picks, then the ticks, and counts picks that are not listed", () => {
    assert.deepEqual(selectCompare({ ...base, picks: ["c", "zz"], ticked: new Set(["a"]) }).shown.map((i) => i.row.annotationId), ["c"])
    const r = selectCompare({ ...base, picks: ["c", "zz"], ticked: new Set() })
    assert.equal(r.unknownPicks, 1)
    assert.deepEqual(selectCompare({ ...base, picks: [], ticked: new Set(["c"]) }).shown.map((i) => i.row.annotationId), ["c"])
  })

  it("caps the annotations drawn but still reports the whole", () => {
    const many = Array.from({ length: COMPARE_MAX + 20 }, (_, i) => item(`x${i}`, [0]))
    const r = selectCompare({ pool: many, listed: many, picks: [], ticked: new Set(), termIndexes: [0] })
    assert.equal(r.shown.length, COMPARE_MAX)
    assert.equal(r.withGenes, COMPARE_MAX + 20)
    assert.equal(r.tracks, COMPARE_MAX)
    assert.equal(r.totalTracks, COMPARE_MAX + 20)
  })
})
