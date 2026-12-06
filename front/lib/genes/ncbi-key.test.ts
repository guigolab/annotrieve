import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { createNcbiKeyStore, looksLikeNcbiKey, NCBI_KEY_STORAGE_KEY } from "@/lib/genes/ncbi-key"

const KEY = "0123456789abcdef0123456789abcdef0123"

function memory() {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

describe("ncbi key", () => {
  it("accepts the shape of a key and nothing else", () => {
    assert.equal(looksLikeNcbiKey(` ${KEY} `), true)
    for (const bad of ["", "short", `${KEY} ${KEY}`, "x".repeat(65), `${KEY}\n&a=1`]) assert.equal(looksLikeNcbiKey(bad), false)
  })

  it("keeps the key for the tab, restores it after a reload and forgets it", () => {
    const storage = memory()
    const first = createNcbiKeyStore(() => storage)
    assert.equal(first.getState().use("nope"), false)
    assert.equal(storage.data.size, 0)
    assert.equal(first.getState().use(` ${KEY} `), true)
    assert.equal(storage.data.get(NCBI_KEY_STORAGE_KEY), KEY)
    const reloaded = createNcbiKeyStore(() => storage)
    reloaded.getState().restore()
    assert.equal(reloaded.getState().key, KEY)
    reloaded.getState().forget()
    assert.equal(reloaded.getState().key, null)
    assert.equal(storage.data.size, 0)
  })

  it("still works for the page's life when storage is blocked", () => {
    const store = createNcbiKeyStore(() => {
      throw new Error("blocked")
    })
    assert.equal(store.getState().use(KEY), true)
    assert.equal(store.getState().key, KEY)
    store.getState().restore()
    store.getState().forget()
    assert.equal(store.getState().key, null)
  })
})
