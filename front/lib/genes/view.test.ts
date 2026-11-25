import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  DEFAULT_CELL_MODE,
  DEFAULT_VIEW,
  parseCellMode,
  parseView,
  resolveViewFromUrl,
} from "./view"

describe("parseView", () => {
  it("accepts the allow-listed values", () => {
    assert.equal(parseView("taxonomy"), "taxonomy")
    assert.equal(parseView("annotations"), "annotations")
    assert.equal(parseView("compare"), "compare")
  })

  it("is case-insensitive and trims", () => {
    assert.equal(parseView(" Annotations "), "annotations")
  })

  it("returns null for missing or invalid values", () => {
    assert.equal(parseView(null), null)
    assert.equal(parseView(undefined), null)
    assert.equal(parseView(""), null)
    assert.equal(parseView("heatmap"), null)
    // Links from before the views were merged are not mapped: they open the default view.
    assert.equal(parseView("distribution"), null)
    assert.equal(parseView("lengths"), null)
    assert.equal(parseView("grid"), null)
  })
})

describe("resolveViewFromUrl", () => {
  it("prefers an explicit valid view", () => {
    assert.equal(resolveViewFromUrl({ view: "compare" }), "compare")
  })

  it("defaults to taxonomy", () => {
    assert.equal(resolveViewFromUrl({ view: null }), DEFAULT_VIEW)
  })
})

describe("parseCellMode", () => {
  it("accepts the two lenses, case-insensitively, and opens old modes in Length", () => {
    assert.equal(parseCellMode("presence"), "presence")
    assert.equal(parseCellMode(" Length "), "length")
    assert.equal(parseCellMode(" Box "), "length")
    assert.equal(parseCellMode("dist"), "length")
  })

  it("returns null for missing or unknown values", () => {
    assert.equal(parseCellMode(null), null)
    assert.equal(parseCellMode(""), null)
    assert.equal(parseCellMode("ridge"), null)
  })

  it("defaults to presence", () => {
    assert.equal(DEFAULT_CELL_MODE, "presence")
  })
})
