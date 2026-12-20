import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ScoredAnnotation } from "./keep"
import { applyLength } from "./length-filter"

const item = (id: string) => ({ row: { annotationId: id } }) as unknown as ScoredAnnotation
const ids = (items: ScoredAnnotation[]) => items.map((i) => i.row.annotationId)
const lengths = new Map([["a", { length: 5000 }], ["b", { length: 3000 }], ["c", { length: 6500 }], ["d", { length: 4000 }]])
const pipeline = {
  annotations: [item("b"), item("a"), item("c"), item("unknown")],
  othersBySpecies: new Map([[1, [item("c"), item("d")]]]),
}

describe("applyLength", () => {
  it("leaves the list alone with no range and no sort", () => {
    assert.equal(applyLength(pipeline, lengths, null, null), pipeline)
  })
  it("cuts listed rows and a species' other annotations to the range", () => {
    const out = applyLength(pipeline, lengths, { min: 2500, max: 5500 }, null)
    assert.deepEqual(ids(out.annotations), ["b", "a"])
    assert.deepEqual(ids(out.othersBySpecies.get(1)!), ["d"])
  })
  it("sorts by length", () => {
    assert.deepEqual(ids(applyLength(pipeline, lengths, { min: 0, max: 9000 }, "desc").annotations), ["c", "a", "b"])
  })
  it("puts a row with no length last, longest first or shortest first", () => {
    assert.deepEqual(ids(applyLength(pipeline, lengths, null, "desc").annotations), ["c", "a", "b", "unknown"])
    assert.deepEqual(ids(applyLength(pipeline, lengths, null, "asc").annotations), ["b", "a", "c", "unknown"])
  })
})
