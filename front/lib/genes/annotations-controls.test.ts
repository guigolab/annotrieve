import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  cycleAnnotationsSort,
  primarySortDir,
} from "./annotations-controls"

describe("cycleAnnotationsSort", () => {
  it("activates primary dir on a new column", () => {
    assert.deepEqual(
      cycleAnnotationsSort(
        { sort: "coverage", sortDir: "desc" },
        "species",
      ),
      { sort: "species", sortDir: "asc" },
    )
    assert.equal(primarySortDir("release"), "desc")
    assert.deepEqual(
      cycleAnnotationsSort({ sort: null, sortDir: "desc" }, "release"),
      { sort: "release", sortDir: "desc" },
    )
  })

  it("flips then clears on repeated clicks", () => {
    const first = cycleAnnotationsSort(
      { sort: "coverage", sortDir: "desc" },
      "coverage",
    )
    assert.deepEqual(first, { sort: "coverage", sortDir: "asc" })
    const second = cycleAnnotationsSort(first, "coverage")
    assert.deepEqual(second, { sort: null, sortDir: "desc" })
  })
})
