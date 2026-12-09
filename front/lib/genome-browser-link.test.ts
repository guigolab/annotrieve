import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { genomeBrowserHref, locString, locusWindow, parseLocParam } from "./genome-browser-link"

describe("genome browser links", () => {
  it("builds the browser url with the locus in JBrowse syntax", () => {
    const href = genomeBrowserHref({
      accession: "GCA_1.1",
      annotationId: "abc",
      locus: { seqid: "NW_000126.1", start: 12001, end: 15400 },
    })
    const url = new URL(href, "http://x")
    assert.equal(url.pathname, "/jbrowse/")
    assert.equal(url.searchParams.get("accession"), "GCA_1.1")
    assert.equal(url.searchParams.get("annotationId"), "abc")
    assert.equal(url.searchParams.get("loc"), "NW_000126.1:12001..15400")
  })

  it("leaves out what it is not given", () => {
    assert.equal(genomeBrowserHref({ accession: "GCA_1.1" }), "/jbrowse/?accession=GCA_1.1")
  })

  it("reads loc back, in either JBrowse form, with commas, and round-trips", () => {
    assert.deepEqual(parseLocParam("chr1:1,000..2,000"), { seqid: "chr1", start: 1000, end: 2000 })
    assert.deepEqual(parseLocParam(" NW_1.1:5-9 "), { seqid: "NW_1.1", start: 5, end: 9 })
    assert.deepEqual(parseLocParam("HLA:A:20..10"), { seqid: "HLA:A", start: 10, end: 20 })
    const locus = { seqid: "s", start: 3, end: 4 }
    assert.deepEqual(parseLocParam(locString(locus)), locus)
  })

  it("rejects malformed loc", () => {
    for (const bad of [null, "", "chr1", "chr1:", "chr1:a..b", ":1..2", "chr1:0..5", "chr1:1..2..3"]) {
      assert.equal(parseLocParam(bad), null, String(bad))
    }
  })

  it("opens with 10% margins, at least 500 bp, inside the sequence", () => {
    assert.deepEqual(locusWindow({ seqid: "s", start: 100001, end: 110000 }), { start: 99001, end: 111000 })
    assert.deepEqual(locusWindow({ seqid: "s", start: 1000, end: 1100 }), { start: 500, end: 1600 })
    assert.deepEqual(locusWindow({ seqid: "s", start: 10, end: 900 }, 1200), { start: 1, end: 1200 })
  })
})
