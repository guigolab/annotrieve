import assert from "node:assert/strict"
import { describe, it, beforeEach } from "node:test"

import { EMPTY_LIST_FILTERS } from "./list-filters"
import { activeNames, useGenesStore } from "./store"
import { DEFAULT_COUNT_UNIT } from "./view"

describe("activeNames", () => {
  it("drops excluded", () => {
    assert.deepEqual(
      activeNames(["TP53", "BRCA1", "EGFR"], new Set(["brca1"])),
      ["TP53", "EGFR"],
    )
  })
})

describe("useGenesStore selection", () => {
  beforeEach(() => {
    useGenesStore.setState({
      listFilters: { ...EMPTY_LIST_FILTERS },
      unit: DEFAULT_COUNT_UNIT,
      coverage: null,
      excluded: new Set(),
      sources: new Set([1, 2, 3]),
      expanded: new Set(),
    })
  })

  it("patchListFilters stores include taxids", () => {
    useGenesStore.getState().patchListFilters({
      ...EMPTY_LIST_FILTERS,
      includeTaxids: ["9606"],
    })
    assert.deepEqual(useGenesStore.getState().listFilters.includeTaxids, [
      "9606",
    ])
  })

  it("patchListFilters stores include cells", () => {
    useGenesStore.getState().patchListFilters({
      ...EMPTY_LIST_FILTERS,
      includeCells: [{ taxid: "7742", gene: "TP53" }],
    })
    assert.equal(
      useGenesStore.getState().listFilters.includeCells[0]?.taxid,
      "7742",
    )
  })

  it("setTaxa stores labels and clears list taxid filters", () => {
    useGenesStore.getState().patchListFilters({
      ...EMPTY_LIST_FILTERS,
      includeTaxids: ["9606"],
    })
    useGenesStore.getState().setTaxa(
      [{ taxid: 9606, label: "Homo sapiens" }],
      [{ taxid: 7227, label: "Drosophila melanogaster" }],
    )
    const st = useGenesStore.getState()
    assert.deepEqual(st.includeTaxa, [
      { taxid: 9606, label: "Homo sapiens" },
    ])
    assert.deepEqual(st.excludeTaxa, [
      { taxid: 7227, label: "Drosophila melanogaster" },
    ])
    assert.deepEqual(st.listFilters.includeTaxids, [])
  })

  it("relabelTaxa updates labels from the tree", () => {
    useGenesStore.getState().setTaxa(
      [{ taxid: 9606, label: "9606" }],
      [],
    )
    useGenesStore.getState().relabelTaxa((id) =>
      id === 9606 ? "Homo sapiens" : undefined,
    )
    assert.equal(
      useGenesStore.getState().includeTaxa[0]?.label,
      "Homo sapiens",
    )
  })
})

describe("view", () => {
  beforeEach(() => {
    useGenesStore.setState({
      view: "presence",
      queryNames: ["TP53"],
      queryText: "",
    })
  })

  it("setView changes the active lens", () => {
    useGenesStore.getState().setView("annotations")
    assert.equal(useGenesStore.getState().view, "annotations")
  })

  it("hydrateFromUrl keeps valid prefix terms and drops malformed wildcards", () => {
    useGenesStore.getState().hydrateFromUrl({ queryNames: ["tp53", "seleno*", "se*", "sel*no"] })
    assert.deepEqual(useGenesStore.getState().queryNames, ["tp53", "seleno*"])
  })

  it("hydrateFromUrl accepts view", () => {
    useGenesStore.getState().hydrateFromUrl({ view: "selection" })
    assert.equal(useGenesStore.getState().view, "selection")
  })

  it("clearGeneSet resets view to presence", () => {
    useGenesStore.getState().setView("selection")
    useGenesStore.getState().clearGeneSet()
    const st = useGenesStore.getState()
    assert.equal(st.view, "presence")
    assert.deepEqual(st.queryNames, [])
  })
})

describe("resetViewFilters", () => {
  beforeEach(() => {
    useGenesStore.setState({
      listFilters: {
        ...EMPTY_LIST_FILTERS,
        includeTaxids: ["9606"],
        includeNames: ["TP53"],
      },
      sources: new Set([1]),
      coverage: { min: 2, max: 2 },
      viewRank: "order",
      excluded: new Set(["egfr"]),
      expanded: new Set(["7742"]),
      queryNames: ["TP53", "EGFR"],
      includeTaxa: [],
      excludeTaxa: [],
    })
  })

  it("clears list controls but leaves Distribution viewRank", () => {
    useGenesStore.getState().resetViewFilters()
    const st = useGenesStore.getState()
    assert.deepEqual(st.listFilters, EMPTY_LIST_FILTERS)
    assert.deepEqual([...st.sources].sort(), [1, 2, 3])
    assert.equal(st.coverage, null)
    assert.equal(st.viewRank, "order")
    assert.equal(st.keep, "all")
    assert.equal(st.search, "")
  })

  it("does not clear the gene set or expanded nodes", () => {
    useGenesStore.getState().resetViewFilters()
    const st = useGenesStore.getState()
    assert.deepEqual(st.queryNames, ["TP53", "EGFR"])
    assert.ok(st.expanded.has("7742"))
  })

  it("clears excluded name filters", () => {
    useGenesStore.getState().resetViewFilters()
    assert.equal(useGenesStore.getState().excluded.size, 0)
  })
})
