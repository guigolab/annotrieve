import { describe, it } from "node:test"
import assert from "node:assert/strict"

import { decodeSelection, encodeSelection } from "@/lib/genes/selection-url"
import type { TranscriptPin } from "@/lib/genes/compare-store"

function pin(annotationId: string, localId: number, transcriptId: string | null = null): TranscriptPin {
  return {
    id: `${annotationId}:${localId}`,
    annotationId,
    localId,
    species: "Homo sapiens",
    source: 1,
    geneName: "TP53",
    queryNames: ["tp53"],
    seqid: "17",
    geneStart: 1,
    geneEnd: 2,
    strand: "-",
    sourceGeneId: null,
    transcriptId,
  }
}

describe("selection URL", () => {
  it("round-trips models and pinned transcripts", () => {
    const pins = [pin("abc123", 7), pin("def456", 12, "rna-XM_1.1,~odd")]
    const refs = decodeSelection(encodeSelection(pins))
    assert.deepEqual(refs, [
      { annotationId: "abc123", localId: 7, transcriptId: null },
      { annotationId: "def456", localId: 12, transcriptId: "rna-XM_1.1,~odd" },
    ])
  })

  it("drops malformed and duplicate entries", () => {
    assert.deepEqual(decodeSelection("abc:1,abc:1,nocolon,x:-2,bad id:3"), [
      { annotationId: "abc", localId: 1, transcriptId: null },
    ])
    assert.deepEqual(decodeSelection(null), [])
  })
})
