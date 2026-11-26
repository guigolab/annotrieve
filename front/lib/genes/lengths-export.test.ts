import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { LengthCell } from "./lengths"
import { renderLengthsSvg, renderLengthsTsv } from "./lengths-export"
import type { MatrixExportRow } from "./svg-export"

function cell(n: number, median: number): LengthCell {
  const hist = Array.from({ length: 40 }, (_, i) => (i >= 15 && i <= 18 ? n / 4 : 0))
  return { n, nMulti: Math.round(n / 10), mean: median, min: median / 4, p5: median / 2, p25: median * 0.9, median, p75: median * 1.1, p95: median * 2, max: median * 4, hist }
}

const rows: MatrixExportRow[] = [
  { id: "all", label: "All clades", rank: null, depth: 0, summary: true, counts: { catalogue: 19272, indexed: 17199, named: 9545 } },
  { id: "33208", label: "Metazoa", rank: "kingdom", depth: 0, counts: { catalogue: 8956, indexed: 6890, named: 5696 } },
]
const columns = [{ name: "TP53" }, { name: "MYC" }]
const cells = [
  [cell(4500, 19600), cell(3, 5000)],
  [cell(4102, 19000), undefined],
]

describe("renderLengthsTsv", () => {
  const lines = renderLengthsTsv({ columns, rows, cells }).replace(/\n$/, "").split("\n")

  it("writes one row per clade and gene with every summary", () => {
    assert.equal(lines.length, 1 + rows.length * columns.length)
    assert.equal(
      lines[0],
      "taxon_id\ttaxon\trank\tgene\tn_annotations\tp5\tp25\tmedian\tp75\tp95\tmin\tmax\tmean\tshare_several_copies\ttwo_size_groups",
    )
    assert.ok(lines[3]!.startsWith("33208\tMetazoa\tkingdom\tTP53\t4102\t9500\t17100\t19000"))
  })

  it("leaves a gene with no length empty, with n = 0", () => {
    assert.equal(lines[4], "33208\tMetazoa\tkingdom\tMYC\t0\t\t\t\t\t\t\t\t\t\t")
  })
})

describe("renderLengthsSvg", () => {
  const svg = renderLengthsSvg({
    columns,
    rows,
    cells,
    axes: [{ lo: 5000, hi: 80000 }, { lo: 1000, hi: 20000 }],
    title: "Length",
  })

  it("is a standalone SVG", () => {
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.ok(svg.endsWith("</svg>"))
  })

  it("draws a violin where there are enough lengths and a range where few", () => {
    assert.equal((svg.match(/<path d="M/g) ?? []).length, 2)
    assert.ok(svg.includes('stroke-width="2.5"'))
  })

  it("labels rows with the clade size pair and columns with their axis", () => {
    assert.ok(svg.includes("kingdom · 5,696 / 8,956"))
    assert.ok(svg.includes(">TP53<"))
    assert.ok(svg.includes("10 kb"))
  })
})
