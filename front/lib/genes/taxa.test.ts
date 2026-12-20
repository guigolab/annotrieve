import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { scopeBlock } from "./taxa"

// Homo sapiens (9606) in Primates (9443) in Mammalia (40674) in Eukaryota (2759); Aves (8782) beside Mammalia.
const parent: Record<string, string> = { "9606": "9443", "9443": "40674", "40674": "2759", "8782": "2759" }
const parentOf = (id: string) => parent[id]
const mammals = { taxid: 40674, label: "Mammalia" }
const primates = { taxid: 9443, label: "Primates" }
const human = { taxid: 9606, label: "Homo sapiens" }
const birds = { taxid: 8782, label: "Aves" }

describe("scopeBlock", () => {
  it("does not let a clade inside an excluded one be included", () => {
    assert.match(scopeBlock(primates, "include", [], [mammals], parentOf) ?? "", /Primates is inside Mammalia, which is excluded/)
    assert.match(scopeBlock(human, "include", [], [mammals], parentOf) ?? "", /Homo sapiens is inside Mammalia/)
  })
  it("does not let a clade that holds an included one be excluded", () => {
    assert.match(scopeBlock(mammals, "exclude", [primates], [], parentOf) ?? "", /Mammalia contains Primates, which is included/)
  })
  it("allows what leaves something: a part cut out of an included clade, or unrelated clades", () => {
    assert.equal(scopeBlock(human, "exclude", [mammals], [], parentOf), null)
    assert.equal(scopeBlock(primates, "include", [], [birds], parentOf), null)
    assert.equal(scopeBlock(mammals, "exclude", [birds], [], parentOf), null)
    assert.equal(scopeBlock(mammals, "include", [], [human], parentOf), null)
  })
  it("does not block a taxon against itself (it just moves sides)", () => {
    assert.equal(scopeBlock(mammals, "include", [], [mammals], parentOf), null)
    assert.equal(scopeBlock(mammals, "exclude", [mammals], [], parentOf), null)
  })
})
