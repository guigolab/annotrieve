import assert from "node:assert/strict"
import { test } from "node:test"

import { isMatchType, splitFeatureTypes, unnamedLabel } from "./feature-types"

test("match types are told from genes", () => {
  for (const t of ["cDNA_match", "EST_match", "match", "protein_match"]) assert.equal(isMatchType(t), true, t)
  for (const t of ["gene", "pseudogene", "ncRNA_gene", "matchmaker"]) assert.equal(isMatchType(t), false, t)
})

test("splitFeatureTypes keeps the gene-like types and counts the matches", () => {
  const out = splitFeatureTypes([
    { feature_type: "gene", count: 10 },
    { feature_type: "cDNA_match", count: 85 },
    { feature_type: "pseudogene", count: 3 },
  ])
  assert.deepEqual(out, { geneTypes: ["gene", "pseudogene"], matchCount: 85 })
})

test("unnamedLabel names the type of a row that is not a gene", () => {
  assert.equal(unnamedLabel("cDNA_match", 6), "cDNA_match 6")
  assert.equal(unnamedLabel("gene", 6), "gene 6")
  assert.equal(unnamedLabel(null, 6), "gene 6")
})
