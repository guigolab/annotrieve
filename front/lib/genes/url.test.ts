import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  buildGenesQueryString,
  describeIgnored,
  listFiltersFromUrlState,
  parseGenesSearchParams,
} from "./url"

describe("buildGenesQueryString", () => {
  it("omits full sources", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
    })
    assert.equal(qs, "names=TP53")
  })

  it("writes t, g, exclude via listFilters", () => {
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
    })
    assert.equal(
      qs,
      "exclude=EGFR&t=9606&g=TP53&sources=1",
    )
  })

  it("writes include/exclude taxids", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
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
      viewRank: null,
    })
    assert.equal(qs, "names=TP53,EGFR")
  })

  it("omits view when presence (default)", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      view: "presence",
    })
    assert.equal(qs, "names=TP53")
  })

  it("writes non-default view", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      view: "annotations",
    })
    assert.equal(qs, "names=TP53&view=annotations")
  })

  it("omits default unit and writes species", () => {
    const omitted = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
      unit: "annotations",
    })
    assert.equal(omitted, "names=TP53")
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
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
      viewRank: null,
    })
    assert.equal(qs.includes("rank="), false)
  })

  it("writes keep and q when non-default, and never sort or group", () => {
    const qs = buildGenesQueryString({
      names: ["TP53"],
      exclude: [],
      sources: new Set([1, 2, 3]),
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

  it("ignores legacy match/cov/include/exclude_tax and the dropped lo/hi/ry params", () => {
    const usp = new URLSearchParams(
      "names=TP53&match=all&cov=2-4&include=9606&exclude_tax=7227&lo=1&hi=3&ry=2020-2022",
    )
    const parsed = parseGenesSearchParams(usp)
    assert.deepEqual(parsed.names, ["TP53"])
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

  it("ignores the old sort, dir and group params: the sort is `o=` now", () => {
    const parsed = parseGenesSearchParams(
      new URLSearchParams("names=TP53&sort=coverage&dir=asc&group=order"),
    )
    assert.deepEqual(parsed.names, ["TP53"])
    assert.equal(parsed.sort, null)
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
  const base = { exclude: [] as string[], sources: new Set([1, 2, 3]) }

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

describe("selection and sort params", () => {
  const ID = "b9bffc2b17ac67101cf567bd3549641c"
  const ID2 = ID.replace("b9", "c1")
  const base = { names: ["TP53"], exclude: [], sources: new Set([1, 2, 3]) }

  it("reads the ticked annotations and genes, dropping invalid and repeated ids", () => {
    const parsed = parseGenesSearchParams(new URLSearchParams(`s=${ID},${ID},bad,${ID2}:7`))
    assert.deepEqual(parsed.selection, { all: false, ids: [ID], adds: [], genes: [`${ID2}:7`] })
  })

  it("still reads the cp= of a Compare link", () => {
    const parsed = parseGenesSearchParams(new URLSearchParams(`view=compare&cp=${ID},${ID2}`))
    assert.deepEqual(parsed.selection?.ids, [ID, ID2])
  })

  it("writes the selection on every tab", () => {
    for (const view of ["annotations", "compare", "presence"] as const) {
      assert.match(buildGenesQueryString({ ...base, view, selection: ID }), new RegExp(`s=${ID}`))
    }
  })

  it("writes the sort only when it is not the default, and reads it back", () => {
    assert.doesNotMatch(buildGenesQueryString({ ...base, sort: "coverage", sortDir: "desc" }), /o=/)
    const qs = buildGenesQueryString({ ...base, sort: "species", sortDir: "asc" })
    assert.match(qs, /o=species\.asc/)
    assert.deepEqual(parseGenesSearchParams(new URLSearchParams(qs)).sort, { sort: "species", sortDir: "asc" })
    const none = buildGenesQueryString({ ...base, sort: null, sortDir: "desc" })
    assert.deepEqual(parseGenesSearchParams(new URLSearchParams(none)).sort, { sort: null, sortDir: "desc" })
  })

  it("ignores a sort it does not know", () => {
    assert.equal(parseGenesSearchParams(new URLSearchParams("o=banana.up")).sort, null)
    assert.equal(parseGenesSearchParams(new URLSearchParams("o=species")).sort, null)
  })
})
