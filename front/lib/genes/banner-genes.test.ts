import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { AnnotationGeneRow } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"
import type { ScoredAnnotation } from "@/lib/genes/keep"

import { cleanProse, orderBannerGenes, termOfGene, termsOfAnnotation } from "./banner-genes"

const term = (name: string, termIndex: number) => ({ id: name.toLowerCase(), name, termIndex }) as ResolvedTerm
const TERMS = [term("TP53", 0), term("EGFR", 1), term("BRCA1", 2)]

const item = (matchedTerms: number[], aliasTerms?: number[]) =>
  ({ row: { matchedTerms, aliasTerms }, k: matchedTerms.length, speciesId: 1, speciesLabel: "x" }) as unknown as ScoredAnnotation

const gene = (over: Partial<AnnotationGeneRow>): AnnotationGeneRow => ({
  local_id: 1,
  feature_type: "gene",
  seqid: "chr1",
  start: 10,
  end: 20,
  strand: "+",
  biotype: null,
  primary_name: null,
  ...over,
})

describe("termsOfAnnotation", () => {
  it("keeps the genes found by symbol or alias, in the search's order", () => {
    assert.deepEqual(termsOfAnnotation(item([1], [0]), TERMS).map((t) => t.name), ["TP53", "EGFR"])
    assert.deepEqual(termsOfAnnotation(item([]), TERMS), [])
  })
})

describe("termOfGene", () => {
  it("maps a row back to the name typed, through its matches", () => {
    const g = gene({ primary_name: "Egfr", matches: [{ input: "egfr", name: "Egfr", ns: "symbol" }] })
    assert.equal(termOfGene(g, TERMS)?.name, "EGFR")
  })

  it("follows an alias to the name typed", () => {
    const g = gene({ primary_name: "ERBB1", matches: [{ input: "egfr", name: "ERBB1", ns: "alias" }] })
    assert.equal(termOfGene(g, TERMS)?.name, "EGFR")
  })

  it("falls back to the symbol, then to nothing", () => {
    assert.equal(termOfGene(gene({ primary_name: "tp53" }), TERMS)?.name, "TP53")
    assert.equal(termOfGene(gene({ primary_name: "other" }), TERMS), null)
  })
})

describe("orderBannerGenes", () => {
  it("follows the typed order, copies by position, unknown names last", () => {
    const rows = [
      gene({ local_id: 1, primary_name: "BRCA1", start: 5 }),
      gene({ local_id: 2, primary_name: "TP53", start: 90 }),
      gene({ local_id: 3, primary_name: "TP53", start: 30 }),
      gene({ local_id: 4, primary_name: "zzz" }),
    ]
    assert.deepEqual(orderBannerGenes(rows, TERMS).map((g) => g.local_id), [3, 2, 1, 4])
  })
})

describe("cleanProse", () => {
  it("drops the Ensembl source tail", () => {
    assert.equal(cleanProse("tumor protein p53 [Source:HGNC Symbol;Acc:HGNC:11998]"), "tumor protein p53")
    assert.equal(cleanProse(null), "")
  })
})
