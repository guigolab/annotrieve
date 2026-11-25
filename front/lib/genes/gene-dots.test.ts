import assert from "node:assert/strict"
import { test } from "node:test"

import type { DistributionPointRow } from "@/lib/api/xrefs-types"
import { countInRange, findOutlier, sharedDotsAxis, type DotsRow } from "@/lib/genes/gene-dots"

const pt = (id: string, len: number, copies = 1): DistributionPointRow => [id, 9606, len, copies, 0]
const row = (id: string, lens: number[]): DotsRow => ({
  id,
  label: id,
  total: 100,
  points: lens.map((l, i) => pt(`${id}${i}`, l)),
})

test("sharedDotsAxis spans every row", () => {
  const ax = sharedDotsAxis([row("a", [1000, 2000]), row("b", [50000, 90000])])!
  assert.ok(ax.lo < 1000 && ax.hi > 90000)
  assert.equal(sharedDotsAxis([row("a", [])]), null)
})

test("countInRange is inclusive", () => {
  const pts = [pt("a", 1000), pt("b", 5000), pt("c", 9000)]
  assert.equal(countInRange(pts, 1000, 5000), 2)
  assert.equal(countInRange(pts, 6000, 8000), 0)
})

test("findOutlier finds the dot far from its own clade and ignores small clades", () => {
  const tight = Array.from({ length: 20 }, (_, i) => 60000 + i * 500)
  const withOutlier = row("mammals", [...tight, 230000_0])
  assert.equal(findOutlier([withOutlier])?.point[2], 2300000)
  assert.equal(findOutlier([row("fungi", [5000, 6000, 900000])]), null)
  assert.equal(findOutlier([row("birds", tight)]), null)
})
