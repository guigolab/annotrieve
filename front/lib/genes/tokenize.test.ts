import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  addWithinLimit,
  exactNamesBeforePrefixSheet,
  mergeGeneNames,
  partitionTokens,
  prefixTokensOnly,
  pruneExcludedToNames,
  tokenizeGeneQuery,
  uniqueNames,
} from "./tokenize"

describe("tokenizeGeneQuery", () => {
  it("splits on commas, semicolons, and whitespace", () => {
    assert.deepEqual(tokenizeGeneQuery("TP53, BRCA1; EGFR\nGAPDH"), [
      "TP53",
      "BRCA1",
      "EGFR",
      "GAPDH",
    ])
  })
})

describe("partitionTokens", () => {
  it("separates prefixes from exact names", () => {
    assert.deepEqual(partitionTokens(["TP53", "seleno*", "BRCA1"]), {
      exact: ["TP53", "BRCA1"],
      prefixes: ["seleno*"],
    })
  })

  it("handles a mixed typed query TP53, seleno*", () => {
    const tokens = tokenizeGeneQuery("TP53, seleno*")
    assert.deepEqual(partitionTokens(tokens), {
      exact: ["TP53"],
      prefixes: ["seleno*"],
    })
  })
})

describe("uniqueNames", () => {
  it("dedupes case-insensitively and skips prefixes", () => {
    assert.deepEqual(uniqueNames(["TP53", "tp53", "seleno*", "BRCA1"]), [
      "TP53",
      "BRCA1",
    ])
  })

  it("caps the UI gene set at 50 by default", () => {
    const names = Array.from({ length: 60 }, (_, i) => `GENE${i}`)
    assert.equal(uniqueNames(names).length, 50)
  })
})

describe("addWithinLimit", () => {
  const names = (n: number, p = "G") => Array.from({ length: n }, (_, i) => `${p}${i}`)
  it("adds what fits and returns the new names that do not", () => {
    const { next, dropped } = addWithinLimit(names(49), ["a", "b"], 50)
    assert.equal(next.length, 50)
    assert.deepEqual(dropped, ["b"])
  })
  it("does not count a name that is already in the set, whatever its case", () => {
    assert.deepEqual(addWithinLimit(["TP53"], ["tp53", "x"], 50), { next: ["TP53", "x"], dropped: [] })
  })
  it("keeps all of a long list that replaces the set, and names the rest", () => {
    const { next, dropped } = addWithinLimit([], names(60), 50)
    assert.equal(next.length, 50)
    assert.equal(dropped.length, 10)
  })
})

describe("exactNamesBeforePrefixSheet", () => {
  it("returns exact names to commit when a prefix is present", () => {
    assert.deepEqual(exactNamesBeforePrefixSheet("TP53,seleno*,BRCA1"), [
      "TP53",
      "BRCA1",
    ])
  })

  it("keeps the names over the gene limit, so they can be counted", () => {
    const names = Array.from({ length: 55 }, (_, i) => `GENE${i}`)
    assert.equal(exactNamesBeforePrefixSheet([...names, "seleno*"].join(" "))?.length, 55)
  })

  it("returns null when there is no prefix", () => {
    assert.equal(exactNamesBeforePrefixSheet("TP53,BRCA1"), null)
  })

  it("returns empty exact list for prefix-only queries", () => {
    assert.deepEqual(exactNamesBeforePrefixSheet("seleno*"), [])
  })
})

describe("mergeGeneNames", () => {
  it("appends and dedupes case-insensitively", () => {
    assert.deepEqual(mergeGeneNames(["TP53", "BRCA1"], ["tp53", "EGFR"]), [
      "TP53",
      "BRCA1",
      "EGFR",
    ])
  })

  it("respects the cap", () => {
    const existing = Array.from({ length: 198 }, (_, i) => `GENE${i}`)
    const next = mergeGeneNames(existing, ["NEW1", "NEW2", "NEW3"], 200)
    assert.equal(next.length, 200)
    assert.ok(next.includes("NEW1"))
    assert.ok(next.includes("NEW2"))
    assert.equal(next.includes("NEW3"), false)
  })
})

describe("pruneExcludedToNames", () => {
  it("drops exclusions for removed names", () => {
    const pruned = pruneExcludedToNames(
      new Set(["tp53", "brca1", "egfr"]),
      ["TP53", "EGFR"],
    )
    assert.deepEqual([...pruned].sort(), ["egfr", "tp53"])
  })

  it("returns the same set when nothing changes", () => {
    const excluded = new Set(["tp53"])
    assert.equal(pruneExcludedToNames(excluded, ["TP53"]), excluded)
  })
})

describe("prefixTokensOnly", () => {
  it("keeps only prefix tokens", () => {
    assert.equal(prefixTokensOnly("TP53, seleno*, BRCA1, hox*"), "seleno*, hox*")
  })
})
