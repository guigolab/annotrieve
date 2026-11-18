import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { HitTerm } from "@/lib/api/xrefs-types"
import { buildGeneSetEditorRows } from "@/lib/genes/gene-set"
import { orderHeatmapColumns } from "@/lib/genes/heatmap"
import { termId, termLabel } from "@/lib/genes/term-id"
import {
  isPrefixTerm,
  mergeGeneNames,
  uniqueNames,
  uniqueTerms,
} from "@/lib/genes/tokenize"
import { parseGenesSearchParams } from "@/lib/genes/url"

const prefixTerm: HitTerm = {
  input: "seleno*",
  name: "seleno",
  kind: "prefix",
  names: ["seleno1", "selenow"],
  n_names: 2,
  namespaces: ["symbol"],
  n_hits: 3,
}
const exactTerm: HitTerm = {
  input: "TP53",
  name: "tp53",
  kind: "exact",
  namespaces: ["symbol"],
  n_hits: 5,
}

describe("prefix terms", () => {
  it("accepts only the server's prefix shape", () => {
    assert.equal(isPrefixTerm("seleno*"), true)
    assert.equal(isPrefixTerm("se*"), false)
    assert.equal(isPrefixTerm("sel*no"), false)
    assert.equal(isPrefixTerm("seleno**"), false)
    assert.equal(isPrefixTerm("seleno"), false)
  })

  it("uniqueTerms keeps valid prefixes as one entry each; uniqueNames still drops them", () => {
    const input = ["TP53", "Seleno*", "seleno*", "se*", "BRCA1"]
    assert.deepEqual(uniqueTerms(input), ["TP53", "Seleno*", "BRCA1"])
    assert.deepEqual(uniqueNames(input), ["TP53", "BRCA1"])
    assert.deepEqual(mergeGeneNames(["TP53"], ["seleno*"]), ["TP53", "seleno*"])
  })

  it("a prefix counts once toward the cap", () => {
    const many = Array.from({ length: 199 }, (_, i) => `gene${i}`)
    assert.equal(mergeGeneNames(many, ["seleno*"]).length, 200)
  })

  it("is identified by what was typed, not by the stem", () => {
    assert.equal(termId(prefixTerm), "seleno*")
    assert.equal(termLabel(prefixTerm), "seleno*")
    assert.equal(termId(exactTerm), "tp53")
    // an exact gene literally named "seleno" must not collide with the prefix
    assert.notEqual(termId(prefixTerm), termId({ ...exactTerm, name: "seleno", input: "seleno" }))
  })

  it("survives the URL round trip", () => {
    const state = parseGenesSearchParams(new URLSearchParams("names=TP53,seleno*,se*"))
    assert.deepEqual(state.names, ["TP53", "seleno*"])
  })

  it("gives the heatmap one column per prefix term, counted from its hits", () => {
    const row = (id: string, matched: number[]) => ({
      annotationId: id, taxid: 1, source: 1, matchedTerms: matched,
      releaseDate: null, assemblyName: null,
    })
    const cols = orderHeatmapColumns(
      ["TP53", "seleno*"],
      [row("a", [1]), row("b", [0, 1]), row("c", [1])] as never,
      [exactTerm, prefixTerm],
      "prevalence",
    )
    assert.deepEqual(cols.map((c) => [c.name, c.prevalence]), [["seleno*", 3], ["TP53", 1]])
  })

  it("shows the expansion in the gene-set editor", () => {
    const rows = buildGeneSetEditorRows(["TP53", "seleno*"], [exactTerm, prefixTerm], [])
    const prefix = rows.find((r) => r.id === "seleno*")!
    assert.equal(prefix.isPrefix, true)
    assert.deepEqual(prefix.expandedNames, ["seleno1", "selenow"])
    assert.equal(prefix.count, 3)
    assert.equal(rows.find((r) => r.id === "tp53")!.isPrefix, false)
  })
})
