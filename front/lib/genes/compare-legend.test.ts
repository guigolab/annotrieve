import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { hintedCategory, legendContent, trackCategory } from "./compare-legend"
import type { GffTranscript } from "./gff"

function tx(partial: Partial<GffTranscript> = {}): GffTranscript {
  return { id: "t", strand: "+", start: 1, end: 100, exons: [{ start: 1, end: 10 }, { start: 50, end: 100 }], utrs: [], cds: [], introns: [], synthetic: false, type: "transcript", ...partial }
}
const coding = tx({ type: "mRNA", cds: [{ start: 1, end: 9 }], utrs: [{ start: 90, end: 100 }] })

describe("trackCategory", () => {
  it("keeps a pseudogene's plain transcript a pseudogene", () => {
    assert.equal(trackCategory({ featureType: "pseudogene", biotype: "transcribed_pseudogene" }, tx()), "pseudogene")
  })

  it("otherwise follows the transcript", () => {
    assert.equal(trackCategory({ featureType: "gene" }, coding), "coding")
    assert.equal(trackCategory({ featureType: "gene" }, tx({ type: "lnc_RNA" })), "non_coding")
    assert.equal(trackCategory({ featureType: "gene" }, tx({ type: "pseudogenic_transcript" })), "pseudogene")
  })
})

describe("hintedCategory", () => {
  it("answers only when the gene's record settles it", () => {
    assert.equal(hintedCategory({ featureType: "gene", biotype: "protein_coding" }), "coding")
    assert.equal(hintedCategory({ featureType: "ncRNA_gene", biotype: "lncRNA" }), "non_coding")
    assert.equal(hintedCategory({ featureType: "pseudogene" }), "pseudogene")
    assert.equal(hintedCategory({ featureType: "gene", biotype: null }), null)
    assert.equal(hintedCategory({ featureType: "gene", biotype: "IG_V_gene" }), null)
  })
})

describe("legendContent", () => {
  it("lists only coding when every model is coding", () => {
    const out = legendContent([{ id: "a", biotype: "protein_coding" }, { id: "b", biotype: "protein_coding" }], new Map([["a", coding]]))
    assert.deepEqual(out.categories, ["coding"])
    assert.ok(out.cds && out.utr && out.exon && out.intron && out.outlinedExons)
  })

  it("counts models not read yet", () => {
    const out = legendContent([{ id: "a" }, { id: "b", featureType: "pseudogene" }], new Map([["a", coding]]))
    assert.deepEqual(out.categories, ["coding", "pseudogene"])
  })

  it("drops the shapes nothing draws", () => {
    const out = legendContent([{ id: "a", featureType: "pseudogene" }], new Map([["a", tx({ exons: [{ start: 1, end: 100 }] })]]))
    assert.deepEqual(out, { categories: ["pseudogene"], intron: false, exon: true, utr: false, cds: false, outlinedExons: false })
  })

  it("ignores a model that was read and has nothing to draw, and models no longer chosen", () => {
    const out = legendContent([{ id: "a", biotype: "protein_coding" }], new Map([["a", null], ["gone", coding]]))
    assert.deepEqual(out.categories, [])
    assert.equal(out.cds, false)
  })
})
