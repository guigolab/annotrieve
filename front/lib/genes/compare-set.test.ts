import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { EMPTY_SET, fromTokens, hasGene, setAnnotation, stateOf, toggleGene, toTokens, type CompareSet } from "./compare-set"

const A = "a".repeat(32)
const B = "b".repeat(32)
const make = (ticked: string[], genes: string[]): CompareSet => ({ ticked: new Set(ticked), genes: new Set(genes) })

describe("toggleGene", () => {
  it("adds and removes a single gene of an annotation that is not whole", () => {
    const one = toggleGene(EMPTY_SET, A, 7, [7, 8])
    assert.equal(hasGene(one, A, 7), true)
    assert.equal(hasGene(one, A, 8), false)
    assert.equal(stateOf(one, A), "some")
    assert.equal(stateOf(toggleGene(one, A, 7, [7, 8]), A), "none")
  })

  it("removing a gene from a whole annotation keeps its other genes", () => {
    const next = toggleGene(make([A], []), A, 7, [7, 8, 9])
    assert.equal(next.ticked.has(A), false)
    assert.deepEqual([...next.genes].sort(), [`${A}:8`, `${A}:9`])
  })
})

describe("setAnnotation", () => {
  it("taking an annotation whole folds its single genes into it", () => {
    const next = setAnnotation(make([], [`${A}:7`, `${B}:1`]), A, true)
    assert.equal(stateOf(next, A), "all")
    assert.deepEqual([...next.genes], [`${B}:1`])
  })

  it("dropping it removes the annotation and its single genes", () => {
    assert.equal(stateOf(setAnnotation(make([A], []), A, false), A), "none")
    assert.equal(stateOf(setAnnotation(make([], [`${A}:7`]), A, false), A), "none")
  })
})

describe("tokens", () => {
  it("round-trips, leaving out single genes of whole annotations", () => {
    const set = make([A], [`${A}:7`, `${B}:2`])
    assert.deepEqual(toTokens(set), [A, `${B}:2`])
    const back = fromTokens([A, `${B}:2`, `${A}:9`])
    assert.deepEqual([...back.ticked], [A])
    assert.deepEqual([...back.genes], [`${B}:2`])
  })
})
