import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import { pinIdFor, toPin, useCompareStore } from "./compare-store"

describe("compare-store", () => {
  beforeEach(() => {
    useCompareStore.setState({ pins: [], resolved: {} })
  })

  it("toPin builds the id and de-duplicates the lowercased names", () => {
    const pin = toPin({
      annotationId: "ann-1",
      localId: 7,
      species: "Homo sapiens",
      source: 1,
      geneName: "TP53",
      queryNames: ["P53", "p53"],
      seqid: "chr1",
      geneStart: 1,
      geneEnd: 100,
      strand: "+",
      sourceGeneId: null,
    })
    assert.equal(pin.id, pinIdFor("ann-1", 7))
    assert.deepEqual(pin.queryNames, ["p53", "tp53"])
    assert.equal(pin.transcriptId, null)
  })

  it("setResolved keeps the same object when nothing changed", () => {
    useCompareStore.getState().setResolved({ a: "t1" })
    const first = useCompareStore.getState().resolved
    useCompareStore.getState().setResolved({ a: "t1" })
    assert.equal(useCompareStore.getState().resolved, first)
    useCompareStore.getState().setResolved({ a: "t2" })
    assert.notEqual(useCompareStore.getState().resolved, first)
  })
})
