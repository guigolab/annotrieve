import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { types } from "mobx-state-tree"
import {
  interceptSequenceNavigation,
  refNameOf,
  registerSequenceSearch,
  searchSequences,
  sequenceLocString,
} from "./jbrowse-sequence-search"
import { getFetchCalls, mockJsonResponse, uninstallFetchMock, withFetchHandler } from "@/lib/test/mock-fetch"

const rows = [
  { sequence_name: "scaffold_126", genbank_accession: "ML000126.1", refseq_accession: "NW_000126.1", length: 81998 },
  { sequence_name: "scaffold_001", genbank_accession: "ML000001.1", length: 500000 },
]
const cleanups: Array<() => void> = []

function register(loaded: string[] = []) {
  const opened: string[] = []
  cleanups.push(
    registerSequenceSearch("Asm", {
      accession: "GCA_1.1",
      loaded: () => new Set(loaded),
      open: (row) => opened.push(String(row.sequence_name)),
    }),
  )
  withFetchHandler(() => mockJsonResponse({ total: 2, offset: 0, limit: 10, results: rows }))
  return opened
}

afterEach(() => {
  uninstallFetchMock()
  while (cleanups.length) cleanups.pop()!()
})

describe("refNameOf", () => {
  it("reads the sequence name of a single location", () => {
    assert.equal(refNameOf("scaffold_1"), "scaffold_1")
    assert.equal(refNameOf("scaffold_1:1..100"), "scaffold_1")
    assert.equal(refNameOf("scaffold_1:1,000-2,000"), "scaffold_1")
    assert.equal(refNameOf("HLA:A:1..5"), "HLA:A")
    assert.equal(refNameOf("a:1..2 b:1..2"), null)
    assert.equal(refNameOf("  "), null)
  })
})

describe("searchSequences", () => {
  it("asks the API with the query and turns rows into locations", async () => {
    register()
    const results = await searchSequences("Asm", " scaffold ")
    assert.ok(getFetchCalls()[0].url.includes("/assemblies/GCA_1.1/sequences?") && getFetchCalls()[0].url.includes("q=scaffold"))
    assert.deepEqual(results.map((r) => r.getLocation()), ["scaffold_126:1..81998", "scaffold_001:1..100000"])
  })

  it("shows the accession the query matched", async () => {
    register()
    const [first] = await searchSequences("Asm", "NW_000126")
    assert.equal(first.getDisplayString(), "scaffold_126 (NW_000126.1)")
  })

  it("leaves out loaded names JBrowse already suggests", async () => {
    register(["scaffold_001"])
    const results = await searchSequences("Asm", "scaffold")
    assert.deepEqual(results.map((r) => r.getLabel()), ["scaffold_126"])
  })

  it("exact search keeps only sequences one identifier equals", async () => {
    register()
    const results = await searchSequences("Asm", "ml000126.1", "exact")
    assert.deepEqual(results.map((r) => r.getLabel()), ["scaffold_126"])
  })

  it("returns nothing for an unknown assembly, a blank query or an API error", async () => {
    assert.deepEqual(await searchSequences("Other", "x"), [])
    register()
    assert.deepEqual(await searchSequences("Asm", "  "), [])
    withFetchHandler(() => mockJsonResponse({}, { status: 500 }))
    assert.deepEqual(await searchSequences("Asm", "x"), [])
  })
})

describe("interceptSequenceNavigation", () => {
  const View = types
    .model({ id: types.identifier })
    .volatile(() => ({ navigated: [] as string[] }))
    .actions((self) => ({
      navToLocString(loc: string) {
        self.navigated.push(loc)
        return Promise.resolve()
      },
    }))

  it("hands a suggested sequence that is not loaded to the page instead of JBrowse", async () => {
    const opened = register(["scaffold_001"])
    await searchSequences("Asm", "scaffold")
    const view = View.create({ id: "v" })
    cleanups.push(interceptSequenceNavigation(view, "Asm"))
    await view.navToLocString(sequenceLocString(rows[0]))
    assert.deepEqual(opened, ["scaffold_126"])
    assert.deepEqual(view.navigated, [])
  })

  it("never hands over a sequence suggested for another assembly, or after the page left", async () => {
    register(["scaffold_001"])
    await searchSequences("Asm", "scaffold")
    const opened: string[] = []
    cleanups.push(
      registerSequenceSearch("Other", { accession: "GCA_2.1", loaded: () => new Set(), open: (r) => opened.push(String(r.sequence_name)) }),
    )
    const other = View.create({ id: "o" })
    cleanups.push(interceptSequenceNavigation(other, "Other"))
    await other.navToLocString("scaffold_126:1..500")
    assert.deepEqual(opened, [])
    assert.deepEqual(other.navigated, ["scaffold_126:1..500"])
    // the assembly registers again (new page): earlier suggestions are gone
    const again: string[] = []
    cleanups.push(registerSequenceSearch("Asm", { accession: "GCA_1.1", loaded: () => new Set(), open: (r) => again.push(String(r.sequence_name)) }))
    const view = View.create({ id: "v2" })
    cleanups.push(interceptSequenceNavigation(view, "Asm"))
    await view.navToLocString("scaffold_126:1..500")
    assert.deepEqual(again, [])
  })

  it("lets JBrowse handle loaded sequences and names it never suggested", async () => {
    const opened = register(["scaffold_001"])
    await searchSequences("Asm", "scaffold")
    const view = View.create({ id: "v" })
    cleanups.push(interceptSequenceNavigation(view, "Asm"))
    await view.navToLocString("scaffold_001:1..10")
    await view.navToLocString("unknown_9:1..10")
    assert.deepEqual(opened, [])
    assert.deepEqual(view.navigated, ["scaffold_001:1..10", "unknown_9:1..10"])
  })
})
