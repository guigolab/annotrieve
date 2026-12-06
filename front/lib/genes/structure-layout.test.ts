import { describe, it } from "node:test"
import assert from "node:assert/strict"

import type { GffTranscript } from "@/lib/genes/gff"
import {
  codingSummary,
  frameWarning,
  COMPRESSED_INTRON_PX,
  featureCard,
  intronGaps,
  layoutTranscript,
  structureScale,
} from "@/lib/genes/structure-layout"

function tx(strand: "+" | "-"): GffTranscript {
  // Exons 100-199, 300-349, 1000-1099; CDS 150-199, 300-349, 1000-1029.
  return {
    id: "t1",
    strand,
    start: 100,
    end: 1099,
    exons: [
      { start: 100, end: 199 },
      { start: 300, end: 349 },
      { start: 1000, end: 1099 },
    ],
    utrs: [],
    cds: [
      { start: 150, end: 199, phase: "0" },
      { start: 300, end: 349, phase: "1" },
      { start: 1000, end: 1029, phase: "2" },
    ],
    introns: [],
    synthetic: false,
    seqid: "chr1",
  }
}

describe("structure layout", () => {
  it("finds the introns between exons", () => {
    assert.deepEqual(intronGaps(tx("+")).map((g) => [g.start, g.end]), [[200, 299], [350, 999]])
  })

  it("numbers exons in transcription order", () => {
    const plus = layoutTranscript(tx("+"), { pxPerBp: 1, pad: 0, axisMax: 1000 }, { orient: "genomic", compressIntrons: false })
    assert.equal(plus.exons.find((e) => e.interval.start === 100)?.index, 1)
    const minus = layoutTranscript(tx("-"), { pxPerBp: 1, pad: 0, axisMax: 1000 }, { orient: "genomic", compressIntrons: false })
    assert.equal(minus.exons.find((e) => e.interval.start === 1000)?.index, 1)
  })

  it("draws a minus-strand model from its 5' end when oriented 5' to 3'", () => {
    const scale = { pxPerBp: 1, pad: 0, axisMax: 1000 }
    const g = layoutTranscript(tx("-"), scale, { orient: "tx", compressIntrons: false })
    const first = g.exons.find((e) => e.index === 1)!
    assert.equal(first.x0, 0)
    assert.equal(first.x1, 100)
  })

  it("gives every intron the same width when compressed", () => {
    const opts = { orient: "genomic" as const, compressIntrons: true }
    const scale = structureScale([tx("+")], 250 + 2 * COMPRESSED_INTRON_PX, 0, opts)
    assert.equal(scale.axisMax, 250)
    const g = layoutTranscript(tx("+"), scale, opts)
    for (const intron of g.introns) assert.ok(Math.abs(intron.x1 - intron.x0 - COMPRESSED_INTRON_PX) < 1e-6)
    assert.ok(Math.abs(g.x1 - (250 + 2 * COMPRESSED_INTRON_PX)) < 1e-6)
  })

  it("places CDS blocks within the coding sequence", () => {
    const g = layoutTranscript(tx("-"), { pxPerBp: 1, pad: 0, axisMax: 1000 }, { orient: "tx", compressIntrons: false })
    const first = g.cds.find((c) => c.index === 1)!
    assert.equal(first.interval.start, 1000)
    assert.deepEqual([first.cdsFrom, first.cdsTo], [1, 30])
    const card = featureCard(first, tx("-"), { numbered: true })
    assert.equal(card.title, "CDS block 1 of 3")
    assert.ok(card.lines.includes("CDS bp 1–30 of 130"))
    const prefixed = featureCard(first, { ...tx("-"), id: "transcript:ENST1" }, { numbered: true })
    assert.ok(prefixed.lines.includes("Transcript ENST1"))
  })

  it("flags a CDS that is not a whole number of codons", () => {
    assert.deepEqual(codingSummary(tx("+")), { cdsBp: 130, aa: 43, frameOk: false })
  })
})

describe("frameWarning", () => {
  const cds = (len: number, phase = "0") => [{ start: 1, end: len, phase }]

  it("is silent for whole codons and for transcripts without CDS", () => {
    assert.equal(frameWarning({ strand: "+", cds: cds(300) }), null)
    assert.equal(frameWarning({ strand: "+", cds: [] }), null)
  })

  it("says how many bases are left over", () => {
    assert.match(frameWarning({ strand: "+", cds: cds(1208) })!.lines[0]!, /^1,208 bp of CDS: 2 bp left over/)
  })

  it("reads the 5′ block's phase on either strand", () => {
    const blocks = [{ start: 1, end: 100, phase: "0" }, { start: 201, end: 300, phase: "2" }]
    assert.match(frameWarning({ strand: "-", cds: blocks })!.lines[1]!, /phase 2/)
    assert.match(frameWarning({ strand: "+", cds: blocks })!.lines[1]!, /Usual causes/)
  })
})
