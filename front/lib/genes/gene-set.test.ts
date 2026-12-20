import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { HitTerm } from "@/lib/api/xrefs-types"
import type { ResolvedTerm } from "@/lib/genes/adapter"

import {
  describeScopeWhere,
  describeNestedExclusion,
  splitZeroHits,
  buildGeneSetEditorRows,
  formatGeneSetChipLabel,
  chipsThatFit,
  formatScopeSummary,
  planOpenPrefix,
} from "./gene-set"

describe("planOpenPrefix", () => {
  it("keeps every exact name beside a prefix, so the ones over the gene limit can be counted", () => {
    const names = Array.from({ length: 55 }, (_, i) => `GENE${i}`)
    assert.equal(planOpenPrefix(`${names.join(" ")} seleno*`).exactToCommit.length, 55)
  })

  it("opens empty when the draft is blank", () => {
    assert.deepEqual(planOpenPrefix(""), {
      mode: "empty",
      seed: "",
      exactToCommit: [],
      leaveQueryText: "",
    })
    assert.deepEqual(planOpenPrefix("   "), {
      mode: "empty",
      seed: "",
      exactToCommit: [],
      leaveQueryText: "",
    })
  })

  it("with a * token commits exacts and leaves prefixes", () => {
    assert.deepEqual(planOpenPrefix("TP53, seleno*"), {
      mode: "prefix-token",
      seed: "seleno",
      exactToCommit: ["TP53"],
      leaveQueryText: "seleno*",
    })
  })

  it("prefix-only does not commit and seeds the stem", () => {
    assert.deepEqual(planOpenPrefix("seleno*"), {
      mode: "prefix-token",
      seed: "seleno",
      exactToCommit: [],
      leaveQueryText: "seleno*",
    })
  })

  it("bare stem does not commit; seeds the first token", () => {
    assert.deepEqual(planOpenPrefix("seleno"), {
      mode: "bare-stem",
      seed: "seleno",
      exactToCommit: [],
      leaveQueryText: "seleno",
    })
  })

  it("multiple bare stems still do not commit", () => {
    const plan = planOpenPrefix("TP53 BRCA1")
    assert.equal(plan.mode, "bare-stem")
    assert.equal(plan.seed, "TP53")
    assert.deepEqual(plan.exactToCommit, [])
    assert.equal(plan.leaveQueryText, "TP53 BRCA1")
  })
})

describe("formatScopeSummary", () => {
  it("defaults to All eukaryotes", () => {
    assert.equal(formatScopeSummary([], []), "All eukaryotes")
  })

  it("says what is excluded in words", () => {
    assert.equal(formatScopeSummary([], [{ taxid: 40674, label: "Mammalia" }]), "All except Mammalia")
    assert.equal(
      formatScopeSummary(
        [{ taxid: 33208, label: "Metazoa" }],
        [{ taxid: 8782, label: "Aves" }],
      ),
      "Metazoa except Aves",
    )
  })
})

describe("chipsThatFit", () => {
  const names = Array.from({ length: 50 }, (_, i) => `gene${i}`)
  it("shows all of a few names in a wide field", () => {
    assert.equal(chipsThatFit(["tp53", "brca1", "egfr"], 700), 3)
  })
  it("cuts a long set, and never to nothing", () => {
    const n = chipsThatFit(names, 560)
    assert.ok(n >= 1 && n < 5)
    assert.equal(chipsThatFit(names, 120), 1)
  })
})

describe("buildGeneSetEditorRows", () => {
  const hits: HitTerm[] = [
    { input: "TP53", name: "TP53", namespaces: ["symbol"], n_hits: 100 },
    { input: "FOO1", name: "FOO1", namespaces: ["symbol"], n_hits: 0 },
    { input: "BRCA1", name: "BRCA1", namespaces: ["alias"], n_hits: 50 },
  ]
  const active: ResolvedTerm[] = [
    {
      name: "TP53",
      id: "tp53",
      termIndex: 0,
      viaAlias: false,
      count: 4980,
    },
    {
      name: "BRCA1",
      id: "brca1",
      termIndex: 2,
      viaAlias: true,
      count: 5012,
    },
  ]

  it("sorts by count descending with zero-hit last", () => {
    const rows = buildGeneSetEditorRows(
      ["FOO1", "TP53", "BRCA1"],
      hits,
      active,
    )
    assert.deepEqual(
      rows.map((r) => r.name),
      ["BRCA1", "TP53", "FOO1"],
    )
    assert.equal(rows[0]!.viaAlias, true)
    assert.equal(rows[0]!.count, 5012)
    assert.equal(rows[2]!.zeroHits, true)
  })
})

describe("formatGeneSetChipLabel", () => {
  it("shows Genes when empty", () => {
    assert.equal(formatGeneSetChipLabel([]), "Genes")
  })

  it("lists up to three names then +N", () => {
    assert.equal(formatGeneSetChipLabel(["A", "B"]), "A, B")
    assert.equal(
      formatGeneSetChipLabel(["A", "B", "C", "D", "E"]),
      "A, B, C +2",
    )
  })
})

describe("splitZeroHits", () => {
  const anywhere = [{ name: "egfr", n_hits: 2647 }, { name: "tp35", n_hits: 0 }]
  it("calls every zero-hit name not found when there is no scope", () => {
    assert.deepEqual(splitZeroHits(["egfr"], false, null, false), { notFound: ["egfr"], outOfScope: [] })
  })
  it("separates a gene that is only missing from the scope from one that is nowhere", () => {
    assert.deepEqual(splitZeroHits(["EGFR", "tp35"], true, anywhere, false), { notFound: ["tp35"], outOfScope: ["EGFR"] })
  })
  it("says nothing until the unscoped search answers, and never 'not found' if it fails", () => {
    assert.deepEqual(splitZeroHits(["egfr"], true, null, false), { notFound: [], outOfScope: [] })
    assert.deepEqual(splitZeroHits(["egfr"], true, null, true), { notFound: [], outOfScope: ["egfr"] })
  })
})

describe("describeScopeWhere", () => {
  const fungi = [{ taxid: 4751, label: "Fungi" }]
  const mammals = [{ taxid: 40674, label: "Mammalia" }]
  it("words the scope", () => {
    assert.equal(describeScopeWhere([], []), null)
    assert.equal(describeScopeWhere(fungi, []), "in Fungi")
    assert.equal(describeScopeWhere([], mammals), "outside Mammalia")
    assert.equal(describeScopeWhere(fungi, mammals), "in Fungi, without Mammalia")
  })
})


describe("describeNestedExclusion", () => {
  const parent: Record<string, string> = { "9443": "40674", "9606": "9443" } // Primates in Mammalia, Homo sapiens in Primates
  const parentOf = (id: string) => parent[id]
  const primates = [{ taxid: 9443, label: "Primates" }]
  const mammals = [{ taxid: 40674, label: "Mammalia" }]
  it("says when an included clade sits inside an excluded one", () => {
    assert.equal(describeNestedExclusion(primates, mammals, parentOf), "Primates is inside Mammalia, which is excluded.")
    assert.equal(describeNestedExclusion(mammals, mammals, parentOf), "Mammalia is excluded.")
  })
  it("is quiet when the exclusion only cuts a part", () => {
    assert.equal(describeNestedExclusion(mammals, [{ taxid: 9606, label: "Homo sapiens" }], parentOf), null)
    assert.equal(describeNestedExclusion([], mammals, parentOf), null)
  })
})
