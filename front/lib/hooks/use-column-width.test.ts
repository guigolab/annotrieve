import assert from "node:assert/strict"
import { test } from "node:test"

import { COLUMN_MAX_W, COLUMN_MIN_W, columnWidth, SINGLE_COLUMN_MAX_W } from "@/lib/hooks/use-column-width"

test("few genes share the room, up to a cap", () => {
  assert.equal(columnWidth(900, 3), COLUMN_MAX_W)
  assert.equal(columnWidth(600, 3), 200)
  assert.equal(columnWidth(5000, 2), COLUMN_MAX_W)
})

test("many genes keep a readable minimum and scroll", () => {
  assert.equal(columnWidth(900, 50), COLUMN_MIN_W)
})

test("one gene may take the whole width up to its own cap", () => {
  assert.equal(columnWidth(500, 1), 500)
  assert.equal(columnWidth(3000, 1), SINGLE_COLUMN_MAX_W)
})

test("an unmeasured width falls back to something usable", () => {
  const w = columnWidth(0, 5)
  assert.ok(w >= COLUMN_MIN_W && w <= COLUMN_MAX_W)
})
