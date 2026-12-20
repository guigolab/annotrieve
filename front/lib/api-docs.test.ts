import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { withBase } from "./api-docs"

const spec = { info: { version: "1.1.0", description: "About." }, paths: { "/hits": {} } }

describe("withBase", () => {
  it("lists the base URL on the three domains and shows the URL version", () => {
    const out = withBase(spec, "https://genome.crg.es/annotrieve-genes/api/v1")
    assert.deepEqual(out.servers.map((s: { url: string }) => s.url), [
      "https://genome.crg.es/annotrieve-genes/api/v1",
      "https://genome.crg.eu/annotrieve-genes/api/v1",
      "https://genome.crg.cat/annotrieve-genes/api/v1",
    ])
    assert.equal(out.info.version, "v1")
    assert.match(out.info.description, /genome\.crg\.cat\/annotrieve-genes\/api\/v1`/)
    assert.match(out.info.description, /for example `https:\/\/genome\.crg\.es\/annotrieve-genes\/api\/v1\/hits`/)
    assert.ok(out.info.description.endsWith("About."))
  })

  it("keeps one base and the spec version for a custom URL without a version part", () => {
    const out = withBase(spec, "http://localhost:8000")
    assert.deepEqual(out.servers, [{ url: "http://localhost:8000" }])
    assert.equal(out.info.version, "1.1.0")
  })

  it("does not crash on a spec with no paths or description", () => {
    const out = withBase({}, "/annotrieve/api/v0")
    assert.equal(out.info.version, "v0")
    assert.match(out.info.description, /`\/annotrieve\/api\/v0`/)
  })
})
