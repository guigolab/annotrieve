import assert from "node:assert/strict"
import { describe, it, test } from "node:test"

import type { DistributionsResponse } from "@/lib/api/xrefs-types"
import {
  binStart,
  buildLengthsMatrix,
  cellKey,
  chunkColumns,
  columnsForNodes,
  formatBp,
  geneAxis,
  isBimodal,
  lengthColumnsOfTerms,
  logPosition,
  memberNames,
  mergeLengthCells,
} from "@/lib/genes/lengths"

const hist = (pairs: [number, number][]) => {
  const h = new Array(40).fill(0)
  for (const [i, n] of pairs) h[i] = n
  return h
}

test("buildLengthsMatrix maps rows through names and columns", () => {
  const res = {
    bins: { scale: "log10", min_bp: 100, max_bp: 10_000_000, n: 40 },
    names: [{ name: "TP53", term: 0 }, { name: "BRCA1", term: 1 }],
    columns: [
      { id: "40674", taxids: [40674], n_annotations: 10 },
      { id: "8782", taxids: [8782], n_annotations: 4 },
    ],
    rows: [
      [0, 0, 8, 1, 19000, 15000, 17000, 19000, 21000, 25000, hist([[20, 8]])],
      [1, 1, 3, 0, 80000, 70000, 75000, 80000, 85000, 90000, hist([[28, 3]])],
    ],
  } as unknown as DistributionsResponse
  const m = buildLengthsMatrix([res])
  assert.equal(m.cells.get(cellKey("tp53", "40674"))?.median, 19000)
  assert.equal(m.cells.get(cellKey("tp53", "40674"))?.nMulti, 1)
  assert.equal(m.cells.get(cellKey("brca1", "8782"))?.n, 3)
  assert.equal(m.cells.has(cellKey("brca1", "40674")), false)
  assert.equal(m.clade.get("8782"), 4)
})

test("chunkColumns keeps order and size", () => {
  const chunks = chunkColumns(Array.from({ length: 120 }, (_, i) => i))
  assert.deepEqual(chunks.map((c) => c.length), [50, 50, 20])
  assert.equal(chunks[1]![0], 50)
})

test("columnsForNodes drops ids that are not taxids", () => {
  assert.deepEqual(columnsForNodes(["40674", "x", "0", "8782"]), [
    { id: "40674", taxids: [40674] },
    { id: "8782", taxids: [8782] },
  ])
})

test("formatBp", () => {
  assert.equal(formatBp(850), "850 bp")
  assert.equal(formatBp(4200), "4.2 kb")
  assert.equal(formatBp(19000), "19 kb")
  assert.equal(formatBp(1_300_000), "1.3 Mb")
})

test("logPosition clamps and is monotone", () => {
  assert.equal(logPosition(100, 100, 10000), 0)
  assert.equal(logPosition(10000, 100, 10000), 1)
  assert.ok(Math.abs(logPosition(1000, 100, 10000) - 0.5) < 1e-9)
  assert.equal(logPosition(5, 100, 10000), 0)
  assert.equal(logPosition(50, 10, 10), 0)
})

test("binStart matches the 40-bucket log scale", () => {
  assert.ok(Math.abs(binStart(0) - 100) < 1e-6)
  assert.ok(Math.abs(binStart(40) - 10_000_000) < 1)
  assert.ok(Math.abs(binStart(8) - 1000) < 1e-6)
})

test("geneAxis spans the whiskers, not the extremes, and handles a single value", () => {
  const cell = (p5: number, p95: number, min = p5, max = p95) =>
    ({ p5, p95, min, max, n: 1, nMulti: 0, mean: p5, p25: p5, median: p5, p75: p95, hist: [] }) as never
  const ax = geneAxis([cell(1000, 5000, 100, 900000), undefined, cell(800, 20000)])!
  assert.ok(ax.lo < 800 && ax.lo > 600 && ax.hi > 20000 && ax.hi < 25000)
  assert.equal(geneAxis([undefined]), null)
  const one = geneAxis([cell(3000, 3000)])!
  assert.ok(one.lo < 3000 && one.hi > 3000)
})

test("isBimodal flags two separate groups and ignores one", () => {
  assert.equal(isBimodal(hist([[18, 4], [19, 10], [20, 5], [30, 6], [31, 9], [32, 4]])), true)
  assert.equal(isBimodal(hist([[18, 4], [19, 10], [20, 14], [21, 9], [22, 3]])), false)
  assert.equal(isBimodal(hist([[10, 3], [30, 3]])), false) // too few annotations
  assert.equal(isBimodal(hist([[10, 1], [20, 30], [35, 1]]).map((x) => x)), false) // tails are not a group
})

test("ridgeHeights peaks at 1 near the data and is flat far away", () => {
  const h = ridgeHeights(hist([[20, 10]]), 15, 26)
  assert.equal(h.length, (26 - 15) * 3 + 1)
  assert.equal(Math.max(...h), 1)
  const peakAt = (h.indexOf(1) / (h.length - 1)) * 11 + 15
  assert.ok(Math.abs(peakAt - 20.5) < 0.5)
  assert.ok(h[0]! < 0.01)
})

test("dotPositions gives one dot per annotation", () => {
  assert.deepEqual(dotPositions(hist([[4, 2], [9, 1]])), [4.5, 4.5, 9.5])
})

test("withinCladeSpread ignores differences between clades and penalises two groups", () => {
  const tight = (p: number) =>
    ({ n: 20, p25: p * 0.95, p75: p * 1.05, hist: hist([[20, 20]]) }) as never
  // long in one clade, short in the other: still consistent inside each
  assert.ok(withinCladeSpread([tight(1000), tight(50000)]) < 0.1)
  const wide = { n: 20, p25: 1000, p75: 20000, hist: hist([[20, 20]]) } as never
  assert.ok(withinCladeSpread([wide]) > 1)
  const two = {
    n: 40,
    p25: 2000,
    p75: 2200,
    hist: hist([[18, 4], [19, 10], [20, 5], [30, 6], [31, 9], [32, 4]]),
  } as never
  assert.ok(withinCladeSpread([two]) > withinCladeSpread([tight(1000)]) + 0.4)
  assert.equal(withinCladeSpread([undefined]), 0)
})

import {
  axisTicks,
  binCoord,
  dotPositions,
  hash01,
  logTicks,
  pointsAxis,
  ridgeHeights,
  summarisePoints,
  withinCladeSpread,
} from "@/lib/genes/lengths"

test("hash01 is stable and spread over [0, 1)", () => {
  assert.equal(hash01("abc"), hash01("abc"))
  assert.notEqual(hash01("abc"), hash01("abd"))
  for (const s of ["a", "bb", "annotation-1", ""]) {
    const v = hash01(s)
    assert.ok(v >= 0 && v < 1)
  }
})

test("summarisePoints gives count, copies, range and median", () => {
  assert.equal(summarisePoints([]), null)
  const s = summarisePoints([
    ["a", 1, 4000, 1, 0],
    ["b", 1, 1000, 2, 0],
    ["c", 1, 9000, 1, 1],
    ["d", 1, 2000, 1, 0],
  ])!
  assert.deepEqual(s, { n: 4, nMulti: 1, min: 1000, median: 3000, max: 9000 })
  assert.equal(summarisePoints([["a", 1, 500, 1, 0]])!.median, 500)
})

test("pointsAxis leaves room and never collapses", () => {
  const ax = pointsAxis({ n: 1, nMulti: 0, min: 5000, max: 5000, median: 5000 })
  assert.ok(ax.lo < 5000 && ax.hi > 5000)
})

test("logTicks stay inside the axis", () => {
  const t = logTicks(800, 30000)
  assert.deepEqual(t, [1000, 2000, 5000, 10000, 20000])
  assert.ok(logTicks(100, 10_000_000).every((v) => Math.log10(v) % 1 === 0))
})

test("binCoord maps a length onto the 40 log buckets", () => {
  assert.ok(Math.abs(binCoord(100)) < 1e-9)
  assert.ok(Math.abs(binCoord(1000) - 8) < 1e-9)
  assert.ok(Math.abs(binCoord(10_000_000) - 40) < 1e-9)
})

test("axisTicks gives a few readable values", () => {
  assert.deepEqual(axisTicks(800, 120000, 3), [1000, 10000, 100000])
  const narrow = axisTicks(3000, 9000, 3)
  assert.ok(narrow.length >= 1 && narrow.length <= 3)
  assert.ok(narrow.every((v) => v >= 3000 && v <= 9000))
  assert.ok(axisTicks(100, 10_000_000, 3).length <= 3)
})

test("buildLengthsMatrix reads whiskers and falls back to min/max without them", () => {
  const base = { bins: { scale: "log10", min_bp: 100, max_bp: 10_000_000, n: 40 }, names: [{ name: "g", term: 0 }], columns: [{ id: "1", taxids: [1], n_annotations: 9 }] }
  const withW = buildLengthsMatrix([{ ...base, rows: [[0, 0, 9, 0, 5, 1, 3, 4, 6, 90, hist([]), 2, 70]] } as unknown as DistributionsResponse])
  assert.equal(withW.cells.get(cellKey("g", "1"))?.p5, 2)
  assert.equal(withW.cells.get(cellKey("g", "1"))?.p95, 70)
  const old = buildLengthsMatrix([{ ...base, rows: [[0, 0, 9, 0, 5, 1, 3, 4, 6, 90, hist([])]] } as unknown as DistributionsResponse])
  assert.equal(old.cells.get(cellKey("g", "1"))?.p5, 1)
  assert.equal(old.cells.get(cellKey("g", "1"))?.p95, 90)
})

import { harmonizeAxes } from "@/lib/genes/lengths"

test("harmonizeAxes: own leaves axes alone, common unites them, span equalises their width", () => {
  const axes = [{ lo: 1000, hi: 100000 }, null, { lo: 5000, hi: 50000 }]
  assert.equal(harmonizeAxes(axes, "own"), axes)
  const common = harmonizeAxes(axes, "common")
  assert.deepEqual(common[0], { lo: 1000, hi: 100000 })
  assert.deepEqual(common[2], { lo: 1000, hi: 100000 })
  assert.equal(common[1], null)
  const span = harmonizeAxes(axes, "span")
  const w = (a: { lo: number; hi: number }) => Math.log10(a.hi / a.lo)
  assert.ok(Math.abs(w(span[0]!) - 2) < 1e-9 && Math.abs(w(span[2]!) - 2) < 1e-9)
  // the narrower gene stays centred on its own data (geometric middle 15811)
  const mid = Math.sqrt(span[2]!.lo * span[2]!.hi)
  assert.ok(Math.abs(mid - Math.sqrt(5000 * 50000)) < 1)
  assert.deepEqual(harmonizeAxes([null], "span"), [null])
})

test("harmonizeAxes span keeps its width when a window would dip below 10 bp", () => {
  const out = harmonizeAxes([{ lo: 10, hi: 100000 }, { lo: 10, hi: 20 }], "span")
  const w = Math.log10(out[1]!.hi / out[1]!.lo)
  assert.ok(Math.abs(w - 4) < 1e-9)
  assert.ok(out[1]!.lo >= 10 - 1e-9)
})

import { genesOfTerms } from "@/lib/genes/lengths"

test("genesOfTerms spells prefix terms out and drops duplicates", () => {
  const genes = genesOfTerms([
    { id: "tp53", name: "TP53" },
    { id: "sel*", name: "SEL*", isPrefix: true, names: ["SELENOP", "TP53", "SELENOW"] },
  ])
  assert.deepEqual(
    genes.map((g) => g.name),
    ["TP53", "SELENOP", "SELENOW"],
  )
  assert.equal(genes[1]?.id, "selenop")
})

describe("prefix columns", () => {
  it("keeps a prefix as one column with its names as members", () => {
    const cols = lengthColumnsOfTerms([
      { id: "tp53", name: "TP53" },
      { id: "seleno*", name: "seleno*", isPrefix: true, names: ["SELENOP", "SELENOW"] },
    ])
    assert.deepEqual(cols.map((c) => [c.name, c.members]), [["TP53", ["tp53"]], ["seleno*", ["selenop", "selenow"]]])
    assert.deepEqual(memberNames(cols), ["tp53", "selenop", "selenow"])
  })

  it("pools cells: counts and histograms add, quantiles come from the pooled histogram", () => {
    const at = (i: number, n: number) => Array.from({ length: 40 }, (_, j) => (j === i ? n : 0))
    const a = { n: 3, nMulti: 1, mean: 1000, min: 900, p25: 1000, median: 1000, p75: 1000, max: 1100, p5: 900, p95: 1100, hist: at(8, 3) }
    const b = { n: 1, nMulti: 0, mean: 5000, min: 5000, p25: 5000, median: 5000, p75: 5000, max: 5000, p5: 5000, p95: 5000, hist: at(14, 1) }
    const m = mergeLengthCells([a, b, undefined])!
    assert.equal(m.n, 4)
    assert.equal(m.nMulti, 1)
    assert.equal(m.mean, 2000)
    assert.equal(m.min, 900)
    assert.equal(m.max, 5000)
    assert.equal(m.hist[8], 3)
    assert.equal(m.hist[14], 1)
    assert.ok(m.median > 900 && m.median < 1300)
  })
})
