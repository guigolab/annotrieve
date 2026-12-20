import assert from "node:assert/strict"
import { describe, it, beforeEach } from "node:test"

import { EMPTY_LIST_FILTERS } from "./list-filters"
import { useGenesStore } from "./store"
import { DEFAULT_COUNT_UNIT } from "./view"

describe("useGenesStore selection", () => {
  beforeEach(() => {
    useGenesStore.setState({
      listFilters: { ...EMPTY_LIST_FILTERS },
      unit: DEFAULT_COUNT_UNIT,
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

  it("relabelTaxa leaves the taxa alone when the labels are already right", () => {
    const include = [{ taxid: 9606, label: "Homo sapiens" }]
    useGenesStore.getState().setTaxa(include, [])
    useGenesStore.getState().relabelTaxa(() => "Homo sapiens")
    assert.equal(useGenesStore.getState().includeTaxa, include)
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

  it("hydrateFromUrl drops every wildcard (prefixes are picked in the sheet)", () => {
    useGenesStore.getState().hydrateFromUrl({ queryNames: ["tp53", "seleno*", "se*", "sel*no"] })
    assert.deepEqual(useGenesStore.getState().queryNames, ["tp53"])
  })

  it("hydrateFromUrl accepts view", () => {
    useGenesStore.getState().hydrateFromUrl({ view: "compare" })
    assert.equal(useGenesStore.getState().view, "compare")
  })

  it("clearGeneSet resets view to presence", () => {
    useGenesStore.getState().setView("compare")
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
    assert.equal(st.viewRank, "order")
    assert.equal(st.keep, "best")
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
