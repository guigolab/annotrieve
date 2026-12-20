import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { nextRowIndex } from "./row-keys"

// Rows 0..9; 3 and 7 are "Show all / Hide" lines.
const stops = Array.from({ length: 10 }, (_, i) => i !== 3 && i !== 7)

describe("nextRowIndex", () => {
  it("moves one row with the arrows and ignores other keys", () => {
    assert.equal(nextRowIndex("ArrowDown", 0, stops), 1)
    assert.equal(nextRowIndex("ArrowUp", 2, stops), 1)
    assert.equal(nextRowIndex("a", 2, stops), null)
  })
  it("steps over the lines that are not rows", () => {
    assert.equal(nextRowIndex("ArrowDown", 2, stops), 4)
    assert.equal(nextRowIndex("ArrowUp", 4, stops), 2)
  })
  it("pages by 8 and clamps at both ends", () => {
    assert.equal(nextRowIndex("PageDown", 0, stops), 8)
    assert.equal(nextRowIndex("PageDown", 5, stops), 9)
    assert.equal(nextRowIndex("PageUp", 5, stops), 0)
  })
  it("goes home and end, and stays when there is nowhere to go", () => {
    assert.equal(nextRowIndex("Home", 5, stops), 0)
    assert.equal(nextRowIndex("End", 5, stops), 9)
    assert.equal(nextRowIndex("Home", 0, stops), null)
    assert.equal(nextRowIndex("ArrowDown", 9, stops), null)
  })
  it("stays when only skipped lines lie ahead", () => {
    const tail = [true, true, false]
    assert.equal(nextRowIndex("ArrowDown", 1, tail), null)
    assert.equal(nextRowIndex("End", 0, tail), 1)
  })
})
