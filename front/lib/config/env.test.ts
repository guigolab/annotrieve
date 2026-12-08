import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { getXrefsApiBase, PRODUCTION_XREFS_API_BASE } from "./env"

const saved = process.env.NEXT_PUBLIC_GENES_API_BASE

function set(value: string | undefined) {
  if (value === undefined) delete process.env.NEXT_PUBLIC_GENES_API_BASE
  else process.env.NEXT_PUBLIC_GENES_API_BASE = value
}

afterEach(() => set(saved))

describe("getXrefsApiBase", () => {
  it("defaults to the annotrieve-genes production API", () => {
    set(undefined)
    assert.equal(getXrefsApiBase(), "https://genome.crg.es/annotrieve-genes/api/v1")
    assert.equal(PRODUCTION_XREFS_API_BASE, getXrefsApiBase())
  })

  it("uses NEXT_PUBLIC_GENES_API_BASE when set, without its trailing slash", () => {
    set("http://localhost:95/annotrieve-genes/api/v1/")
    assert.equal(getXrefsApiBase(), "http://localhost:95/annotrieve-genes/api/v1")
    set("  ")
    assert.equal(getXrefsApiBase(), PRODUCTION_XREFS_API_BASE)
  })
})
