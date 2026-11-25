import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  fillLength,
  formatShare,
  heatmapDensity,
  heatmapLayout,
  reconcileTotals,
  shadeBase,
  trackLength,
} from "./heatmap-layout"

describe("heatmapDensity", () => {
  it("steps down as the gene set grows", () => {
    assert.equal(heatmapDensity(1), "single")
    assert.equal(heatmapDensity(2), "comfortable")
    assert.equal(heatmapDensity(6), "comfortable")
    assert.equal(heatmapDensity(7), "compact")
    assert.equal(heatmapDensity(24), "compact")
    assert.equal(heatmapDensity(25), "dense")
    assert.equal(heatmapDensity(50), "dense")
  })
})

describe("heatmapLayout", () => {
  it("keeps tiles at their tier size and gives the rest to the clade bar", () => {
    const wide = heatmapLayout({ geneCount: 4, viewW: 1400 })
    assert.equal(wide.cellW, 64)
    assert.equal(wide.heatW, 4 * wide.stride)
    assert.ok(wide.barW > 500 || wide.barW === 560)
    const wider = heatmapLayout({ geneCount: 4, viewW: 1800 })
    assert.equal(wider.cellW, 64)
  })

  it("lets the clade bar shrink as genes are added", () => {
    const few = heatmapLayout({ geneCount: 3, viewW: 1400 })
    const many = heatmapLayout({ geneCount: 24, viewW: 1400 })
    assert.ok(many.barW < few.barW)
  })

  it("shrinks tiles, not the clade bar, when the matrix would crowd it", () => {
    const l = heatmapLayout({ geneCount: 50, viewW: 1400, maxCountChars: 4 })
    assert.ok(l.cellW <= 18 && l.cellW >= 14)
    assert.ok(l.taxonW + l.heatW + l.barGap + l.barW <= 1400 + 30)
    assert.equal(l.showCounts, false)
    assert.ok(l.rotateHeaders)
    assert.ok(l.rowH < heatmapLayout({ geneCount: 4 }).rowH)
  })

  it("never shrinks tiles below the tier floor", () => {
    assert.equal(heatmapLayout({ geneCount: 50, viewW: 400 }).cellW, 14)
  })

  it("shows counts only when the widest one fits", () => {
    assert.equal(
      heatmapLayout({ geneCount: 4, viewW: 2000, maxCountChars: 5 }).showCounts,
      true,
    )
    assert.equal(
      heatmapLayout({ geneCount: 20, viewW: 1400, maxCountChars: 6 }).showCounts,
      false,
    )
  })

  it("draws no tile column for a single gene", () => {
    const l = heatmapLayout({ geneCount: 1, viewW: 1200 })
    assert.equal(l.density, "single")
    assert.equal(l.heatW, 0)
    assert.equal(l.barGap, 0)
    assert.ok(l.barW >= 168)
  })
})

describe("clade bar lengths", () => {
  it("sizes the track against the biggest clade", () => {
    assert.equal(trackLength(200, 200, 300), 300)
    assert.equal(trackLength(100, 200, 300), 150)
    assert.equal(trackLength(0, 200, 300), 0)
  })

  it("keeps tiny clades and tiny matches visible", () => {
    assert.equal(trackLength(1, 100000, 300), 10)
    assert.equal(fillLength(1, 100000, 200), 2)
    assert.equal(fillLength(0, 50, 200), 0)
    assert.equal(fillLength(50, 50, 200), 200)
  })
})

describe("shading and totals", () => {
  it("picks the colour denominator", () => {
    assert.equal(shadeBase("clade", 40, 200), 200)
    assert.equal(shadeBase("matched", 40, 200), 40)
  })

  it("never lets a clade hold fewer than it matched", () => {
    const rows = [
      { n: 10, byName: [] },
      { n: 3, byName: [] },
    ]
    assert.deepEqual(reconcileTotals(rows, [8, 50]), [10, 50])
    assert.deepEqual(reconcileTotals(rows, []), [10, 3])
  })

  it("formats shares without hiding rare matches", () => {
    assert.equal(formatShare(0, 100), "0%")
    assert.equal(formatShare(1, 1000), "<1%")
    assert.equal(formatShare(50, 200), "25%")
    assert.equal(formatShare(5, 0), "0%")
  })
})
