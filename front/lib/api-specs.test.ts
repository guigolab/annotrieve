import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"

// @ts-ignore - js-yaml has no types installed (the docs page does the same)
import * as yaml from "js-yaml"

// The docs page parses this file in the browser with js-yaml, which refuses a key that appears twice
// (PyYAML does not), so a copy-paste slip breaks the whole docs page.
const portal = readFileSync("public/annotrieve-api-specs.yaml", "utf8")
const root = readFileSync("../annotrieve-api-specs.yaml", "utf8")

describe("annotrieve-api-specs.yaml", () => {
  it("parses with js-yaml (no duplicated keys)", () => {
    const spec = yaml.load(portal) as { openapi?: string; paths?: object }
    assert.ok(spec.openapi && spec.paths)
  })

  it("the portal copy equals the repository-root copy", () => {
    assert.equal(portal, root)
  })
})
