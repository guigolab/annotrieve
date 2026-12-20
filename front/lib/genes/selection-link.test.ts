import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { selectionParam, selectionRoom, resolveSelection, settleSelection, URL_LIMIT } from "./selection-link"
import { decodeSelection, encodeSelection } from "./url-pack"

const hex = (n: number) => n.toString(16).padStart(32, "0")
const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => hex(from + i))
const set = (ticked: string[], genes: string[] = []) => ({ ticked: new Set(ticked), genes: new Set(genes) })

describe("encodeSelection / decodeSelection", () => {
  it("writes nothing for nothing, and `*` for every listed row", () => {
    assert.equal(encodeSelection({ all: false, ids: [], adds: [], genes: [] }), "")
    assert.equal(encodeSelection({ all: true, ids: [], adds: [], genes: [] }), "*")
    assert.deepEqual(decodeSelection("*"), { all: true, ids: [], adds: [], genes: [] })
    assert.equal(decodeSelection(""), null)
  })

  it("keeps a few rows plain and packs many, and both read back the same", () => {
    const few = { all: false, ids: ids(1, 2), adds: [], genes: [`${hex(9)}:4`] }
    assert.equal(encodeSelection(few), `${hex(1)},${hex(2)},${hex(9)}:4`)
    assert.deepEqual(decodeSelection(encodeSelection(few)), few)
    const many = { all: false, ids: ids(1, 60), adds: [], genes: [`${hex(99)}:12`, `${hex(98)}:3`] }
    const packed = encodeSelection(many)
    assert.ok(packed.startsWith("~"))
    assert.ok(packed.length < 60 * 33 / 1.4)
    assert.deepEqual(decodeSelection(packed), many)
  })

  it("round-trips the every-listed form with its exceptions and additions", () => {
    const sel = { all: true, ids: ids(1, 5), adds: ids(100, 3), genes: [`${hex(50)}:1`] }
    assert.deepEqual(decodeSelection(encodeSelection(sel)), sel)
  })

  it("refuses a broken packed value instead of guessing", () => {
    const good = encodeSelection({ all: false, ids: ids(1, 20), adds: [], genes: [] })
    assert.equal(decodeSelection(good.slice(0, -10)), null)
    assert.equal(decodeSelection("~!!"), null)
  })
})

describe("selectionParam", () => {
  const listed = ids(1, 3000)

  it("writes every listed row as `*`, and all but a few as `*` plus the few", () => {
    assert.equal(selectionParam(set(listed), listed, 1900).value, "*")
    const most = set(listed.slice(5))
    const got = selectionParam(most, listed, 1900)
    assert.ok(got.value.startsWith("~"))
    assert.deepEqual(resolveSelection(decodeSelection(got.value)!, listed).ticked, most.ticked)
    assert.equal(got.omitted, 0)
  })

  it("keeps a hand-picked few as the rows themselves", () => {
    const got = selectionParam(set(ids(7, 3)), listed, 1900)
    assert.equal(got.value, ids(7, 3).join(","))
  })

  it("leaves the selection out, and counts it, when nothing fits", () => {
    const pick = set(ids(1, 500).filter((_, i) => i % 2 === 0)) // half the list, scattered
    const got = selectionParam(pick, listed, 1900)
    assert.equal(got.value, "")
    assert.equal(got.omitted, 250)
  })

  it("never lets the whole link pass the limit", () => {
    const rest = "names=TP53,BRCA1,EGFR,MYC,KRAS&q=ovis"
    const got = selectionParam(set(ids(1, 70)), listed, selectionRoom(rest))
    assert.ok(got.value && rest.length + 3 + got.value.length + 80 <= URL_LIMIT)
    assert.equal(selectionParam(set(ids(1, 200)), listed, selectionRoom(rest)).omitted, 200)
  })

  it("keeps ticks of rows the list does not show when it writes `*`", () => {
    const hidden = ids(9000, 2)
    const got = selectionParam(set([...listed, ...hidden]), listed, 1900)
    const back = resolveSelection(decodeSelection(got.value)!, listed)
    assert.deepEqual([...back.ticked].sort(), [...listed, ...hidden].sort())
  })

  it("carries single genes, and none whose annotation is ticked whole", () => {
    const got = selectionParam(set([hex(1)], [`${hex(1)}:2`, `${hex(2)}:5`]), listed, 1900)
    const back = decodeSelection(got.value)!
    assert.deepEqual(back.genes, [`${hex(2)}:5`])
  })
})

describe("settleSelection", () => {
  const listed = ids(1, 5)
  const all = { all: true, ids: [hex(2)], adds: [], genes: [] }

  it("waits for the list while genes are searched", () => {
    assert.equal(settleSelection(all, true, false, []), "wait")
  })

  it("takes every listed row but the exceptions once the list is ready", () => {
    const got = settleSelection(all, true, true, listed)
    assert.ok(typeof got === "object")
    assert.deepEqual([...got.ticked].sort(), listed.filter((id) => id !== hex(2)).sort())
  })

  it("gives up when no genes are searched, ready list or not", () => {
    assert.equal(settleSelection(all, false, false, []), "drop")
    assert.equal(settleSelection(all, false, true, listed), "drop")
  })
})
