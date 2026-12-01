import assert from "node:assert/strict"
import { test } from "node:test"

import { accessionToCurie, isCurie } from "./curie"

test("isCurie tells identifiers from gene names", () => {
  for (const ok of ["GO:0006915", "geneid:7157", "uniprot/swiss-prot:P04637", "interpro:IPR011615", "go:GO:0006915"]) {
    assert.equal(isCurie(ok), true, ok)
  }
  for (const no of ["TP53", "tp53-like", "a b:c", "GO:", ":123", ""]) {
    assert.equal(isCurie(no), false, no)
  }
})

test("accessionToCurie maps stored namespaces to their CURIE prefix", () => {
  assert.equal(accessionToCurie("uniprot/swiss-prot", "P04637"), "swiss-prot:P04637")
  assert.equal(accessionToCurie("go", "GO:0006915"), "go:GO:0006915")
})
