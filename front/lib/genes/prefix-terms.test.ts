import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  isPrefixTerm,
  mergeGeneNames,
  uniqueNames,
  uniqueTerms,
} from "@/lib/genes/tokenize"
import { parseGenesSearchParams } from "@/lib/genes/url"

describe("prefixes are picked, never kept", () => {
  it("recognises the server's prefix shape (for the preview and the sheet)", () => {
    assert.equal(isPrefixTerm("seleno*"), true)
    assert.equal(isPrefixTerm("se*"), false)
    assert.equal(isPrefixTerm("sel*no"), false)
    assert.equal(isPrefixTerm("seleno**"), false)
    assert.equal(isPrefixTerm("seleno"), false)
  })

  it("keeps wildcards out of the gene set", () => {
    const input = ["TP53", "Seleno*", "se*", "BRCA1", "tp53"]
    assert.deepEqual(uniqueTerms(input), ["TP53", "BRCA1"])
    assert.deepEqual(uniqueNames(input), ["TP53", "BRCA1"])
    assert.deepEqual(mergeGeneNames(["TP53"], ["seleno*", "MYC"]), ["TP53", "MYC"])
  })

  it("drops wildcards from links", () => {
    const state = parseGenesSearchParams(new URLSearchParams("names=TP53,seleno*,se*"))
    assert.deepEqual(state.names, ["TP53"])
  })
})
