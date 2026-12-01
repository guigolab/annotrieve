import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import { XrefsApiError } from "@/lib/api/xrefs"
import { sanitizePins, useCompareStore, type TranscriptPin } from "@/lib/genes/compare-store"
import { checkPins, describeDropped, isSameGene, judgePin } from "@/lib/genes/pin-validation"

function pin(over: Partial<TranscriptPin> = {}): TranscriptPin {
  const annotationId = over.annotationId ?? "ann-1"
  const localId = over.localId ?? 1
  return {
    id: `${annotationId}:${localId}`,
    annotationId,
    localId,
    species: "Homo sapiens",
    source: 3,
    geneName: "TP53",
    queryNames: ["tp53"],
    seqid: "chr17",
    geneStart: 100,
    geneEnd: 200,
    strand: "-",
    sourceGeneId: "ENSG1",
    transcriptId: null,
    ...over,
  }
}

function row(over: Partial<AnnotationGeneRow> = {}): AnnotationGeneRow {
  return {
    local_id: 1,
    source_gene_id: "ENSG1",
    feature_type: "gene",
    seqid: "chr17",
    start: 100,
    end: 200,
    strand: "-",
    biotype: null,
    primary_name: "TP53",
    ...over,
  }
}

const notFound = (code: string) => new XrefsApiError("not found", 404, { code, message: "x" })

describe("isSameGene / judgePin", () => {
  it("matches by source gene id when both have one", () => {
    assert.equal(isSameGene(pin(), row()), true)
    assert.equal(isSameGene(pin(), row({ source_gene_id: "ENSG2", primary_name: "TP53" })), false)
  })

  it("falls back to the name, then to the exact place, when there is no source id", () => {
    assert.equal(isSameGene(pin({ sourceGeneId: null }), row({ source_gene_id: null })), true)
    assert.equal(isSameGene(pin({ sourceGeneId: null }), row({ source_gene_id: null, primary_name: "MDM2", start: 5 })), false)
    assert.equal(isSameGene(pin({ sourceGeneId: null }), row({ source_gene_id: null, primary_name: "MDM2" })), true)
  })

  it("is ok when nothing moved, moved when the same gene has new coordinates", () => {
    assert.deepEqual(judgePin(pin(), row()), { kind: "ok" })
    const v = judgePin(pin(), row({ start: 110, end: 220 }))
    assert.equal(v.kind, "moved")
    assert.deepEqual(v.kind === "moved" && v.update, { seqid: "chr17", geneStart: 110, geneEnd: 220, strand: "-" })
  })

  it("is gone when the id now holds another gene", () => {
    assert.deepEqual(judgePin(pin(), row({ source_gene_id: "OTHER", primary_name: "BRCA1" })), { kind: "gone" })
  })
})

describe("checkPins", () => {
  it("drops a pin only on a not-found error and keeps it on any other failure", async () => {
    const pins = [pin({ localId: 1 }), pin({ localId: 2 }), pin({ localId: 3 }), pin({ localId: 4 })]
    const result = await checkPins(pins, async (_a, id) => {
      if (id === 2) throw notFound("gene_not_found")
      if (id === 3) throw new XrefsApiError("busy", 503)
      if (id === 4) throw notFound("shard_not_found")
      return row({ local_id: id })
    })
    assert.deepEqual(result.gone.map((p) => p.localId).sort(), [2, 4])
    assert.equal(result.verdicts.get("ann-1:3")?.kind, "unknown")
    assert.equal(result.incomplete, true)
  })

  it("does not treat a bare 404 (a proxy, a wrong base path) as gone", async () => {
    const result = await checkPins([pin()], async () => {
      throw new XrefsApiError("404 /genes", 404)
    })
    assert.equal(result.gone.length, 0)
    assert.equal(result.incomplete, true)
  })

  it("reports moved pins and respects the concurrency limit", async () => {
    let live = 0
    let peak = 0
    const pins = Array.from({ length: 12 }, (_, i) => pin({ localId: i + 1 }))
    const result = await checkPins(
      pins,
      async (_a, id) => {
        live += 1
        peak = Math.max(peak, live)
        await new Promise((r) => setTimeout(r, 2))
        live -= 1
        return row({ local_id: id, start: id === 5 ? 999 : 100 })
      },
      { concurrency: 3 },
    )
    assert.ok(peak <= 3)
    assert.equal(result.incomplete, false)
    assert.equal(result.moved.size, 1)
    assert.equal(result.moved.get("ann-1:5")?.geneStart, 999)
  })
})

describe("describeDropped", () => {
  it("names up to three and counts the rest", () => {
    const pins = [1, 2, 3, 4, 5].map((i) => pin({ localId: i, geneName: `G${i}`, species: `S${i}` }))
    assert.equal(describeDropped(pins), "G1 (S1), G2 (S2), G3 (S3) and 2 more")
    assert.equal(describeDropped(pins.slice(0, 2)), "G1 (S1) and G2 (S2)")
    assert.equal(describeDropped(pins.slice(0, 1)), "G1 (S1)")
  })
})

describe("sanitizePins", () => {
  it("drops damaged and duplicate entries and caps the list", () => {
    const good = pin()
    const out = sanitizePins([good, good, { annotationId: "", localId: 1 }, null, { annotationId: "a", localId: "x" }, { annotationId: "b", localId: 2 }])
    assert.deepEqual(out.map((p) => p.id), ["ann-1:1", "b:2"])
    assert.deepEqual(sanitizePins("nope"), [])
    assert.equal(sanitizePins(Array.from({ length: 80 }, (_, i) => ({ annotationId: "a", localId: i }))).length, 40)
  })
})

describe("applyValidation", () => {
  beforeEach(() => {
    useCompareStore.setState({ pins: [], validatedVersion: null })
  })

  it("drops, refreshes and records the version, leaving pins added meanwhile alone", () => {
    useCompareStore.setState({ pins: [pin({ localId: 1 }), pin({ localId: 2 }), pin({ localId: 3 })] })
    useCompareStore
      .getState()
      .applyValidation(["ann-1:1"], new Map([["ann-1:2", { seqid: "chr1", geneStart: 7, geneEnd: 9, strand: "+" }]]), "v2")
    const s = useCompareStore.getState()
    assert.deepEqual(s.pins.map((p) => p.id), ["ann-1:2", "ann-1:3"])
    assert.equal(s.pins[0]!.geneStart, 7)
    assert.equal(s.validatedVersion, "v2")
  })
})
