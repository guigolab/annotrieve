import { describe, it } from "node:test"
import assert from "node:assert/strict"

import { NAME_MATCH_CAVEAT, tsvCommentHeader } from "@/lib/genes/tsv-header"

describe("tsvCommentHeader", () => {
  it("states the query, scope, version and caveat as comment lines", () => {
    const head = tsvCommentHeader({ what: "annotation list", names: ["tp53", "egfr"], includeTaxids: [40674], dataVersion: "abc" })
    const lines = head.trimEnd().split("\n")
    assert.ok(lines.every((l) => l.startsWith("# ")))
    assert.deepEqual(lines.slice(1), ["# names: tp53,egfr", "# scope: include taxids 40674", "# data_version: abc", `# ${NAME_MATCH_CAVEAT}`])
  })
})
