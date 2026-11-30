import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  DEFAULT_VIEW,
  GENES_VIEWS,
  isMatrixView,
  parseView,
  resolveViewFromUrl,
} from "./view"

describe("parseView", () => {
  it("accepts the allow-listed values", () => {
    for (const v of GENES_VIEWS) assert.equal(parseView(v), v)
  })

  it("is case-insensitive and trims", () => {
    assert.equal(parseView(" Annotations "), "annotations")
  })

  it("returns null for missing or invalid values", () => {
    assert.equal(parseView(null), null)
    assert.equal(parseView(undefined), null)
    assert.equal(parseView(""), null)
    assert.equal(parseView("heatmap"), null)
    // Old ids are not mapped: they open the default tab.
    assert.equal(parseView("taxonomy"), null)
    assert.equal(parseView("compare"), null)
    assert.equal(parseView("distribution"), null)
    assert.equal(parseView("lengths"), null)
    assert.equal(parseView("grid"), null)
  })
})

describe("resolveViewFromUrl", () => {
  it("prefers an explicit valid view", () => {
    assert.equal(resolveViewFromUrl({ view: "selection" }), "selection")
  })

  it("defaults to presence", () => {
    assert.equal(DEFAULT_VIEW, "presence")
    assert.equal(resolveViewFromUrl({ view: null }), DEFAULT_VIEW)
  })
})

describe("isMatrixView", () => {
  it("is true for the two clade × gene tabs only", () => {
    assert.deepEqual(GENES_VIEWS.filter(isMatrixView), ["presence", "length"])
  })
})

describe("TAB_VIEWS", () => {
  it("leaves out the legacy selection view, which still parses", async () => {
    const { TAB_VIEWS, parseView } = await import("./view")
    assert.deepEqual([...TAB_VIEWS], ["presence", "length", "annotations"])
    assert.equal(parseView("selection"), "selection")
  })
})
