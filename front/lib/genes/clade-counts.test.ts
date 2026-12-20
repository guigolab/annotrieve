import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  cladeCountsOf,
  cladeSizeText,
  describeCladeSize,
  describeTile,
  scopeCounts,
  scopeParts,
} from "./clade-counts"

const metazoaCov = {
  taxid: 33208,
  n_annotations: 6890,
  n_annotations_with_names: 5696,
  n_organisms: 4223,
  n_organisms_with_names: 3619,
}

describe("cladeCountsOf", () => {
  it("reads the unit's pair from coverage and keeps the catalogue apart", () => {
    assert.deepEqual(cladeCountsOf(8956, metazoaCov, "annotations"), { catalogue: 8956, indexed: 6890, named: 5696 })
    assert.deepEqual(cladeCountsOf(5100, metazoaCov, "species"), { catalogue: 5100, indexed: 4223, named: 3619 })
    assert.deepEqual(cladeCountsOf(8956, undefined, "annotations"), { catalogue: 8956, indexed: null, named: null })
  })
})

describe("scopeCounts", () => {
  it("adds the included clades and subtracts the excluded ones", () => {
    const a = { catalogue: 100, indexed: 80, named: 60 }
    const b = { catalogue: 50, indexed: 40, named: 30 }
    const x = { catalogue: 10, indexed: 8, named: 6 }
    assert.deepEqual(scopeCounts([a, b], [x]), { catalogue: 140, indexed: 112, named: 84 })
  })

  it("is unknown for the index when any part is unknown", () => {
    const a = { catalogue: 100, indexed: 80, named: 60 }
    const b = { catalogue: 50, indexed: null, named: null }
    assert.deepEqual(scopeCounts([a, b], []), { catalogue: 150, indexed: null, named: null })
  })
})

describe("scopeParts", () => {
  // euk ─ metazoa ─ chordata ─ mammalia ─ primates
  //     └ fungi
  const parents: [string, string | null][] = [
    ["euk", null], ["metazoa", "euk"], ["chordata", "metazoa"], ["mammalia", "chordata"], ["primates", "mammalia"], ["fungi", "euk"],
  ]
  const index = new Map(parents.map(([id, parentId]) => [id, { parentId }]))
  const cases: [string, string[], string[], string[], string[]][] = [
    ["no exclusions", ["euk"], [], ["euk"], []],
    ["an exclusion inside the clade is taken off", ["metazoa"], ["mammalia"], ["metazoa"], ["mammalia"]],
    ["an exclusion outside the clade takes nothing off", ["fungi"], ["mammalia"], ["fungi"], []],
    ["a root inside another is counted once", ["chordata", "mammalia"], [], ["chordata"], []],
    ["an exclusion inside another is taken off once", ["euk"], ["primates", "mammalia"], ["euk"], ["mammalia"]],
    ["a root that is excluded counts nothing", ["mammalia"], ["mammalia"], [], []],
    ["a root inside an exclusion counts nothing", ["mammalia", "fungi"], ["chordata"], ["fungi"], []],
  ]
  for (const [name, roots, excluded, plus, minus] of cases) {
    it(name, () => assert.deepEqual(scopeParts(roots, excluded, index), { plus, minus }))
  }
})

describe("clade size", () => {
  const c = { catalogue: 8956, indexed: 6890, named: 5696 }

  it("reads named / catalogue, or the catalogue alone", () => {
    assert.equal(cladeSizeText(c), "5,696 / 8,956")
    assert.equal(cladeSizeText({ catalogue: 8956, indexed: null, named: null }), "8,956")
  })

  it("breaks the catalogue down in the tooltip", () => {
    const d = describeCladeSize("Metazoa", c, "annotations", true)
    assert.equal(d.primary, "Metazoa")
    assert.deepEqual(d.secondary.split("\n"), [
      "8,956 annotations in Annotrieve",
      "5,696 carry gene names in the gene index (64%)",
      "1,194 in the gene index without gene names · 2,066 not in the gene index",
      "Click to list them",
    ])
  })
})

describe("describeTile", () => {
  const counts = { catalogue: 8956, indexed: 6890, named: 5696 }

  it("spells out the fraction, the clade around it and the aliases", () => {
    const d = describeTile({ clade: "Metazoa", gene: "TP53", found: 4102, alias: 12, base: 5696, counts, unit: "annotations" })
    assert.equal(d.primary, "Metazoa × TP53")
    assert.deepEqual(d.secondary.split("\n"), [
      "4,102 annotations have TP53 as a gene symbol",
      "out of 5,696 Metazoa annotations whose GFF carries gene names (72%)",
      "Metazoa has 8,956 annotations in Annotrieve: 1,194 in the gene index without gene names · 2,066 not in the gene index",
      "+12 more only as an alias (not counted)",
      "Click to see the 4,102 one by one, by length",
    ])
  })

  it("tells how many alias-only annotations no clade row counts", () => {
    const d = describeTile({ clade: "All clades", gene: "TP53", found: 10, alias: 2, aliasUnlisted: 1, base: 100, counts, unit: "annotations" })
    assert.ok(d.secondary.includes("+2 more only as an alias (not counted)\n1 of them has none of your genes as a symbol, so no clade row below counts it"))
  })

  it("says how many of the scope sit under no row", () => {
    const d = describeTile({ clade: "All clades", gene: "TP53", found: 10, alias: 0, outsideRows: 318, base: 9709, counts, unit: "annotations" })
    assert.ok(d.secondary.includes("318 of the 9,709 sit in lineages with no row at this grouping, so the rows below add up to less"))
  })

  it("says when a clade cannot be searched by name", () => {
    const d = describeTile({
      clade: "Discoba", gene: "TP53", found: 0, alias: 0, base: 0,
      counts: { catalogue: 40, indexed: 30, named: 0 }, unit: "annotations",
    })
    assert.match(d.secondary, /cannot be searched here/)
  })

  it("uses species wording", () => {
    const d = describeTile({ clade: "Metazoa", gene: "TP53", found: 3000, alias: 0, base: 3619, counts: null, unit: "species" })
    assert.deepEqual(d.secondary.split("\n"), [
      "3,000 species have TP53 as a gene symbol",
      "out of 3,619 Metazoa species with a GFF carrying gene names (83%)",
      "Click to see the 3,000 one by one, by length",
    ])
  })
})
