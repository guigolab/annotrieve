import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { XrefsApiError } from "@/lib/api/xrefs"

import { createLimiter, retryDelay, shouldRetry } from "./requests"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe("createLimiter", () => {
  it("never runs more than max tasks at once and runs them all", async () => {
    const run = createLimiter(3)
    let active = 0
    let peak = 0
    const done: number[] = []
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        run(async () => {
          active += 1
          peak = Math.max(peak, active)
          await sleep(5)
          active -= 1
          done.push(i)
        }),
      ),
    )
    assert.equal(peak, 3)
    assert.equal(done.length, 12)
  })

  it("keeps going after a task throws", async () => {
    const run = createLimiter(1)
    await assert.rejects(run(async () => Promise.reject(new Error("x"))))
    assert.equal(await run(async () => 7), 7)
  })

  it("drops a queued task that is aborted", async () => {
    const run = createLimiter(1)
    const ctrl = new AbortController()
    const first = run(() => sleep(20))
    let started = false
    const second = run(async () => {
      started = true
    }, ctrl.signal)
    ctrl.abort()
    await assert.rejects(second, { name: "AbortError" })
    await first
    assert.equal(started, false)
    assert.equal(await run(async () => 1), 1)
  })
})

describe("retry policy", () => {
  it("retries busy answers and network errors, not request errors", () => {
    assert.equal(shouldRetry(0, new XrefsApiError("busy", 429)), true)
    assert.equal(shouldRetry(0, new XrefsApiError("busy", 503)), true)
    assert.equal(shouldRetry(3, new XrefsApiError("busy", 503)), false)
    assert.equal(shouldRetry(0, new XrefsApiError("bad", 422)), false)
    assert.equal(shouldRetry(0, new XrefsApiError("big", 413)), false)
    assert.equal(shouldRetry(0, new TypeError("Failed to fetch")), true)
    assert.equal(shouldRetry(2, new TypeError("Failed to fetch")), false)
    assert.equal(
      shouldRetry(0, new DOMException("Aborted", "AbortError")),
      false,
    )
  })

  it("waits what Retry-After says, capped", () => {
    assert.equal(retryDelay(0, new XrefsApiError("b", 429, null, 5)), 5000)
    assert.equal(retryDelay(0, new XrefsApiError("b", 429, null, 999)), 30000)
    assert.ok(retryDelay(2, new TypeError("x")) >= 4000)
  })
})
