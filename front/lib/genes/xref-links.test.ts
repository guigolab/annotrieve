import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { xrefUrl } from "./xref-links"

describe("xrefUrl", () => {
  it("links the databases researchers reach for", () => {
    assert.equal(xrefUrl("geneid", "1956"), "https://www.ncbi.nlm.nih.gov/gene/1956")
    assert.equal(xrefUrl("ensembl", "ENSG00000146648"), "https://www.ensembl.org/id/ENSG00000146648")
    assert.equal(xrefUrl("uniprot/swiss-prot", "P00533"), "https://www.uniprot.org/uniprotkb/P00533")
    assert.equal(xrefUrl("go", "GO:0006915"), "https://amigo.geneontology.org/amigo/term/GO:0006915")
  })

  it("takes an identifier with or without its prefix", () => {
    assert.equal(xrefUrl("hgnc", "3236"), xrefUrl("hgnc", "HGNC:3236"))
    assert.equal(xrefUrl("go", "0006915"), xrefUrl("go", "GO:0006915"))
  })

  it("sends proteins and nucleotides to the right NCBI database", () => {
    assert.match(xrefUrl("genbank", "AAH12345.1")!, /\/protein\//)
    assert.match(xrefUrl("genbank", "BC012345.1")!, /\/nuccore\//)
  })

  it("sends every Ensembl identifier to Ensembl's /id route", () => {
    for (const ns of ["ensembl", "ensembl_transcript", "ensembl_protein"]) {
      assert.match(xrefUrl(ns, "Dexi1B01G0005430.1:cds")!, /^https:\/\/www\.ensembl\.org\/id\/Dexi1B01G0005430\.1:cds$/)
    }
  })

  it("has no link for an unknown database or an empty identifier", () => {
    assert.equal(xrefUrl("tigrfam", "TIGR00001"), null)
    assert.equal(xrefUrl("geneid", " "), null)
  })
})
