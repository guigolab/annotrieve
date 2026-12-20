import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { pinIdFor, type TranscriptPin } from "./compare-store"
import { XrefsApiError } from "@/lib/api/xrefs"
import {
  buildQueryBody,
  buildTickedBody,
  downloadErrorMessage,
  flankToCommit,
  transcriptHelp,
  uncountedNote,
  usesTranscript,
  buildSequencesBody,
  clampBufferBp,
  extraSequences,
  formatSequenceCount,
  genomicSize,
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

describe("extraSequences", () => {
  const exact = (n: number, skipped = 0) => ({ n, kind: "exact" as const, skipped, skipReason: null })
  it("counts the sequences beyond one per listed gene", () => {
    assert.equal(extraSequences(exact(21), 19), 2)
    assert.equal(extraSequences(exact(19), 19), 0)
  })
  it("gives the most it can be for an up-to count", () => {
    assert.equal(extraSequences({ n: 1839, kind: "up_to", skipped: null, skipReason: null }, 1814), 25)
  })
  it("takes skipped genes into account", () => {
    assert.equal(extraSequences(exact(19, 2), 19), 2)
  })
  it("says nothing for all transcripts, a bound, or fewer sequences than genes", () => {
    assert.equal(extraSequences(exact(40), 19, "all"), 0)
    assert.equal(extraSequences({ n: 40, kind: "at_least", skipped: null, skipReason: null }, 19), 0)
    assert.equal(extraSequences(exact(10), 19), 0)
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

describe("buildTickedBody", () => {
  const loci = [
    { annotation_id: "a", local_id: 7 },
    { annotation_id: "a", local_id: 8 },
    { annotation_id: "a", local_id: 9 },
    { annotation_id: "b", local_id: 1 },
    { annotation_id: "b", local_id: 2 },
  ]
  it("takes every gene of a whole row and only the ticked genes of a partial one", () => {
    const body = buildTickedBody(loci, { ticked: new Set(["b"]), genes: new Set(["a:7", "a:8"]) }, { action: "cds", transcript: "longest" })
    assert.deepEqual(body?.loci?.map((l) => l.locus_ref), ["a:7", "a:8", "b:1", "b:2"])
    assert.equal(body?.transcript, "longest")
    assert.equal(body?.query, undefined)
  })
  it("asks for nothing when no ticked gene is among the searched names", () => {
    assert.equal(buildTickedBody(loci, { ticked: new Set(), genes: new Set(["a:99"]) }, { action: "cds" }), null)
  })
})

describe("transcriptHelp", () => {
  it("says what Longest means for each sequence type", () => {
    assert.match(transcriptHelp("longest", "cds"), /longest coding sequence/)
    assert.match(transcriptHelp("longest", "protein"), /longest coding sequence/)
    assert.match(transcriptHelp("longest", "transcript"), /longest spliced transcript/)
    assert.equal(transcriptHelp("all", "cds"), transcriptHelp("all", "transcript"))
  })
})

describe("downloadErrorMessage", () => {
  it("names the real sequence limit, not an old one", () => {
    const msg = downloadErrorMessage(new XrefsApiError("x", 413, { code: "too_many_sequences", message: "too many" }))
    assert.match(msg, /5,000 sequences/)
  })
})

describe("flankToCommit", () => {
  it("applies a typed flank, clamped, once", () => {
    assert.equal(flankToCommit("1500", 0), 1500)
    assert.equal(flankToCommit("1500", 1500), null)
    assert.equal(flankToCommit("20000", 0), MAX_SEQUENCES_BUFFER_BP)
    assert.equal(flankToCommit("20000", MAX_SEQUENCES_BUFFER_BP), null)
  })
  it("waits while the field is empty, and treats no value as 0", () => {
    assert.equal(flankToCommit("", 500), null)
    assert.equal(flankToCommit("0", undefined), null)
    assert.equal(flankToCommit("0", 500), 0)
  })
})

describe("genomic has no transcript choice", () => {
  it("sends no transcript for genomic, and keeps it for the others", () => {
    const p = { action: "genomic" as const, transcript: "all" as const }
    assert.equal(usesTranscript("genomic"), false)
    assert.equal(buildQueryBody(["tp53"], ["a1"], p)?.transcript, undefined)
    assert.equal(buildQueryBody(["tp53"], ["a1"], { ...p, action: "cds" })?.transcript, "all")
    assert.equal(buildTickedBody([{ annotation_id: "a1", local_id: 1 }], { ticked: new Set(["a1"]), genes: new Map() } as never, p)?.transcript, undefined)
  })
})

describe("uncountedNote", () => {
  const big = estimate({ n_genes: 2238, n_genes_at_least: 2238, n_sequences: null })
  it("warns when more than 1,000 genes were not counted and All can give several each", () => {
    assert.match(uncountedNote(big, "all", "cds") ?? "", /not counted for more than 1,000 genes/)
    assert.equal(uncountedNote({ ...big, note: "Server words." }, "all", "protein"), "Server words.")
  })
  it("stays quiet when the count is sound or one sequence per gene is certain", () => {
    assert.equal(uncountedNote(big, "longest", "cds"), null)
    assert.equal(uncountedNote(big, "all", "genomic"), null)
    assert.equal(uncountedNote({ ...big, n_sequences: 3000 }, "all", "cds"), null)
    assert.equal(uncountedNote({ ...big, n_genes: 1000, n_genes_at_least: 1000 }, "all", "cds"), null)
    assert.equal(uncountedNote({ ...big, over_limit: true }, "all", "cds"), null)
    assert.equal(uncountedNote({ ...big, n_genes: null, n_genes_at_least: 5001 }, "all", "cds") != null, true)
  })
})

describe("genomicSize", () => {
  const q = { action: "genomic" } as const
  it("is exact for ticked genes and a floor for a list", () => {
    const ticked = buildTickedBody([{ annotation_id: "a1", local_id: 1 }, { annotation_id: "a1", local_id: 2 }], { ticked: new Set(["a1"]), genes: new Map() } as never, q)
    assert.deepEqual(genomicSize(ticked, 99), { count: 2, exact: true, ready: true })
    assert.deepEqual(genomicSize(buildQueryBody(["tp53"], ["a1"], q), 7), { count: 7, exact: false, ready: true })
  })
  it("is not ready without a request", () => {
    assert.deepEqual(genomicSize(null, 7), { count: 7, exact: false, ready: false })
  })
})

describe("genomic from pinned models", () => {
  it("asks for each gene once and names no transcript", () => {
    const a = pin(1)
    const sameGene = { ...pin(1), id: "other-pin", transcriptId: "t2" }
    const body = buildSequencesBody([a, sameGene, pin(2)], { [a.id]: "t1" }, { action: "genomic", bufferBp: 100 })
    assert.deepEqual(body?.loci, [{ locus_ref: "ann-1:1" }, { locus_ref: "ann-2:2" }])
    assert.equal(body?.buffer_bp, 100)
  })
  it("says in words that a gene was too long", () => {
    const c = sequenceCount(estimate({ n_sequences: 5, n_skipped: 1, skip_reasons: { window_too_large: 1 } }))
    assert.match(skippedNote(c) ?? "", /gene too long/)
  })
})
