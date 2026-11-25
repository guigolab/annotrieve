import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { ScoredAnnotation } from "@/lib/genes/keep"
import {
  applyRelease,
  buildReleaseBins,
  formatReleaseYears,
  parseReleaseYears,
  releaseLabel,
  yearRuns,
  releaseYear,
} from "@/lib/genes/release"

function item(id: string, releaseDate: string | null): ScoredAnnotation {
  return {
    row: {
      annotationId: id,
      taxid: 1,
      source: 1,
      matchedTerms: [],
      releaseDate,
      assemblyName: null,
    },
    k: 1,
    speciesId: 1,
    speciesLabel: "x",
  }
}

describe("release", () => {
  it("reads the year from an ISO date", () => {
    assert.equal(releaseYear("2024-01-02T00:00:00"), 2024)
    assert.equal(releaseYear(null), null)
    assert.equal(releaseYear("bad"), null)
  })

  it("bins by year, including empty years between", () => {
    const bins = buildReleaseBins([
      item("a", "2020-01-01"),
      item("b", "2022-05-05"),
      item("c", "2022-06-06"),
      item("d", null),
    ])
    assert.deepEqual(bins, [
      { year: 2020, count: 1 },
      { year: 2021, count: 0 },
      { year: 2022, count: 2 },
    ])
  })

  it("filters by selected years and drops undated rows", () => {
    const rows = [item("a", "2020-01-01"), item("b", "2023-01-01"), item("c", null)]
    assert.deepEqual(
      applyRelease(rows, [2023]).map((r) => r.row.annotationId),
      ["b"],
    )
    assert.equal(applyRelease(rows, null), rows)
  })

  it("groups runs and labels them", () => {
    assert.deepEqual(yearRuns([2023, 2021, 2022, 2019]), [
      [2019, 2019],
      [2021, 2023],
    ])
    assert.equal(releaseLabel([2019, 2021, 2022, 2023]), "2019, 2021–2023")
  })

  it("round-trips the URL form", () => {
    assert.equal(formatReleaseYears([2019, 2021, 2022, 2023]), "2019,2021-2023")
    assert.deepEqual(parseReleaseYears("2019,2021-2023"), [2019, 2021, 2022, 2023])
    assert.deepEqual(parseReleaseYears("2024-2022"), [2022, 2023, 2024])
    assert.equal(parseReleaseYears("x"), null)
  })
})
