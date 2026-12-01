import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildGenesQueryString,
  describeIgnored,
  listFiltersFromUrlState,
  parseGenesSearchParams,
  resolveCoverageFromUrl,
} from "./url"

describe("resolveCoverageFromUrl", () => {
  it("uses lo/hi when present", () => {
    assert.deepEqual(
      resolveCoverageFromUrl({ lo: 2, hi: 4 }, 10),
      { min: 2, max: 4 },
    )
  })

  it("defaults to [1, N]", () => {
    assert.deepEqual(
      resolveCoverageFromUrl({ lo: null, hi: null }, 7),
      { min: 1, max: 7 },
    )
  })
})

describe("buildGenesQueryString", () => {
  it("omits default coverage and full sources", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: { min: 1, max: 3 },
      termCount: 3,
    })
    assert.equal(qs, "names=TP53")
  })

  it("writes lo/hi for non-default coverage including all", () => {
    const qs = buildGenesQueryString({
      names: ["A", "B"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: { min: 2, max: 2 },
      termCount: 2,
    })
    assert.equal(qs, "names=A,B&lo=2&hi=2")
  })

  it("writes lo/hi, t, g, exclude via listFilters", () => {
    const qs = buildGenesQueryString({
      names: [],
      exclude: ["EGFR"],
      listFilters: {
        includeTaxids: ["9606"],
        includeNames: ["TP53"],
        nameMatch: "any",
        includeCells: [],
      },
      sources: new Set([1]),
      coverage: { min: 2, max: 5 },
      termCount: 8,
    })
    assert.equal(
      qs,
      "exclude=EGFR&t=9606&g=TP53&sources=1&lo=2&hi=5",
    )
  })

  it("writes include/exclude taxids", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      includeTaxids: [9606, 10090],
      excludeTaxids: [7227],
    })
    assert.equal(qs, "names=TP53&itax=9606,10090&etax=7227")
  })

  it("writes view rank", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      viewRank: "order",
    })
    assert.equal(qs, "names=TP53&rank=order")
  })

  it("after a view-filter reset omits t, g, sources, lo/hi and rank", () => {
    // State shape matching store.resetViewFilters() output (viewRank null).
    const qs = buildGenesQueryString({
      names: ["TP53", "EGFR"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 2,
      viewRank: null,
    })
    assert.equal(qs, "names=TP53,EGFR")
  })

  it("omits view when presence (default)", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      view: "presence",
    })
    assert.equal(qs, "names=TP53")
  })

  it("writes non-default view", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      view: "annotations",
    })
    assert.equal(qs, "names=TP53&view=annotations")
  })

  it("omits default unit and writes species", () => {
    const omitted = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      unit: "annotations",
    })
    assert.equal(omitted, "names=TP53")
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      unit: "species",
    })
    assert.equal(qs, "names=TP53&unit=species")
  })

  it("round-trips listFilters via t/g/gm/c", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      listFilters: {
        includeTaxids: ["9606", "10090"],
        includeNames: ["TP53", "BRCA1"],
        nameMatch: "all",
        includeCells: [{ taxid: "9606", gene: "TP53" }],
      },
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 2,
    })
    const parsed = parseGenesSearchParams(new URLSearchParams(qs))
    assert.equal(parsed.t, "9606,10090")
    assert.equal(parsed.g, "TP53,BRCA1")
    assert.equal(parsed.gm, "all")
    assert.equal(parsed.c, "9606:TP53")
  })

  it("omits rank when viewRank is null (auto / effective kingdom)", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      viewRank: null,
    })
    assert.equal(qs.includes("rank="), false)
  })

  it("writes keep and q when non-default, and never sort or group", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      coverage: null,
      termCount: 1,
      keep: "all",
      search: "homo",
    })
    assert.equal(qs, "names=TP53&keep=all&q=homo")
  })
})

describe("parseGenesSearchParams", () => {
  it("reads names and drops every wildcard", () => {
    const usp = new URLSearchParams(
      "names=TP53,BRCA1,foo*,fo*,a*b&exclude=EGFR&t=9606&g=TP53",
    )
    const parsed = parseGenesSearchParams(usp)
    assert.deepEqual(parsed.names, ["TP53", "BRCA1"])
    assert.equal(parsed.t, "9606")
    assert.equal(parsed.g, "TP53")
    assert.deepEqual(parsed.exclude, ["EGFR"])
  })

  it("reads itax/etax taxids", () => {
    const usp = new URLSearchParams("names=TP53&itax=9606,10090&etax=7227")
    const parsed = parseGenesSearchParams(usp)
    assert.deepEqual(parsed.includeTaxids, [9606, 10090])
    assert.deepEqual(parsed.excludeTaxids, [7227])
  })

  it("reads and validates rank", () => {
    const ok = parseGenesSearchParams(new URLSearchParams("rank=family"))
    assert.equal(ok.viewRank, "family")
    const bad = parseGenesSearchParams(new URLSearchParams("rank=species"))
    assert.equal(bad.viewRank, null)
  })

  it("ignores legacy match/cov/include/exclude_tax params", () => {
    const usp = new URLSearchParams(
      "names=TP53&match=all&cov=2-4&include=9606&exclude_tax=7227&lo=1&hi=3",
    )
    const parsed = parseGenesSearchParams(usp)
    assert.deepEqual(parsed.names, ["TP53"])
    assert.equal(parsed.lo, 1)
    assert.equal(parsed.hi, 3)
    assert.deepEqual(parsed.includeTaxids, [])
    assert.deepEqual(parsed.excludeTaxids, [])
  })

  it("reads view and rejects invalid values", () => {
    assert.equal(
      parseGenesSearchParams(new URLSearchParams("view=compare")).view,
      "compare",
    )
    assert.equal(
      parseGenesSearchParams(new URLSearchParams("view=heatmap")).view,
      null,
    )
    assert.equal(
      parseGenesSearchParams(new URLSearchParams("names=TP53")).view,
      null,
    )
  })

  it("has no sort, dir or group: old links carrying them load as if absent", () => {
    const parsed = parseGenesSearchParams(
      new URLSearchParams("names=TP53&sort=coverage&dir=asc&group=order"),
    )
    assert.deepEqual(parsed.names, ["TP53"])
    assert.equal("sort" in parsed, false)
    assert.equal("sortDir" in parsed, false)
    assert.equal("group" in parsed, false)
  })
})

describe("long lists in the URL", () => {
  // Gene symbols run 3 to 8 characters; 50 of them is the page's limit.
  const names = Array.from({ length: 50 }, (_, i) => `ZNF${i}-AS1`.slice(0, 5 + (i % 4)))
  const seed = (() => {
    let s = 11
    return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  })()
  const taxa = (n: number) => Array.from({ length: n }, () => 2 + Math.floor(seed() * 3_000_000))
  const cells = Array.from({ length: 150 }, (_, i) => ({ taxid: String(2 + Math.floor(seed() * 3_000_000)), gene: names[i % 50]! }))
  const base = { exclude: [] as string[], sources: new Set([1, 2, 3]), coverage: null, termCount: 50 }

  it("round-trips 200 + 200 taxa and 150 cells with nothing dropped", () => {
    const include = taxa(200)
    const exclude = taxa(200)
    const qs = buildGenesQueryString({
      ...base,
      names,
      includeTaxids: include,
      excludeTaxids: exclude,
      listFilters: { includeTaxids: [], includeNames: [], nameMatch: "any", includeCells: cells },
    })
    const parsed = parseGenesSearchParams(new URLSearchParams(qs))
    assert.deepEqual(parsed.includeTaxids, include)
    assert.deepEqual(parsed.excludeTaxids, exclude)
    assert.deepEqual(listFiltersFromUrlState(parsed).includeCells, cells)
  })

  it("keeps a heavy session (50 names, 30 + 30 taxa, 100 cells) under the 2,000-character budget", () => {
    const qs = buildGenesQueryString({
      ...base,
      names,
      includeTaxids: taxa(30),
      excludeTaxids: taxa(30),
      listFilters: { includeTaxids: [], includeNames: [], nameMatch: "any", includeCells: cells.slice(0, 100) },
    })
    assert.ok(qs.length < 2000, `${qs.length}`)
  })

  it("keeps the extreme session (200 + 200 taxa, 150 cells) under 3,500", () => {
    const qs = buildGenesQueryString({
      ...base,
      names,
      includeTaxids: taxa(200),
      excludeTaxids: taxa(200),
      listFilters: { includeTaxids: [], includeNames: [], nameMatch: "any", includeCells: cells },
    })
    assert.ok(qs.length < 3500, `${qs.length}`)
  })

  it("keeps a typical session short and readable", () => {
    const qs = buildGenesQueryString({
      ...base,
      names: ["TP53", "MDM2", "BRCA1"],
      termCount: 3,
      includeTaxids: [40674, 8782],
    })
    assert.equal(qs, "names=TP53,MDM2,BRCA1&itax=40674,8782")
  })

  it("still reads the plain lists older links carry", () => {
    const parsed = parseGenesSearchParams(
      new URLSearchParams("names=TP53,MDM2&itax=40674,8782&c=40674:TP53,all:MDM2&t=40674"),
    )
    assert.deepEqual(parsed.includeTaxids, [40674, 8782])
    const lf = listFiltersFromUrlState(parsed)
    assert.deepEqual(lf.includeCells, [
      { taxid: "40674", gene: "TP53" },
      { taxid: "all", gene: "MDM2" },
    ])
    assert.deepEqual(lf.includeTaxids, ["40674"])
  })
})

describe("ignored parts of a link", () => {
  it("counts wildcards, names past the limit and unknown sources, and tells so", () => {
    const names = Array.from({ length: 55 }, (_, i) => `G${i}`).concat("seleno*")
    const parsed = parseGenesSearchParams(new URLSearchParams({ names: names.join(","), sources: "1,9,x" }))
    assert.deepEqual(parsed.ignored, { wildcards: 1, extraNames: 5, sources: 2 })
    assert.deepEqual(parsed.sources, [1])
    assert.match(describeIgnored(parsed.ignored) ?? "", /5 gene names over the limit of 50.*1 prefix name.*2 unknown sources/)
  })

  it("falls back to every source when none of the codes is valid", () => {
    assert.equal(parseGenesSearchParams(new URLSearchParams("sources=9")).sources, null)
  })

  it("says nothing about a clean link", () => {
    assert.equal(describeIgnored(parseGenesSearchParams(new URLSearchParams("names=TP53")).ignored), null)
  })
})

describe("compare params", () => {
  const ID = "b9bffc2b17ac67101cf567bd3549641c"

  it("reads the gene and the chosen annotations, dropping invalid and repeated ids", () => {
    const parsed = parseGenesSearchParams(new URLSearchParams(`view=compare&cg=TP53&cp=${ID},${ID},bad,${ID.replace("b9", "c1")}`))
    assert.equal(parsed.cg, "TP53")
    assert.deepEqual(parsed.cp, [ID, ID.replace("b9", "c1")])
  })

  it("writes them only on the Compare tab", () => {
    const base = { names: ["TP53"], exclude: [], sources: new Set([1, 2, 3]), coverage: null, termCount: 1, compareGene: "TP53", comparePicks: [ID] }
    const onCompare = buildGenesQueryString({ ...base, view: "compare" })
    assert.match(onCompare, /cg=TP53/)
    assert.match(onCompare, new RegExp(`cp=${ID}`))
    const elsewhere = buildGenesQueryString({ ...base, view: "annotations" })
    assert.doesNotMatch(elsewhere, /cg=|cp=/)
  })
})
