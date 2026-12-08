import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { getXrefsApiBase, PRODUCTION_XREFS_API_BASE } from "./env"

const saved = {
  genes: process.env.NEXT_PUBLIC_GENES_API_BASE,
  xrefs: process.env.NEXT_PUBLIC_XREFS_API_BASE,
}

function set(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name]
  else process.env[name] = value
}

afterEach(() => {
  set("NEXT_PUBLIC_GENES_API_BASE", saved.genes)
  set("NEXT_PUBLIC_XREFS_API_BASE", saved.xrefs)
})

describe("getXrefsApiBase", () => {
  it("defaults to the annotrieve-genes production API", () => {
    set("NEXT_PUBLIC_GENES_API_BASE", undefined)
    set("NEXT_PUBLIC_XREFS_API_BASE", undefined)
    assert.equal(getXrefsApiBase(), "https://genome.crg.es/annotrieve-genes/api/v1")
    assert.equal(PRODUCTION_XREFS_API_BASE, getXrefsApiBase())
  })

  it("prefers NEXT_PUBLIC_GENES_API_BASE, then the former NEXT_PUBLIC_XREFS_API_BASE", () => {
    set("NEXT_PUBLIC_GENES_API_BASE", "http://localhost:95/annotrieve-genes/api/v1/")
    set("NEXT_PUBLIC_XREFS_API_BASE", "http://old/annotrieve-xrefs/api/v1")
    assert.equal(getXrefsApiBase(), "http://localhost:95/annotrieve-genes/api/v1")
    set("NEXT_PUBLIC_GENES_API_BASE", "  ")
    assert.equal(getXrefsApiBase(), "http://old/annotrieve-xrefs/api/v1")
  })
})
