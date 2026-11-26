import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { DistributionPointsResponse } from "@/lib/api/xrefs-types"
import type { DecodedHitRow } from "./hits"
import { countInRange, hash01, namePoints, parsePoints, pointsAxis, pointsSummary, sourceOf } from "./points"

function res(taxid: number, rows: [string, number, number, number, number][]): DistributionPointsResponse {
  return { taxid, name: "tp53", n_annotations: 10, fields: ["annotation_id", "taxid", "length", "copies", "via"], total: rows.length, rows }
}

const hitRow = (id: string, organism: string, source = 3): DecodedHitRow => ({
  annotationId: id,
  taxid: 9606,
  source,
  matchedTerms: [0],
  releaseDate: "2023-03-21",
  assemblyName: "GRCh38.p14",
  organismName: organism,
  assemblyAccession: "GCF_000001405.40",
})

describe("points", () => {
  const raw = parsePoints([
    res(40674, [["a", 9606, 19000, 1, 0], ["b", 10090, 12000, 2, 0], ["c", 9606, 500, 1, 1]]),
    res(8782, [["d", 9031, 30000, 1, 0], ["x", 1, 8000, 1, 0]]),
  ])
  const rows = new Map([
    ["a", hitRow("a", "Homo sapiens")],
    ["b", hitRow("b", "Mus musculus", 1)],
    ["c", hitRow("c", "Homo sapiens")],
    ["d", hitRow("d", "Gallus gallus", 2)],
  ])
  const pts = namePoints(raw, rows)

  it("merges responses and names each point from the loaded annotations", () => {
    assert.equal(raw.size, 5)
    assert.deepEqual(pts.map((p) => [p.annotationId, p.organism, p.length, p.copies]), [
      ["b", "Mus musculus", 12000, 2],
      ["a", "Homo sapiens", 19000, 1],
      ["d", "Gallus gallus", 30000, 1],
    ])
    assert.equal(pts[1]!.accession, "GCF_000001405.40")
  })

  it("drops alias-only points and annotations outside the results", () => {
    assert.ok(!pts.some((p) => p.annotationId === "c" || p.annotationId === "x"))
  })

  it("summarises exactly and sizes the axis to every point", () => {
    assert.deepEqual(pointsSummary(pts), { n: 3, median: 19000, p25: 15500, p75: 24500 })
    const axis = pointsAxis(pts)!
    assert.ok(axis.lo < 12000 && axis.hi > 30000)
    assert.equal(pointsAxis([]), null)
  })

  it("counts a picked range", () => {
    assert.equal(countInRange(pts, { min: 15000, max: 40000 }), 2)
  })

  it("places dots stably and colours them by source", () => {
    assert.equal(hash01("abc"), hash01("abc"))
    assert.ok(hash01("abc") >= 0 && hash01("abc") < 1)
    assert.equal(sourceOf(3).label, "RefSeq")
    assert.equal(sourceOf(99).label, "Other")
  })
})
