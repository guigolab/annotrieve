import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { renderHeatmapMatrixTsv, renderHeatmapSvg, renderHeatmapTsv } from "./heatmap-export"
import type { MatrixExportRow } from "./svg-export"

const rows: MatrixExportRow[] = [
  { id: "all", label: "All clades", rank: null, depth: 0, summary: true, counts: { catalogue: 19272, indexed: 17199, named: 9545 } },
  { id: "33208", label: "Metazoa", rank: "kingdom", depth: 0, counts: { catalogue: 8956, indexed: 6890, named: 5696 } },
  { id: "6072", label: "Eumetazoa", rank: "clade", depth: 1, counts: { catalogue: 40, indexed: 30, named: 0 } },
]
const rowCounts = [
  { n: 5000, byName: [4500, 0, 300], aliasByName: [0, 7, 0] },
  { n: 4200, byName: [4102, 0, 300], aliasByName: [12, 7, 0] },
  { n: 0, byName: [0, 0, 0] },
]
const bases = [9545, 5696, 0]
const columns = [{ name: "TP53" }, { name: "BRCA1" }, { name: "SELENOP" }]

describe("renderHeatmapTsv", () => {
  const lines = renderHeatmapTsv({ columns, rows, rowCounts, bases, unit: "annotations" }).trim().split("\n")

  it("writes one row per clade and gene, All clades first", () => {
    assert.equal(lines.length, 1 + rows.length * columns.length)
    assert.equal(lines[0], "taxon_id\ttaxon\trank\tunit\tgene\tfound\talias_only\twith_gene_names\tin_annotrieve\tshare")
    assert.ok(lines[1]!.startsWith("all\tAll clades\t\tannotations\tTP53\t4500"))
  })

  it("carries both clade sizes and the share of the named ones", () => {
    assert.equal(lines[4], ["33208", "Metazoa", "kingdom", "annotations", "TP53", "4102", "12", "5696", "8956", (4102 / 5696).toFixed(4)].join("\t"))
  })

  it("leaves the share empty when nothing can be searched", () => {
    assert.match(lines[7]!, /\t0\t0\t0\t40\t$/)
  })
})

describe("renderHeatmapMatrixTsv", () => {
  it("writes one row per clade with a column per gene", () => {
    const lines = renderHeatmapMatrixTsv({ columns, rows, rowCounts, bases, unit: "species" }).trim().split("\n")
    assert.equal(lines[0], "taxon_id\ttaxon\trank\tunit\twith_gene_names\tin_annotrieve\tTP53\tBRCA1\tSELENOP")
    assert.equal(lines[2], "33208\tMetazoa\tkingdom\tspecies\t5696\t8956\t4102\t0\t300")
  })
})

describe("renderHeatmapSvg", () => {
  const svg = renderHeatmapSvg({ columns, rows, rowCounts, bases, unit: "annotations", title: "Presence" })

  it("is a standalone SVG with a parseable viewBox", () => {
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg, /viewBox="0 0 [\d.]+ [\d.]+"/)
    assert.ok(svg.endsWith("</svg>"))
  })

  it("prints each share and the clade size pair", () => {
    const texts = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1])
    assert.ok(texts.includes("72%"))
    assert.ok(texts.includes("kingdom · 5,696 / 8,956"))
    assert.ok(texts.includes("9,545 / 19,272"))
  })

  it("outlines alias-only tiles and dashes unsearchable clades", () => {
    assert.ok(svg.includes('stroke-width="2"'))
    assert.ok(svg.includes('stroke-dasharray="3 3"'))
  })

  it("escapes markup in labels", () => {
    const out = renderHeatmapSvg({
      columns: [{ name: "A<B" }, { name: "C" }],
      rows: [{ ...rows[1]!, label: "Fish & chips" }],
      rowCounts: [{ n: 1, byName: [1, 0] }],
      bases: [4],
      unit: "annotations",
      title: "t",
    })
    assert.ok(out.includes("Fish &amp; chips"))
    assert.ok(!out.includes("A<B"))
  })

  it("draws a bar per clade for a single gene", () => {
    const out = renderHeatmapSvg({ columns: [columns[0]!], rows, rowCounts, bases, unit: "annotations", title: "t" })
    assert.ok(out.includes("4,102"))
    assert.ok(out.includes("(72%)"))
  })

  it("keeps every column of a 50-gene matrix", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ name: `GENE${i}` }))
    const out = renderHeatmapSvg({
      columns: many,
      rows,
      rowCounts: rows.map(() => ({ n: 9, byName: many.map((_, i) => i % 4) })),
      bases,
      unit: "annotations",
      title: "t",
    })
    for (const c of many) assert.ok(out.includes(c.name), c.name)
  })
})

describe("renderHeatmapSvg with tiny shares", () => {
  // formatShare writes "<1%": unescaped it ends the XML, and neither the SVG nor the PNG opens.
  const tiny = [{ n: 5000, byName: [3, 1, 2] }]
  const input = { rows: [rows[1]!], rowCounts: tiny, bases: [5696], unit: "annotations" as const, title: "Presence" }

  for (const [name, cols] of [["several genes", columns], ["one gene", columns.slice(0, 1)]] as const) {
    it(`escapes them with ${name}`, () => {
      const svg = renderHeatmapSvg({ ...input, columns: [...cols] })
      assert.ok(svg.includes("&lt;1%"))
      assert.ok(!/<[0-9]/.test(svg))
    })
  }
})

describe("renderHeatmapSvg when narrow", () => {
  // About 6px a character at 11px: no legend or footnote line may run past the image's edge.
  for (const [name, cols] of [["several genes", columns], ["one gene", columns.slice(0, 1)]] as const) {
    it(`keeps legend and footnotes inside with ${name}`, () => {
      const svg = renderHeatmapSvg({ columns: [...cols], rows, rowCounts, bases, unit: "annotations", title: "t" })
      const width = Number(svg.match(/viewBox="0 0 ([\d.]+)/)![1])
      for (const m of svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="11" fill="#94a3b8">([^<]*)</g)) {
        assert.ok(Number(m[1]) + m[2]!.length * 6 <= width, m[2])
      }
    })
  }
})
