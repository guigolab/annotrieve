import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import {
  mockJsonResponse,
  uninstallFetchMock,
  withFetchHandler,
} from "@/lib/test/mock-fetch"
import {
  COMPARE_CONCURRENCY,
  pinInputFromGene,
  resolveCompareModels,
  resolveGenesForNames,
} from "@/lib/genes/compare-models"

function gene(
  partial: Partial<AnnotationGeneRow> & Pick<AnnotationGeneRow, "local_id">,
): AnnotationGeneRow {
  return {
    feature_type: "gene",
    seqid: "chr1",
    start: 1,
    end: 100,
    strand: "+",
    biotype: null,
    primary_name: "TP53",
    ...partial,
  }
}

afterEach(() => {
  uninstallFetchMock()
})

describe("pinInputFromGene", () => {
  it("includes alias matches, primary name, and fallback in queryNames", () => {
    const input = pinInputFromGene(
      "ann-1",
      "Homo sapiens",
      1,
      gene({
        local_id: 7,
        primary_name: "TP53",
        matches: [
          { input: "P53", name: "TP53", ns: "symbol" },
          { input: "tp53", name: "TP53", ns: "symbol" },
        ],
      }),
      "P53",
    )
    assert.ok(input)
    assert.deepEqual(input!.queryNames, ["p53", "tp53"])
  })
})

describe("resolveGenesForNames", () => {
  it("groups by matches.input, marks ambiguous and missing", async () => {
    withFetchHandler(() =>
      mockJsonResponse({
        total: 3,
        limit: 20,
        offset: 0,
        results: [
          gene({
            local_id: 1,
            primary_name: "TP53",
            matches: [{ input: "p53", name: "TP53", ns: "symbol" }],
          }),
          gene({
            local_id: 2,
            primary_name: "TP53",
            seqid: "chr17",
            matches: [{ input: "p53", name: "TP53", ns: "symbol" }],
          }),
          gene({
            local_id: 3,
            primary_name: "BRCA1",
            matches: [{ input: "brca1", name: "BRCA1", ns: "symbol" }],
          }),
        ],
      }),
    )

    const resolved = await resolveGenesForNames("ann-1", [
      " P53 ",
      "BRCA1",
      "MISSING",
    ])
    assert.equal(resolved.byName.has("p53"), true)
    assert.equal(resolved.byName.get("p53")!.local_id, 1)
    assert.equal(resolved.byName.has("brca1"), true)
    assert.deepEqual(resolved.ambiguousNames, ["p53"])
    assert.deepEqual(resolved.missingNames, ["missing"])
  })
})

describe("resolveCompareModels", () => {
  const found = (id: number) => ({
    byName: new Map([["tp53", gene({ local_id: id })]]),
    ambiguousNames: [] as string[],
    missingNames: [] as string[],
  })
  const none = { byName: new Map(), ambiguousNames: [] as string[], missingNames: ["tp53"] }

  it("keeps annotation order, and counts the ones without the gene or that fail", async () => {
    const targets = ["a", "b", "c", "d"].map((annotationId) => ({ annotationId, species: annotationId, source: 1 }))
    const out = await resolveCompareModels(
      targets,
      " TP53 ",
      async (id) => {
        if (id === "b") return none
        if (id === "d") throw new Error("boom")
        return found(id === "a" ? 1 : 3)
      },
      async () => {},
    )
    assert.deepEqual(out.models.map((m) => m.annotationId), ["a", "c"])
    assert.deepEqual(out.missing, ["b", "d"])
    assert.equal(out.ambiguous, 0)
  })

  it("never runs more lookups at once than the server serves", async () => {
    let live = 0
    let peak = 0
    const targets = Array.from({ length: 12 }, (_, i) => ({ annotationId: `a${i}`, species: "s", source: 1 }))
    await resolveCompareModels(targets, "tp53", async () => {
      live++
      peak = Math.max(peak, live)
      await new Promise((r) => setTimeout(r, 5))
      live--
      return found(1)
    })
    assert.ok(peak <= COMPARE_CONCURRENCY && peak > 1, `peak ${peak}`)
  })

  it("tries a busy lookup again before counting the annotation as missing", async () => {
    let calls = 0
    const waits: number[] = []
    const out = await resolveCompareModels(
      [{ annotationId: "a", species: "s", source: 1 }],
      "tp53",
      async () => {
        calls++
        if (calls < 3) throw new Error("503 busy")
        return found(1)
      },
      async (ms) => {
        waits.push(ms)
      },
    )
    assert.equal(out.models.length, 1)
    assert.equal(calls, 3)
    assert.deepEqual(waits, [600, 1200])
  })
})
