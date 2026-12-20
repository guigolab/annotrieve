import assert from "node:assert/strict"
import { test } from "node:test"

import { axisTicks, formatBp, logPosition, logTicks } from "@/lib/genes/lengths"

test("formatBp", () => {
  assert.equal(formatBp(850), "850 bp")
  assert.equal(formatBp(4200), "4.2 kb")
  assert.equal(formatBp(19000), "19 kb")
  assert.equal(formatBp(1_300_000), "1.3 Mb")
})

test("logPosition clamps and is monotone", () => {
  assert.equal(logPosition(100, 100, 10000), 0)
  assert.equal(logPosition(10000, 100, 10000), 1)
  assert.ok(Math.abs(logPosition(1000, 100, 10000) - 0.5) < 1e-9)
  assert.equal(logPosition(5, 100, 10000), 0)
  assert.equal(logPosition(50, 10, 10), 0)
})

test("logTicks stay inside the axis", () => {
  const t = logTicks(800, 30000)
  assert.deepEqual(t, [1000, 2000, 5000, 10000, 20000])
  assert.ok(logTicks(100, 10_000_000).every((v) => Math.log10(v) % 1 === 0))
})

test("axisTicks gives a few readable values", () => {
  assert.deepEqual(axisTicks(800, 120000, 3), [1000, 10000, 100000])
  const narrow = axisTicks(3000, 9000, 3)
  assert.ok(narrow.length >= 1 && narrow.length <= 3)
  assert.ok(narrow.every((v) => v >= 3000 && v <= 9000))
  assert.ok(axisTicks(100, 10_000_000, 3).length <= 3)
})
