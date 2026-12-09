import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { HitTerm } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "./adapter"
import { orderTermsAsTyped } from "./typed-order"

const term = (termIndex: number, name: string, count: number): ResolvedTerm => ({ termIndex, name, id: name, viaAlias: false, count })
const hit = (input: string, name: string): HitTerm => ({ input, name, namespaces: ["symbol"], n_hits: 1 })

describe("orderTermsAsTyped", () => {
  it("orders by the typed names and shows them as typed", () => {
    const active = [term(1, "gapdh", 900), term(0, "tp53", 500), term(2, "brca1", 100)]
    const hits = [hit("tp53", "tp53"), hit("gapdh", "gapdh"), hit("brca1", "brca1")]
    const out = orderTermsAsTyped(active, ["TP53", "GAPDH", "BRCA1"], hits)
    assert.deepEqual(out.map((t) => t.name), ["TP53", "GAPDH", "BRCA1"])
  })

  it("puts names matched under another spelling last, with the server's name", () => {
    const active = [term(0, "tp53", 5), term(1, "selenop", 3)]
    const hits = [hit("tp53", "tp53"), hit("sepp1", "selenop")]
    const out = orderTermsAsTyped(active, ["SEPP1", "TP53"], hits)
    assert.deepEqual(out.map((t) => t.name), ["selenop", "TP53"])
  })
})
