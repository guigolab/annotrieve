import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { DownloadBody, DownloadStatus, SequencesDownload } from "@/lib/api/xrefs-types"
import { XrefsApiError } from "@/lib/api/xrefs"
import { createDownloadJobStore, describeJob, type DownloadJob } from "./download-job"

function status(over: Partial<DownloadStatus>): DownloadStatus {
  return {
    id: "abc",
    output: "fasta",
    state: "running",
    created_at: 0,
    queue_position: null,
    progress: { genes_done: 0, genes_total: null },
    n_sequences: null,
    n_genes: null,
    n_skipped: null,
    reasons: null,
    size_bytes: null,
    data_version: null,
    error: null,
    links: { self: "/downloads/abc" },
    ...over,
  }
}

const BODY = { action: "cds", loci: [] } as unknown as DownloadBody
const RESULT: SequencesDownload = {
  blob: new Blob(["x"]),
  sequenceCount: 3,
  skippedCount: 1,
  filename: "annotrieve-abc.fa.gz",
  downloadId: "abc",
  reportUrl: "https://x/report",
}

describe("describeJob", () => {
  it("says how many downloads are ahead while queued", () => {
    const job: DownloadJob = { phase: "active", step: "queued", status: status({ state: "queued", queue_position: 3 }) }
    assert.equal(describeJob(job).label, "Queued · 2 ahead")
    assert.equal(describeJob(job).percent, null)
  })

  it("says next in queue at position 1", () => {
    const job: DownloadJob = { phase: "active", step: "queued", status: status({ state: "queued", queue_position: 1 }) }
    assert.equal(describeJob(job).label, "Next in queue")
  })

  it("shows genes done and a percent while running", () => {
    const job: DownloadJob = {
      phase: "active",
      step: "running",
      status: status({ progress: { genes_done: 10, genes_total: 40 } }),
    }
    const v = describeJob(job)
    assert.equal(v.label, "10/40 genes")
    assert.equal(v.percent, 25)
  })

  it("has no percent while the total is unknown", () => {
    const job: DownloadJob = { phase: "active", step: "running", status: status({}) }
    assert.deepEqual([describeJob(job).label, describeJob(job).percent], ["Extracting…", null])
  })

  it("reports the saved file and skipped genes", () => {
    const v = describeJob({ phase: "done", filename: "f.fa.gz", sequenceCount: 1, skippedCount: 2, reportUrl: null })
    assert.equal(v.label, "1 sequence saved")
    assert.match(v.detail, /2 genes skipped/)
  })
})

describe("download job store", () => {
  it("walks queued, running, fetching and done, and saves the file once", async () => {
    const saved: string[] = []
    const seen: string[] = []
    const store = createDownloadJobStore({
      request: async (_b, o) => {
        o.onProgress?.(status({ state: "queued", queue_position: 2 }))
        o.onProgress?.(status({ progress: { genes_done: 1, genes_total: 2 } }))
        o.onFetching?.()
        return RESULT
      },
      save: (_blob, name) => saved.push(name),
    })
    store.subscribe((s) => seen.push(s.job.phase === "active" ? s.job.step : s.job.phase))
    await store.getState().start(BODY)
    assert.deepEqual(seen, ["starting", "queued", "running", "fetching", "done"])
    assert.deepEqual(saved, ["annotrieve-abc.fa.gz"])
    assert.equal(store.getState().job.phase, "done")
  })

  it("ignores a second start while one is active", async () => {
    let calls = 0
    let release: () => void = () => {}
    const store = createDownloadJobStore({
      request: () => {
        calls++
        return new Promise((resolve) => {
          release = () => resolve(RESULT)
        })
      },
      save: () => {},
    })
    const first = store.getState().start(BODY)
    await store.getState().start(BODY)
    release()
    await first
    assert.equal(calls, 1)
  })

  it("goes back to idle when cancelled", async () => {
    const store = createDownloadJobStore({
      request: (_b, o) =>
        new Promise((_res, rej) => {
          o.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")))
        }),
      save: () => {},
    })
    const run = store.getState().start(BODY)
    store.getState().cancel()
    await run
    assert.equal(store.getState().job.phase, "idle")
  })

  it("keeps an error until dismissed, and does not save", async () => {
    let saved = 0
    const store = createDownloadJobStore({
      request: async () => {
        throw new XrefsApiError("quota", 429, { code: "daily_quota_exceeded", message: "quota" })
      },
      save: () => saved++,
    })
    await store.getState().start(BODY)
    const job = store.getState().job
    assert.equal(job.phase, "error")
    assert.equal(saved, 0)
    store.getState().dismiss()
    assert.equal(store.getState().job.phase, "idle")
  })
})
