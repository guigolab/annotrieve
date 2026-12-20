import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import type { LocusRow } from "@/lib/api/xrefs-types"
import { uninstallFetchMock } from "@/lib/test/mock-fetch"
import { resolveCompareModels } from "@/lib/genes/compare-models"

afterEach(() => {
  uninstallFetchMock()
})

describe("resolveCompareModels", () => {
  const row = (annotation_id: string, local_id: number, over: Partial<LocusRow> = {}): LocusRow =>
    ({
      annotation_id,
      local_id,
      locus_ref: `${annotation_id}:${local_id}`,
      gene_id: `gene-${local_id}`,
      symbol: "TP53",
      primary_name: "TP53",
      terms: [0],
      matched_names: ["tp53"],
      matched_via: "symbol",
      seqid: "chr1",
      start: local_id * 10,
      end: local_id * 10 + 5,
      strand: "+",
      ...over,
    }) as LocusRow
  const ids = (xs: string[]) => xs.map((annotationId) => ({ annotationId, species: annotationId, source: 1 }))

  it("gives every gene found, annotation by annotation, genes in the order typed; counts the empty ones", async () => {
    const rows = [
      row("a", 2, { matched_names: ["egfr"], primary_name: "EGFR" }),
      row("a", 1),
      row("c", 5, { matched_names: ["egfr"], primary_name: "EGFR" }),
    ]
    const out = await resolveCompareModels(ids(["a", "b", "c"]), [" TP53 ", "egfr"], async () => rows, async () => {})
    assert.deepEqual(out.models.map((m) => `${m.annotationId}:${m.localId}`), ["a:1", "a:2", "c:5"])
    assert.deepEqual(out.missing, ["b"])
  })

  it("draws the first copy of a name and counts the others as ambiguous", async () => {
    const out = await resolveCompareModels(ids(["a"]), ["tp53"], async () => [row("a", 1), row("a", 2)], async () => {})
    assert.deepEqual(out.models.map((m) => m.localId), [1])
    assert.equal(out.ambiguous, 1)
  })

  it("draws a gene once when two names reach it", async () => {
    const out = await resolveCompareModels(ids(["a"]), ["p53", "tp53"], async () => [row("a", 3, { matched_names: ["p53", "tp53"] })], async () => {})
    assert.equal(out.models.length, 1)
    assert.equal(out.ambiguous, 0)
  })

  it("marks a gene found only through an alias", async () => {
    const out = await resolveCompareModels(ids(["a"]), ["p53"], async () => [row("a", 1, { matched_names: ["p53"], matched_via: "alias" })], async () => {})
    assert.equal(out.models[0]!.viaAlias, true)
  })

  it("asks once per hundred annotations", async () => {
    const calls: number[] = []
    await resolveCompareModels(ids(Array.from({ length: 230 }, (_, i) => `a${i}`)), ["tp53"], async (annotationIds) => {
      calls.push(annotationIds.length)
      return []
    })
    assert.deepEqual(calls.sort((x, y) => y - x), [100, 100, 30])
  })

  it("tries a busy request again, then leaves the annotations missing if it never answers", async () => {
    let calls = 0
    const waits: number[] = []
    const ok = await resolveCompareModels(
      ids(["a"]),
      ["tp53"],
      async () => {
        calls++
        if (calls < 3) throw new Error("503 busy")
        return [row("a", 1)]
      },
      async (ms) => {
        waits.push(ms)
      },
    )
    assert.equal(ok.models.length, 1)
    assert.deepEqual(waits, [600, 1200])
    const down = await resolveCompareModels(ids(["a"]), ["tp53"], async () => Promise.reject(new Error("boom")), async () => {})
    assert.deepEqual(down.missing, ["a"])
  })
})
