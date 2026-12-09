import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { hiddenBySpecies } from "./annotations-pipeline"
import { applyKeep, type ScoredAnnotation } from "./keep"

const item = (id: string, speciesId: number, release: string, k = 1, source = 3): ScoredAnnotation => ({
  row: { annotationId: id, taxid: speciesId, source, matchedTerms: [0], releaseDate: release, assemblyName: id },
  k,
  speciesId,
  speciesLabel: `species ${speciesId}`,
})

describe("hiddenBySpecies", () => {
  const all = [
    item("h1", 9606, "2024-01-01", 2),
    item("h2", 9606, "2022-01-01", 1),
    item("h3", 9606, "2023-06-01", 1),
    item("m1", 10090, "2021-01-01", 2),
  ]
  const shown = applyKeep(all, "best")

  it("lists, per shown species, what the keep policy left out, newest first", () => {
    const hidden = hiddenBySpecies(all, shown)
    assert.deepEqual(shown.map((s) => s.row.annotationId).sort(), ["h1", "m1"])
    assert.deepEqual(hidden.get(9606)?.map((s) => s.row.annotationId), ["h3", "h2"])
    assert.equal(hidden.has(10090), false)
  })

  it("leaves out species the search removed", () => {
    const hidden = hiddenBySpecies(all, shown.filter((s) => s.speciesId === 10090))
    assert.equal(hidden.size, 0)
  })
})
