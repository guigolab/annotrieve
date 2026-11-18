import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { listAnnotationGenes, lociExportUrl, searchHits, searchLoci, searchNames } from "./xrefs"
import {
  getFetchCalls,
  mockJsonResponse,
  uninstallFetchMock,
  withFetchHandler,
} from "@/lib/test/mock-fetch"

afterEach(() => {
  uninstallFetchMock()
})

function query(url: string): URLSearchParams {
  return new URL(url, "http://x").searchParams
}

describe("xrefs API contract", () => {
  it("/hits sends prefix terms, sources and min_matched in canonical form", async () => {
    withFetchHandler(() => mockJsonResponse({ terms: [], rows: [], fields: [], total: 0 }))
    await searchHits({
      names: ["Seleno*", "tp53"],
      sources: ["RefSeq", "Ensembl", "RefSeq"],
      min_matched: 2,
      include_taxids: [9606, 7742],
    })
    const q = query(getFetchCalls()[0]!.url)
    assert.equal(q.get("names"), "seleno*,tp53")
    assert.equal(q.get("sources"), "Ensembl,RefSeq")
    assert.equal(q.get("min_matched"), "2")
    assert.equal(q.get("include_taxids"), "7742,9606")
    assert.equal(q.get("alias"), null)
  })

  it("/hits only sends parameters the server knows (it rejects unknown ones)", async () => {
    withFetchHandler(() => mockJsonResponse({ terms: [], rows: [], fields: [], total: 0 }))
    await searchHits({ names: ["tp53"] })
    const known = new Set([
      "names", "include_taxids", "exclude_taxids", "alias", "sources", "min_matched", "shape", "format",
    ])
    for (const key of query(getFetchCalls()[0]!.url).keys()) assert.ok(known.has(key), key)
  })

  it("/names takes sources", async () => {
    withFetchHandler(() => mockJsonResponse({ prefix: "sel", results: [], total: 0 }))
    await searchNames({ prefix: "Seleno", sources: ["RefSeq"] })
    const q = query(getFetchCalls()[0]!.url)
    assert.equal(q.get("prefix"), "seleno")
    assert.equal(q.get("sources"), "RefSeq")
  })

  it("/loci builds a JSON page and a streamed export link", async () => {
    withFetchHandler(() => mockJsonResponse({ rows: [], terms: [] }))
    await searchLoci({ names: ["TP53", "brca1"], limit: 50, flank_bp: 100, dry_run: true })
    const q = query(getFetchCalls()[0]!.url)
    assert.equal(q.get("names"), "brca1,tp53")
    assert.equal(q.get("format"), "json")
    assert.equal(q.get("dry_run"), "true")
    assert.equal(q.get("flank_bp"), "100")
    const link = query(lociExportUrl({ names: ["tp53"], alias: "off" }, "tsv"))
    assert.equal(link.get("format"), "tsv")
    assert.equal(link.get("alias"), "off")
    assert.equal(link.get("cursor"), null)
  })

  it("resolves genes for a prefix term through /loci, keyed by the term typed", async () => {
    withFetchHandler(() =>
      mockJsonResponse({
        terms: [{ input: "seleno*", name: "seleno" }],
        n_loci_upper_bound: 2,
        rows: [
          {
            annotation_id: "ann1", local_id: 7, gene_id: "g7", symbol: "seleno1", primary_name: null,
            terms: [0], matched_names: ["seleno1"], matched_via: "symbol", organism_name: "Homo sapiens",
            assembly_accession: "GCF_1", seqid: "chr1", start: 10, end: 20, strand: "+",
            feature_type: "gene", biotype: null,
          },
        ],
      }),
    )
    const out = await listAnnotationGenes("ann1", { names: ["seleno*"], limit: 10 })
    const call = getFetchCalls()[0]!
    assert.match(call.url, /\/loci\?/)
    const q = query(call.url)
    assert.equal(q.get("names"), "seleno*")
    assert.equal(q.get("annotation_ids"), "ann1")
    assert.equal(out.results[0]!.local_id, 7)
    assert.equal(out.results[0]!.seqid, "chr1")
    assert.deepEqual(out.results[0]!.matches, [{ input: "seleno*", name: "seleno1", ns: "symbol" }])
  })

  it("keeps the per-annotation route for exact names", async () => {
    withFetchHandler(() => mockJsonResponse({ total: 0, limit: 10, offset: 0, results: [] }))
    await listAnnotationGenes("ann1", { names: ["tp53"] })
    assert.match(getFetchCalls()[0]!.url, /\/annotations\/ann1\/genes/)
  })
})
