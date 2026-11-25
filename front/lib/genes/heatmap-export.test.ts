import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  renderHeatmapMatrixTsv,
  renderHeatmapSvg,
  renderHeatmapTsv,
} from "./heatmap-export"

const rows = [
  { id: "40674", label: "Mammalia", rank: "class" },
  { id: "8782", label: "Aves", rank: "class" },
]
const rowCounts = [
  { n: 120, byName: [100, 0, 12] },
  { n: 30, byName: [5, 30, 0] },
]
const rowTotals = [2139, 1320]
const columns = [
  { name: "BRCA1", id: "brca1", count: 105 },
  { name: "TP53", id: "tp53", count: 30 },
  { name: "SELENOP", id: "selenop", count: 12 },
]

describe("renderHeatmapTsv", () => {
  const lines = renderHeatmapTsv({
    columns,
    rows,
    rowCounts,
    rowTotals,
    unit: "annotations",
  })
    .trim()
    .split("\n")

  it("writes one row per taxon and gene", () => {
    assert.equal(lines.length, 1 + rows.length * columns.length)
    assert.equal(
      lines[0],
      "taxon_id\ttaxon\trank\tunit\tclade_total\tmatched_any\tgene\tk\tfrac_clade\tfrac_matched",
    )
  })

  it("carries the clade total next to the matches", () => {
    const [id, taxon, rank, unit, total, matched, gene, k, fc, fm] =
      lines[1]!.split("\t")
    assert.deepEqual(
      [id, taxon, rank, unit, total, matched, gene, k],
      ["40674", "Mammalia", "class", "annotations", "2139", "120", "BRCA1", "100"],
    )
    assert.equal(fc, (100 / 2139).toFixed(4))
    assert.equal(fm, (100 / 120).toFixed(4))
  })

  it("keeps zero counts and never divides by zero", () => {
    const empty = renderHeatmapTsv({
      columns: [{ name: "X" }],
      rows: [rows[0]!],
      rowCounts: [{ n: 0, byName: [0] }],
      rowTotals: [0],
      unit: "species",
    })
    assert.match(empty, /\tX\t0\t0\t0\n$/)
  })
})

describe("renderHeatmapMatrixTsv", () => {
  it("writes one row per taxon with a column per gene", () => {
    const lines = renderHeatmapMatrixTsv({
      columns,
      rows,
      rowCounts,
      rowTotals,
      unit: "species",
    })
      .trim()
      .split("\n")
    assert.equal(lines.length, 3)
    assert.equal(
      lines[0],
      "taxon_id\ttaxon\trank\tunit\tclade_total\tmatched_any\tBRCA1\tTP53\tSELENOP",
    )
    assert.equal(lines[2], "8782\tAves\tclass\tspecies\t1320\t30\t5\t30\t0")
  })
})

describe("renderHeatmapSvg", () => {
  const svg = renderHeatmapSvg({
    columns,
    activeColumnCount: 3,
    rows,
    rowCounts,
    rowTotals,
    unit: "annotations",
    shade: "clade",
    title: "Genes heatmap",
    subtitle: "Grouped by class",
  })

  it("is a standalone SVG with a parseable viewBox", () => {
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg, /viewBox="0 0 [\d.]+ [\d.]+"/)
    assert.ok(svg.endsWith("</svg>"))
  })

  it("writes the count in every tile, zeros included", () => {
    const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
    for (const k of ["100", "12", "5", "30"]) assert.ok(texts.includes(k), k)
    assert.ok(texts.filter((t) => t === "0").length >= 2)
  })

  it("shows matched against clade total per row", () => {
    assert.ok(svg.includes("2,139"))
    assert.ok(svg.includes("1,320"))
    assert.ok(svg.includes("Matched of clade total · annotations"))
  })

  it("escapes markup in labels", () => {
    const out = renderHeatmapSvg({
      columns: [{ name: "A<B", id: "a<b" }],
      activeColumnCount: 1,
      rows: [{ id: "1", label: "Fish & chips", rank: null }],
      rowCounts: [{ n: 1, byName: [1] }],
      rowTotals: [4],
      unit: "annotations",
      shade: "matched",
    })
    assert.ok(out.includes("Fish &amp; chips"))
    assert.ok(!out.includes("A<B"))
  })

  it("draws only the clade bar for a single gene", () => {
    const out = renderHeatmapSvg({
      columns: [{ name: "BRCA1", id: "brca1" }],
      activeColumnCount: 1,
      rows,
      rowCounts: [
        { n: 100, byName: [100] },
        { n: 5, byName: [5] },
      ],
      rowTotals,
      unit: "annotations",
      shade: "clade",
    })
    assert.ok(out.includes("2,139"))
    assert.ok(out.includes("matches the gene"))
    assert.ok(!out.includes("Tile colour"))
  })

  it("adds a clade bar to every row of a multi-gene matrix", () => {
    const bars = svg.match(/height="10" rx="5"/g) ?? []
    // Track plus fill for each of the two rows.
    assert.equal(bars.length, 4)
    assert.ok(svg.includes("Bar = clade total, fill = matches any gene"))
  })

  it("scales to 50 genes without dropping a column", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({
      name: `GENE${i}`,
      id: `gene${i}`,
      count: 50 - i,
    }))
    const out = renderHeatmapSvg({
      columns: many,
      activeColumnCount: 50,
      rows,
      rowCounts: rows.map(() => ({ n: 9, byName: many.map((_, i) => i % 4) })),
      rowTotals,
      unit: "annotations",
      shade: "clade",
    })
    for (const c of many) assert.ok(out.includes(c.name.toUpperCase()), c.name)
  })
})
