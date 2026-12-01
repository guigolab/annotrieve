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
    // The old Selection tab is gone; its links open the default tab.
    assert.equal(parseView("selection"), null)
    assert.equal(parseView("distribution"), null)
    assert.equal(parseView("lengths"), null)
    assert.equal(parseView("grid"), null)
  })
})

describe("resolveViewFromUrl", () => {
  it("prefers an explicit valid view", () => {
    assert.equal(resolveViewFromUrl({ view: "compare" }), "compare")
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
  it("lists the four tabs in order", async () => {
    const { TAB_VIEWS, parseView } = await import("./view")
    assert.deepEqual([...TAB_VIEWS], ["presence", "length", "annotations", "compare"])
    assert.equal(parseView("compare"), "compare")
  })
})
