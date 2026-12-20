import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { EMPTY_SET, annotationOfRef, fromTokens, hasGene, setAnnotation, tickedAnnotations, toggleGene, toTokens, type CompareSet } from "./compare-set"

/** How many of an annotation's genes are in: all (ticked), some, or none. */
const stateOf = (set: CompareSet, annotationId: string): "all" | "some" | "none" =>
  set.ticked.has(annotationId) ? "all" : [...set.genes].some((ref) => annotationOfRef(ref) === annotationId) ? "some" : "none"

const A = "a".repeat(32)
const B = "b".repeat(32)
const make = (ticked: string[], genes: string[]): CompareSet => ({ ticked: new Set(ticked), genes: new Set(genes) })

describe("tickedAnnotations", () => {
  it("keeps an annotation ticked when one of its genes is unticked", () => {
    const next = toggleGene(make([A], []), A, 9, [7, 8, 9])
    assert.equal(next.ticked.has(A), false)
    assert.deepEqual([...tickedAnnotations(next)], [A])
  })
  it("counts whole rows and single genes once each", () => {
    assert.deepEqual([...tickedAnnotations(make([A], [`${B}:1`, `${B}:2`]))], [A, B])
    assert.equal(tickedAnnotations(EMPTY_SET).size, 0)
  })
})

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
