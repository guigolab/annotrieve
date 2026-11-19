import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  exportSeconds,
  formatDuration,
  listAlwaysVisible,
  overviewPaneWidth,
  resultsLayout,
  sequencesQueryBody,
} from "./layout"

describe("resultsLayout", () => {
  it("switches at 1, 5 and 12 genes", () => {
    assert.equal(resultsLayout(0), "single")
    assert.equal(resultsLayout(1), "single")
    assert.equal(resultsLayout(2), "few")
    assert.equal(resultsLayout(5), "few")
    assert.equal(resultsLayout(6), "many")
    assert.equal(resultsLayout(12), "many")
    assert.equal(resultsLayout(13), "wide")
  })

  it("shows the list by default only for a few genes", () => {
    assert.equal(listAlwaysVisible(1), true)
    assert.equal(listAlwaysVisible(5), true)
    assert.equal(listAlwaysVisible(6), false)
  })

  it("narrows the overview pane for few genes and frees it for many", () => {
    const one = overviewPaneWidth(1)!
    const three = overviewPaneWidth(3)!
    assert.ok(three > one)
    assert.ok(overviewPaneWidth(12)! > three)
    assert.equal(overviewPaneWidth(30), null)
  })
})

describe("export time", () => {
  it("is one NCBI request per gene at the shared rate", () => {
    assert.equal(exportSeconds(0), 0)
    assert.equal(exportSeconds(7000), 700)
    assert.equal(exportSeconds(7000, 100), 70)
  })

  it("formats durations for people", () => {
    assert.equal(formatDuration(2), "a few seconds")
    assert.equal(formatDuration(45), "about 45 s")
    assert.equal(formatDuration(700), "about 12 min")
    assert.equal(formatDuration(18000), "about 5.0 h")
  })
})

describe("sequencesQueryBody", () => {
  it("carries the query, scope and kept annotations", () => {
    const body = sequencesQueryBody(
      {
        names: ["seleno*", "gpx4"],
        include_taxids: [7742],
        exclude_taxids: null,
        alias: "suggest",
        annotation_ids: ["a1", "a2"],
      },
      "protein",
    )
    assert.equal(body.action, "protein")
    assert.deepEqual(body.query.names, ["seleno*", "gpx4"])
    assert.deepEqual(body.query.include_taxids, [7742])
    assert.equal(body.query.exclude_taxids, null)
    assert.deepEqual(body.query.annotation_ids, ["a1", "a2"])
    assert.equal(body.on_error, "skip")
  })
})
