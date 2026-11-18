import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { downloadLoci } from "@/lib/api/xrefs"
import { LOCI_MAX_ANNOTATION_IDS, planLociExport } from "@/lib/genes/loci-export"
import {
  getFetchCalls,
  mockBlobResponse,
  uninstallFetchMock,
  withFetchHandler,
} from "@/lib/test/mock-fetch"

const base = { names: ["tp53", "seleno*"], includeTaxids: [40674], excludeTaxids: [] }

afterEach(() => uninstallFetchMock())

describe("planLociExport", () => {
  it("streams a plain link when the table is not narrowed", () => {
    const plan = planLociExport({ ...base, visibleIds: ["a", "b", "c"], scopeTotal: 3 })
    assert.equal(plan.method, "get")
    assert.equal(plan.restrictedToVisible, false)
    assert.equal(plan.params.annotation_ids, null)
    assert.deepEqual(plan.params.names, ["tp53", "seleno*"])
    assert.deepEqual(plan.params.include_taxids, [40674])
    assert.equal(plan.params.exclude_taxids, null)
  })

  it("sends the visible ids when filters narrow the table", () => {
    const plan = planLociExport({ ...base, visibleIds: ["a", "b"], scopeTotal: 10 })
    assert.equal(plan.method, "post")
    assert.equal(plan.restrictedToVisible, true)
    assert.deepEqual(plan.params.annotation_ids, ["a", "b"])
  })

  it("falls back to the whole scope past the server's id limit", () => {
    const ids = Array.from({ length: LOCI_MAX_ANNOTATION_IDS + 1 }, (_, i) => `a${i}`)
    const plan = planLociExport({ ...base, visibleIds: ids, scopeTotal: ids.length + 5 })
    assert.equal(plan.method, "get")
    assert.equal(plan.filtersDropped, true)
    assert.equal(plan.params.annotation_ids, null)
  })

  it("an empty table is not treated as a restriction", () => {
    const plan = planLociExport({ ...base, visibleIds: [], scopeTotal: 4 })
    assert.equal(plan.restrictedToVisible, false)
  })
})

describe("downloadLoci", () => {
  it("POSTs the canonical body and returns the file", async () => {
    withFetchHandler(() =>
      mockBlobResponse(new Blob(["#end rows=1 complete=true\n"]), {
        headers: { "Content-Disposition": 'attachment; filename="loci.tsv"' },
      }),
    )
    const out = await downloadLoci(
      { names: ["TP53", "tp53", "Seleno*"], annotation_ids: ["a", "b"], alias: "off" },
      "tsv",
    )
    assert.equal(out.filename, "loci.tsv")
    const call = getFetchCalls()[0]!
    assert.equal(call.method, "POST")
    assert.match(call.url, /\/loci$/)
    assert.deepEqual(JSON.parse(String(call.body)), {
      names: ["seleno*", "tp53"],
      annotation_ids: ["a", "b"],
      alias: "off",
      format: "tsv",
    })
  })
})
