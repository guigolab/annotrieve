import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { DecodedHitRow } from "@/lib/genes/hits"
import {
  bandScheme,
  computeCladeStats,
  excludeAnnotations,
  formatDuration,
  meanShare,
  selectAnnotations,
  sequenceCost,
} from "@/lib/genes/flow/clades"

function row(
  id: string,
  taxid: number,
  matched: number[],
  release = "2024-01-01",
  source = 1,
): DecodedHitRow {
  return {
    annotationId: id,
    taxid,
    source,
    matchedTerms: matched,
    releaseDate: release,
    assemblyName: null,
  }
}

// Two mammals (taxid 10, 11) and one bird (20). Lineage: species -> class -> Metazoa.
const lineage = new Map<number, Set<string>>([
  [10, new Set(["10", "mam", "meta"])],
  [11, new Set(["11", "mam", "meta"])],
  [20, new Set(["20", "ave", "meta"])],
])
const speciesOf = (t: number) => t
const label = (t: number) => `sp${t}`
const active = new Set([0, 1, 2, 3])
const sources = new Set([1, 2, 3])

describe("bandScheme", () => {
  it("is a single band for one gene", () => {
    const s = bandScheme(1)
    assert.deepEqual(s.labels, ["Has it"])
    assert.equal(s.bandOf(1), 0)
  })
  it("is exact for up to 5 genes", () => {
    const s = bandScheme(3)
    assert.deepEqual(s.labels, ["1/3", "2/3", "3/3"])
    assert.equal(s.bandOf(2), 1)
  })
  it("uses 5 share bands beyond 5 genes, whatever the size", () => {
    for (const n of [6, 42, 200]) {
      const s = bandScheme(n)
      assert.equal(s.labels.length, 5)
      assert.equal(s.bandOf(n), 4)
      assert.equal(s.bandOf(1), 0)
    }
    assert.equal(bandScheme(42).bandOf(21), 2)
  })
})

describe("computeCladeStats", () => {
  const rows = [
    row("a1", 10, [0, 1, 2, 3]),
    row("a2", 10, [0], "2020-01-01"),
    row("b1", 11, [0, 1]),
    row("c1", 20, [0, 1, 2]),
  ]
  const stats = computeCladeStats({
    rows,
    activeTermIdx: active,
    sources,
    nodeIds: ["meta", "mam", "ave"],
    lineageByTaxid: lineage,
    speciesOf,
    scheme: bandScheme(4),
  })

  it("counts species once, using their best annotation", () => {
    const mam = stats.get("mam")!
    assert.equal(mam.species, 2)
    assert.equal(mam.annotations, 3)
    assert.deepEqual(mam.bands, [0, 1, 0, 1])
  })
  it("rolls up to parents", () => {
    assert.equal(stats.get("meta")!.species, 3)
  })
  it("gives a mean share of the set", () => {
    assert.equal(meanShare(stats.get("mam")!, 4), (4 + 2) / 2 / 4)
  })
  it("ignores disabled sources", () => {
    const only2 = computeCladeStats({
      rows,
      activeTermIdx: active,
      sources: new Set([2]),
      nodeIds: ["meta"],
      lineageByTaxid: lineage,
      speciesOf,
      scheme: bandScheme(4),
    })
    assert.equal(only2.get("meta")!.species, 0)
  })
})

describe("selectAnnotations", () => {
  const rows = [
    row("a1", 10, [0, 1, 2, 3]),
    row("a2", 10, [0], "2025-01-01"),
    row("b1", 11, [0, 1]),
    row("c1", 20, [0, 1, 2]),
  ]
  const base = {
    rows,
    activeTermIdx: active,
    sources,
    lineageByTaxid: lineage,
    speciesOf,
    speciesLabel: label,
    scheme: bandScheme(4),
    minBand: 0,
    oneBest: true,
    groupOf: null,
  }

  it("keeps only the selected clade, best annotation per species", () => {
    const sel = selectAnnotations({ ...base, selectedNodeIds: new Set(["mam"]) })
    assert.deepEqual(sel.annotationIds.sort(), ["a1", "b1"])
    assert.equal(sel.species, 2)
    assert.equal(sel.genes, 6)
  })
  it("keeps every annotation when oneBest is off", () => {
    const sel = selectAnnotations({
      ...base,
      oneBest: false,
      selectedNodeIds: new Set(["mam"]),
    })
    assert.equal(sel.annotationIds.length, 3)
  })
  it("applies the coverage floor", () => {
    const sel = selectAnnotations({
      ...base,
      minBand: 2,
      selectedNodeIds: new Set(["meta"]),
    })
    assert.deepEqual(sel.annotationIds.sort(), ["a1", "c1"])
  })
  it("thins to one species per group", () => {
    const sel = selectAnnotations({
      ...base,
      selectedNodeIds: new Set(["mam"]),
      groupOf: () => "family-x",
    })
    assert.deepEqual(sel.annotationIds, ["a1"])
  })
  it("does not double count when a clade and its parent are both selected", () => {
    const sel = selectAnnotations({
      ...base,
      selectedNodeIds: new Set(["meta", "mam"]),
    })
    assert.equal(sel.species, 3)
  })
})

describe("sequenceCost", () => {
  it("grades size from the observed throughput", () => {
    assert.equal(sequenceCost(100).level, "small")
    assert.equal(sequenceCost(2000).level, "medium")
    assert.equal(sequenceCost(120_000).level, "large")
    assert.equal(formatDuration(sequenceCost(120_000).seconds), "47.6 h")
  })
})

describe("excludeAnnotations", () => {
  const items = [
    { row: row("a", 1, [0, 1]), k: 2 },
    { row: row("b", 1, [0]), k: 1 },
    { row: row("c", 2, [0, 1, 2]), k: 3 },
  ]
  const selection = {
    items,
    annotationIds: ["a", "b", "c"],
    species: 2,
    genes: 6,
  }
  const speciesOf = (taxid: number) => taxid

  it("returns the same selection when nothing is excluded", () => {
    assert.equal(excludeAnnotations(selection, new Set(), speciesOf), selection)
  })

  it("recomputes ids, species and genes", () => {
    const out = excludeAnnotations(selection, new Set(["c"]), speciesOf)
    assert.deepEqual(out.annotationIds, ["a", "b"])
    assert.equal(out.species, 1)
    assert.equal(out.genes, 3)
  })

  it("ignores ids that are not in the selection", () => {
    const out = excludeAnnotations(selection, new Set(["zzz"]), speciesOf)
    assert.equal(out.annotationIds.length, 3)
    assert.equal(out.species, 2)
  })
})
