import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pinIdFor, type TranscriptPin } from "./compare-store"
import {
  buildSequencesBody,
  clampBufferBp,
  MAX_SEQUENCES_BUFFER_BP,
  sequencesDownloadReady,
} from "./sequences-download"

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

describe("sequencesDownloadReady", () => {
  it("requires every pin to have a resolved transcript id", () => {
    const pins = [pin(1), pin(2)]
    assert.equal(sequencesDownloadReady(pins, {}), false)
    assert.equal(
      sequencesDownloadReady(pins, {
        [pins[0]!.id]: "t1",
        [pins[1]!.id]: null,
      }),
      false,
    )
    assert.equal(
      sequencesDownloadReady(pins, {
        [pins[0]!.id]: "t1",
        [pins[1]!.id]: "t2",
      }),
      true,
    )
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
