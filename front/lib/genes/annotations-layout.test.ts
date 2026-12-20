import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { listLayout } from "./annotations-layout"

const three = ["tp53", "brca1", "egfr"]
const long = Array.from({ length: 6 }, (_, i) => `${"x".repeat(11)}${i}`)

describe("listLayout", () => {
  it("splits Source and Date from 804 px", () => {
    assert.equal(listLayout(803, 1, false, three, false).split, false)
    assert.equal(listLayout(804, 1, false, three, false).split, true)
  })

  it("names the genes only when they fit: 1 to 6 genes, one gene searched never", () => {
    assert.equal(listLayout(803, 1, false, three, false).showChips, false)
    assert.equal(listLayout(804, 1, false, three, false).showChips, true)
    assert.equal(listLayout(5000, 1, false, [], false).showChips, false)
    assert.equal(listLayout(5000, 1, false, [...three, "a", "b", "c", "d"], false).showChips, false)
    assert.equal(listLayout(5000, 1, false, three, true).showChips, false)
  })

  it("long names need more room: the chips appear at the exact width they need", () => {
    const need = 36 + 240 + 108 + 92 + 76 + listLayout(5000, 1, false, long, false).chipsW
    assert.equal(listLayout(need - 1, 1, false, long, false).showChips, false)
    assert.equal(listLayout(need, 1, false, long, false).showChips, true)
  })

  it("beside the panel (compact): tight below 712 px, Source stays from 500 px", () => {
    assert.equal(listLayout(711, 1, true, three, false).tight, true)
    assert.equal(listLayout(712, 1, true, three, false).tight, false)
    assert.equal(listLayout(499, 1, true, three, false).showSource, false)
    assert.equal(listLayout(500, 1, true, three, false).showSource, true)
    assert.equal(listLayout(711, 1, true, three, false).split, false)
  })

  it("large text scales the widths", () => {
    assert.equal(listLayout(804, 1.25, false, three, false).split, false)
    assert.equal(listLayout(Math.round(804 * 1.25), 1.25, false, three, false).split, true)
  })
})
