import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  fillLength,
  formatShare,
  heatmapDensity,
  heatmapLayout,
  COUNTS_MAX_GENES,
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
    assert.equal(heatmapDensity(12), "compact")
    assert.equal(heatmapDensity(13), "dense")
    assert.equal(heatmapDensity(50), "dense")
  })
})

describe("heatmapLayout", () => {
  it("shares the width left over among the tiles, within the tier", () => {
    const few = heatmapLayout({ geneCount: 3, viewW: 1352 })
    // 1352 - 260 clade = 1092 → 360 each, capped at 200; no column after the tiles.
    assert.equal(few.cellW, 200)
    assert.equal(few.barW, 0)
    assert.equal(few.barGap, 0)
    const twelve = heatmapLayout({ geneCount: 12, viewW: 1352 })
    assert.equal(twelve.cellW, 88)
    assert.ok(twelve.taxonW + twelve.heatW + twelve.barGap + twelve.barW <= 1352)
  })

  it("scrolls sideways rather than shrinking past the floor", () => {
    const l = heatmapLayout({ geneCount: 50, viewW: 1352, maxCountChars: 4 })
    assert.equal(l.cellW, 40)
    assert.equal(l.showCounts, false)
    assert.ok(l.rotateHeaders)
    assert.ok(l.rowH < heatmapLayout({ geneCount: 4 }).rowH)
  })

  it("shows counts only for a few genes, from 56 px and when the widest one fits", () => {
    assert.equal(heatmapLayout({ geneCount: COUNTS_MAX_GENES, viewW: 2000, maxCountChars: 5 }).showCounts, true)
    assert.equal(heatmapLayout({ geneCount: COUNTS_MAX_GENES + 1, viewW: 2000, maxCountChars: 4 }).showCounts, false)
    assert.equal(heatmapLayout({ geneCount: 3, viewW: 400, maxCountChars: 4 }).showCounts, true)
    assert.equal(heatmapLayout({ geneCount: 20, viewW: 1352, maxCountChars: 3 }).showCounts, false)
  })

  it("draws no tile column for a single gene and gives the bar the width", () => {
    const l = heatmapLayout({ geneCount: 1, viewW: 1200 })
    assert.equal(l.density, "single")
    assert.equal(l.heatW, 0)
    assert.equal(l.barGap, 0)
    assert.equal(l.barW, 1200 - l.taxonW)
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

describe("heatmapLayout in a filter panel", () => {
  it("gives the clade column what three tiles leave over", () => {
    assert.equal(heatmapLayout({ geneCount: 3, viewW: 390, panel: true }).taxonW, 210)
  })
  it("fits ten genes in a 400 px panel, and scrolls past that", () => {
    const ten = heatmapLayout({ geneCount: 10, viewW: 399, panel: true })
    assert.ok(ten.taxonW + ten.heatW <= 399)
    assert.equal(heatmapLayout({ geneCount: 50, viewW: 360, panel: true }).cellW, 18)
  })
  it("never goes under the narrow column or over the full one", () => {
    assert.equal(heatmapLayout({ geneCount: 3, viewW: 250, panel: true }).taxonW, 140)
    assert.equal(heatmapLayout({ geneCount: 3, viewW: 900, panel: true }).taxonW, 260)
  })
})

describe("heatmapLayout panel rows", () => {
  it("are one line in a filter panel: no rank line, no size in the row", () => {
    const l = heatmapLayout({ geneCount: 5, viewW: 390, panel: true })
    assert.equal(l.rowH, 32)
    assert.equal(l.showRank, false)
    assert.equal(l.showSize, false)
  })
  it("keep their two lines in the full matrix", () => {
    const l = heatmapLayout({ geneCount: 5, viewW: 900 })
    assert.equal(l.showRank, true)
    assert.equal(l.showSize, true)
  })
})
