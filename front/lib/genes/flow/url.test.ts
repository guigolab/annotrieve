import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  appendFlowParams,
  FLOW_URL_DEFAULTS,
  flowParamEntries,
  parseFlowParams,
  stripFlowParams,
  withFlowState,
} from "./url"

const sp = (s: string) => new URLSearchParams(s)

describe("flow url", () => {
  it("parses defaults from an empty query", () => {
    assert.deepEqual(parseFlowParams(sp("")), FLOW_URL_DEFAULTS)
  })

  it("round-trips a full state", () => {
    const state = {
      step: "download" as const,
      selected: ["33208", "4751"],
      minBand: 2,
      oneBest: false,
      thinRank: "family" as const,
      rule: "all" as const,
      lens: "gene" as const,
    }
    const qs = withFlowState(sp("names=TP53"), state)
    assert.deepEqual(parseFlowParams(sp(qs)), state)
    assert.equal(sp(qs).get("names"), "TP53")
  })

  it("maps the old check and fetch steps to download", () => {
    assert.equal(parseFlowParams(sp("step=check")).step, "download")
    assert.equal(parseFlowParams(sp("step=fetch")).step, "download")
  })

  it("writes nothing for the default state", () => {
    assert.deepEqual(flowParamEntries(FLOW_URL_DEFAULTS), [])
  })

  it("ignores invalid values", () => {
    const s = parseFlowParams(
      sp("step=nope&cov=-1&thin=class&rule=x&best=1&lens=table"),
    )
    assert.deepEqual(s, FLOW_URL_DEFAULTS)
  })

  it("does not write more selected clades than the cap", () => {
    const selected = Array.from({ length: 201 }, (_, i) => String(i + 1))
    const qs = withFlowState(sp(""), { ...FLOW_URL_DEFAULTS, selected })
    assert.equal(sp(qs).has("sel"), false)
  })

  it("strips and re-appends only flow keys", () => {
    const current = sp("names=TP53&step=fetch&sel=1,2&rank=family")
    assert.equal(stripFlowParams(current), "names=TP53&rank=family")
    const merged = sp(appendFlowParams("names=BRCA1", current))
    assert.equal(merged.get("names"), "BRCA1")
    assert.equal(merged.get("step"), "fetch")
    assert.equal(merged.get("sel"), "1,2")
    assert.equal(merged.has("rank"), false)
  })
})
