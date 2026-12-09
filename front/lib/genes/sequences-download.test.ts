import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pinIdFor, type TranscriptPin } from "./compare-store"
import {
  buildSequencesBody,
  clampBufferBp,
  formatSequenceCount,
  MAX_SEQUENCES_BUFFER_BP,
  sequenceCount,
  skippedNote,
} from "./sequences-download"
import type { DownloadEstimate } from "@/lib/api/xrefs-types"

const estimate = (o: Partial<DownloadEstimate>): DownloadEstimate => ({
  id: "x",
  data_version: "v",
  n_genes: 10,
  n_genes_at_least: 10,
  complete: true,
  est_bp_upper_bound: 0,
  max_genes: 1000,
  max_sequences: 5000,
  over_limit: false,
  cached: false,
  ...o,
})

function pin(n: number, overrides: Partial<TranscriptPin> = {}): TranscriptPin {
  return {
    id: pinIdFor(`ann-${n}`, n),
    annotationId: `ann-${n}`,
    localId: n,
    species: `Species ${n}`,
    source: 1,
    geneName: `GENE${n}`,
    queryNames: [`gene${n}`],
    seqid: "chr1",
    geneStart: 1,
    geneEnd: 100,
    strand: "+",
    sourceGeneId: `gene-${n}`,
    transcriptId: null,
    ...overrides,
  }
}

describe("clampBufferBp", () => {
  it("floors and clamps to 0..MAX", () => {
    assert.equal(clampBufferBp(-1), 0)
    assert.equal(clampBufferBp(1.9), 1)
    assert.equal(clampBufferBp(MAX_SEQUENCES_BUFFER_BP + 1), MAX_SEQUENCES_BUFFER_BP)
    assert.equal(clampBufferBp("50"), 50)
    assert.equal(clampBufferBp("nope"), 0)
  })
})

describe("buildSequencesBody", () => {
  it("leaves the transcript to the server when none was drawn", () => {
    const pins = [pin(1), pin(2)]
    const body = buildSequencesBody(pins, { [pins[0]!.id]: "t1" }, { action: "cds" })
    assert.deepEqual(body?.loci, [
      { locus_ref: `${pins[0]!.annotationId}:${pins[0]!.localId}`, transcript_id: "t1" },
      { locus_ref: `${pins[1]!.annotationId}:${pins[1]!.localId}` },
    ])
    assert.equal(buildSequencesBody([], {}, { action: "cds" }), null)
  })

  it("builds loci from pins + resolved map", () => {
    const pins = [pin(1), pin(2)]
    const body = buildSequencesBody(
      pins,
      { [pins[0]!.id]: "tx-a", [pins[1]!.id]: "tx-b" },
      { action: "protein", includeExonCoords: true, bufferBp: 500 },
    )
    assert.deepEqual(body, {
      action: "protein",
      loci: [
        { locus_ref: "ann-1:1", transcript_id: "tx-a" },
        { locus_ref: "ann-2:2", transcript_id: "tx-b" },
      ],
      on_error: "skip",
      buffer_bp: 0,
      include_exon_coords: true,
    })
  })

  it("keeps buffer only for transcript action", () => {
    const pins = [pin(1)]
    const resolved = { [pins[0]!.id]: "tx-1" }
    const withBuffer = buildSequencesBody(pins, resolved, {
      action: "transcript",
      bufferBp: 250.7,
    })
    assert.equal(withBuffer?.buffer_bp, 250)
    const cds = buildSequencesBody(pins, resolved, {
      action: "cds",
      bufferBp: 250,
    })
    assert.equal(cds?.buffer_bp, 0)
  })
})

describe("clampBufferBp (text input values)", () => {
  it("clamps empty, negative and non-numeric to 0", async () => {
    const { clampBufferBp } = await import("./sequences-download")
    assert.equal(clampBufferBp(""), 0)
    assert.equal(clampBufferBp("-5"), 0)
    assert.equal(clampBufferBp("abc"), 0)
  })
  it("caps at the maximum and floors decimals", async () => {
    const { clampBufferBp, MAX_SEQUENCES_BUFFER_BP } = await import("./sequences-download")
    assert.equal(clampBufferBp("99999999"), MAX_SEQUENCES_BUFFER_BP)
    assert.equal(clampBufferBp("12.9"), 12)
  })
})

describe("buildLociBody", () => {
  it("builds loci refs for one annotation and skips errors", async () => {
    const { buildLociBody } = await import("./sequences-download")
    const body = buildLociBody("ann1", [7, 9], { action: "cds" })
    assert.deepEqual(body?.loci, [{ locus_ref: "ann1:7" }, { locus_ref: "ann1:9" }])
    assert.equal(body?.on_error, "skip")
    assert.equal(body?.buffer_bp, 0)
  })

  it("sends the flank only for transcripts", async () => {
    const { buildLociBody } = await import("./sequences-download")
    assert.equal(buildLociBody("a", [1], { action: "transcript", bufferBp: 50 })?.buffer_bp, 50)
    assert.equal(buildLociBody("a", [1], { action: "genomic", bufferBp: 50 })?.buffer_bp, 50)
    assert.equal(buildLociBody("a", [1], { action: "protein", bufferBp: 50 })?.buffer_bp, 0)
    assert.equal(buildLociBody("a", [1], { action: "protein", bufferBp: 50 })?.buffer_bp, 0)
  })

  it("returns null with no genes", async () => {
    const { buildLociBody } = await import("./sequences-download")
    assert.equal(buildLociBody("a", [], { action: "cds" }), null)
  })
})

describe("buildQueryBody", () => {
  it("selects the genes by name in the given annotations, capped at 5,000", async () => {
    const { buildQueryBody } = await import("./sequences-download")
    const body = buildQueryBody(["tp53", "egfr"], ["a1", "a2"], { action: "protein", transcript: "longest_cds" })
    assert.deepEqual(body?.query, { names: ["tp53", "egfr"], annotation_ids: ["a1", "a2"], alias: "include" })
    assert.equal(body?.transcript, "longest_cds")
    assert.equal(body?.max_genes, 5000)
    assert.equal(body?.loci, undefined)
  })

  it("leaves the transcript to the server when none is chosen, and sends the flank only for transcripts", async () => {
    const { buildQueryBody } = await import("./sequences-download")
    assert.equal("transcript" in (buildQueryBody(["a"], ["x"], { action: "cds" }) ?? {}), false)
    assert.equal(buildQueryBody(["a"], ["x"], { action: "transcript", bufferBp: 20 })?.buffer_bp, 20)
    assert.equal(buildQueryBody(["a"], ["x"], { action: "genomic", bufferBp: 20 })?.buffer_bp, 20)
    assert.equal(buildQueryBody(["a"], ["x"], { action: "cds", bufferBp: 20 })?.buffer_bp, 0)
  })

  it("returns null without names or annotations", async () => {
    const { buildQueryBody } = await import("./sequences-download")
    assert.equal(buildQueryBody([], ["x"], { action: "cds" }), null)
    assert.equal(buildQueryBody(["a"], [], { action: "cds" }), null)
  })
})

describe("sequenceCount", () => {
  it("uses the server's sequence count and says what is skipped", () => {
    const c = sequenceCount(estimate({ n_sequences: 7, n_skipped: 3, skip_reasons: { no_cds: 3 } }))
    assert.deepEqual(c, { n: 7, kind: "exact", skipped: 3, skipReason: "no coding sequence" })
    assert.equal(formatSequenceCount(c), "7 sequences")
    assert.equal(skippedNote(c), "3 genes skipped: no coding sequence")
  })

  it("counts every transcript when the server does", () => {
    const c = sequenceCount(estimate({ n_genes: 7, n_sequences: 41, n_skipped: 0, skip_reasons: {} }), "all")
    assert.equal(formatSequenceCount(c), "41 sequences")
    assert.equal(skippedNote(c), null)
  })

  it("falls back to the gene count as a ceiling, or a floor for all transcripts", () => {
    assert.equal(formatSequenceCount(sequenceCount(estimate({}), "longest")), "up to 10 sequences")
    assert.equal(formatSequenceCount(sequenceCount(estimate({}), "all")), "at least 10 sequences")
  })

  it("is a lower bound when the count stopped above the limit", () => {
    const c = sequenceCount(estimate({ complete: true, n_sequences: null, n_sequences_at_least: 5001, over_limit: true }))
    assert.equal(formatSequenceCount(c), "at least 5,001 sequences")
    const over = sequenceCount(estimate({ complete: false, n_genes: null, n_genes_at_least: 1001 }))
    assert.equal(formatSequenceCount(over), "at least 1,001 sequences")
  })

  it("names one sequence in the singular", () => {
    assert.equal(formatSequenceCount(sequenceCount(estimate({ n_sequences: 1, n_skipped: 0 }))), "1 sequence")
  })
})
