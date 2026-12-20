import assert from "node:assert/strict"
import { describe, it } from "node:test"

import type { DownloadBody, DownloadStatus, SequencesDownload } from "@/lib/api/xrefs-types"
import { XrefsApiError } from "@/lib/api/xrefs"
import { createDownloadJobStore, describeJob, expiryNote, findSameJob, isJustStarted, JUST_STARTED_MS, JOBS_STORAGE_KEY, type DownloadJob } from "./download-job"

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

class MemoryStorage {
  data = new Map<string, string>()
  getItem = (k: string) => this.data.get(k) ?? null
  setItem = (k: string, v: string) => void this.data.set(k, v)
  removeItem = (k: string) => void this.data.delete(k)
}

type Deps = Parameters<typeof createDownloadJobStore>[0]

function deps(over: Partial<Deps> = {}, storage = new MemoryStorage()): Deps {
  return {
    request: async () => RESULT,
    save: () => {},
    submit: async () => status({ id: "again" }),
    ncbiKey: () => null,
    watch: async () => status({ state: "done", n_sequences: 3, n_skipped: 1, links: { self: "/s", report: "/r" } }),
    status: async () => status({ state: "done" }),
    cancelOnServer: async () => {},
    fileUrl: (id) => `https://x/downloads/${id}/fasta`,
    reportUrl: (id) => `https://x/downloads/${id}/report`,
    storage: () => storage,
    now: () => 1_000_000,
    ...over,
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe("download job store", () => {
  it("walks queued, running, fetching and done, and saves the file once", async () => {
    const saved: string[] = []
    const seen: string[] = []
    const store = createDownloadJobStore(
      deps({
        request: async (_b, o) => {
          o.onProgress?.(status({ state: "queued", queue_position: 2 }))
          o.onProgress?.(status({ progress: { genes_done: 1, genes_total: 2 } }))
          o.onFetching?.()
          return RESULT
        },
        save: (_blob, name) => saved.push(name),
      }),
    )
    store.subscribe((s) => seen.push(s.job.phase === "active" ? s.job.step : s.job.phase))
    await store.getState().start(BODY)
    assert.deepEqual(seen, ["starting", "queued", "running", "fetching", "done"])
    assert.deepEqual(saved, ["annotrieve-abc.fa.gz"])
    assert.equal(store.getState().job.phase, "done")
  })

  it("runs several downloads, and ignores asking again for one that is running", async () => {
    let calls = 0
    const release: (() => void)[] = []
    const store = createDownloadJobStore(
      deps({
        request: () => {
          calls++
          return new Promise((resolve) => release.push(() => resolve(RESULT)))
        },
      }),
    )
    const other = { action: "protein", loci: [] } as unknown as DownloadBody
    const a = store.getState().start(BODY)
    const again = store.getState().start(BODY)
    const b = store.getState().start(other)
    await again
    assert.equal(calls, 2)
    assert.equal(store.getState().pending, 2)
    release.forEach((r) => r())
    await Promise.all([a, b])
    assert.equal(store.getState().pending, 0)
  })

  it("does not add a second row for a download that is already finished", async () => {
    let calls = 0
    const store = createDownloadJobStore(deps({ request: async () => (calls++, RESULT) }))
    await store.getState().start(BODY)
    await store.getState().start(BODY)
    assert.equal(calls, 1)
    assert.equal(store.getState().jobs.length, 1)
    // It is found as the same request, and a different request is not.
    assert.equal(findSameJob(store.getState().jobs, BODY)?.job.phase, "done")
    assert.equal(findSameJob(store.getState().jobs, { action: "protein", loci: [] } as unknown as DownloadBody), undefined)
  })

  it("replaces a failed download by the new try instead of keeping both", async () => {
    let fail = true
    const store = createDownloadJobStore(
      deps({
        request: async () => {
          if (fail) throw new XrefsApiError("boom", 500, { code: "x", message: "boom" })
          return RESULT
        },
      }),
    )
    await store.getState().start(BODY)
    assert.equal(store.getState().jobs[0].job.phase, "error")
    assert.equal(findSameJob(store.getState().jobs, BODY), undefined)      // a failed one is a retry, not a duplicate
    fail = false
    await store.getState().start(BODY)
    assert.deepEqual(store.getState().jobs.map((j) => j.job.phase), ["done"])
  })

  it("lets a finished download be asked for again once it is removed from the list", async () => {
    let calls = 0
    const store = createDownloadJobStore(deps({ request: async () => (calls++, RESULT) }))
    await store.getState().start(BODY)
    store.getState().dismiss()
    await store.getState().start(BODY)
    assert.equal(calls, 2)
    assert.equal(store.getState().jobs.length, 1)
  })

  it("goes back to nothing when cancelled", async () => {
    const store = createDownloadJobStore(
      deps({
        request: (_b, o) =>
          new Promise((_res, rej) => {
            o.signal?.addEventListener("abort", () => rej(new DOMException("Aborted", "AbortError")))
          }),
      }),
    )
    const run = store.getState().start(BODY)
    store.getState().cancel()
    await run
    assert.equal(store.getState().job.phase, "idle")
    assert.equal(store.getState().jobs.length, 0)
  })

  it("keeps an error until dismissed, and does not save", async () => {
    let saved = 0
    const store = createDownloadJobStore(
      deps({
        request: async () => {
          throw new XrefsApiError("quota", 429, { code: "daily_quota_exceeded", message: "quota" })
        },
        save: () => saved++,
      }),
    )
    await store.getState().start(BODY)
    assert.equal(store.getState().job.phase, "error")
    assert.equal(saved, 0)
    store.getState().dismiss()
    assert.equal(store.getState().job.phase, "idle")
  })
})

describe("remembering jobs", () => {
  it("stores a running job once the server has its id, and forgets it when it is saved", async () => {
    const storage = new MemoryStorage()
    let finish: () => void = () => {}
    const store = createDownloadJobStore(
      deps(
        {
          request: (_b, o) => {
            o.onProgress?.(status({ id: "job1", state: "running" }))
            return new Promise((resolve) => (finish = () => resolve(RESULT)))
          },
        },
        storage,
      ),
    )
    const run = store.getState().start(BODY, "3 genes · 2 annotations")
    const kept = JSON.parse(storage.getItem(JOBS_STORAGE_KEY)!)
    assert.equal(kept[0].downloadId, "job1")
    assert.equal(kept[0].label, "3 genes · 2 annotations")
    finish()
    await run
    assert.equal(storage.getItem(JOBS_STORAGE_KEY), null)
  })

  it("follows a running job after a reload, then offers its file as a link", async () => {
    const storage = new MemoryStorage()
    storage.setItem(
      JOBS_STORAGE_KEY,
      JSON.stringify([{ key: "k", label: "L", body: BODY, createdAt: 1_000_000, downloadId: "job1", ready: null }]),
    )
    let saved = 0
    const store = createDownloadJobStore(deps({ save: () => saved++ }, storage))
    store.getState().resume()
    assert.equal(store.getState().pending, 1)
    await tick()
    await tick()
    const job = store.getState().jobs[0].job
    assert.equal(job.phase, "done")
    assert.equal(job.phase === "done" && job.fileUrl, "https://x/downloads/job1/fasta")
    assert.equal(saved, 0)
    assert.equal(store.getState().ready, 1)
    // The link survives another reload.
    assert.equal(JSON.parse(storage.getItem(JOBS_STORAGE_KEY)!)[0].ready.sequenceCount, 3)
  })

  it("brings back a finished job, drops an expired one, and says when the server lost one", async () => {
    const storage = new MemoryStorage()
    const ready = { filename: "f.fa.gz", sequenceCount: 5, skippedCount: 0, reportUrl: null }
    storage.setItem(
      JOBS_STORAGE_KEY,
      JSON.stringify([
        { key: "a", label: "A", body: BODY, createdAt: 900_000, downloadId: "live", ready: { ...ready, expiresAt: 2000 } },
        { key: "b", label: "B", body: BODY, createdAt: 800_000, downloadId: "old", ready: { ...ready, expiresAt: 500 } },
        { key: "c", label: "C", body: BODY, createdAt: 700_000, downloadId: "gone", ready: { ...ready, expiresAt: 3000 } },
      ]),
    )
    const store = createDownloadJobStore(
      deps(
        {
          status: async (id) => {
            if (id === "gone") throw new XrefsApiError("no", 404, { code: "download_not_found", message: "no" })
            return status({ state: "done" })
          },
        },
        storage,
      ),
    )
    store.getState().resume()
    await tick()
    await tick()
    const byKey = Object.fromEntries(store.getState().jobs.map((j) => [j.key, j.job.phase]))
    assert.deepEqual(byKey, { a: "done", c: "error" })
  })

  it("remembers a job before the server has answered, and sends it again on resume", async () => {
    const storage = new MemoryStorage()
    // The page closed while the server was still counting: no id was ever received.
    const first = createDownloadJobStore(deps({ request: () => new Promise(() => {}) }, storage))
    void first.getState().start(BODY, "slow one")
    assert.equal(JSON.parse(storage.getItem(JOBS_STORAGE_KEY)!)[0].downloadId, null)

    const asked: DownloadBody[] = []
    const second = createDownloadJobStore(
      deps({ submit: async (b) => (asked.push(b), status({ id: "again" })) }, storage),
    )
    second.getState().resume()
    await tick()
    await tick()
    await tick()
    assert.equal(asked.length, 1)
    const rec = second.getState().jobs[0]
    assert.equal(rec.downloadId, "again")
    assert.equal(rec.job.phase, "done")
  })

  it("keeps a failed job across a reload until it is removed", async () => {
    const storage = new MemoryStorage()
    const first = createDownloadJobStore(
      deps(
        {
          request: async () => {
            throw new XrefsApiError("full", 503, { code: "downloads_queue_full", message: "full" })
          },
        },
        storage,
      ),
    )
    await first.getState().start(BODY, "X")
    const second = createDownloadJobStore(deps({}, storage))
    second.getState().resume()
    assert.equal(second.getState().jobs[0].job.phase, "error")
    second.getState().dismiss()
    assert.equal(storage.getItem(JOBS_STORAGE_KEY), null)
  })

  it("ignores broken storage", () => {
    const storage = new MemoryStorage()
    storage.setItem(JOBS_STORAGE_KEY, "{not json")
    const store = createDownloadJobStore(deps({}, storage))
    store.getState().resume()
    assert.equal(store.getState().jobs.length, 0)
  })

  it("runs a failed job again from its saved request", async () => {
    let calls = 0
    const store = createDownloadJobStore(
      deps({
        request: async () => {
          if (++calls === 1) throw new XrefsApiError("busy", 503, { code: "downloads_queue_full", message: "busy" })
          return RESULT
        },
      }),
    )
    await store.getState().start(BODY, "X")
    const key = store.getState().jobs[0].key
    store.getState().rerun(key)
    await tick()
    await tick()
    assert.equal(calls, 2)
    assert.equal(store.getState().job.phase, "done")
  })
})

describe("expiryNote", () => {
  it("says how long the file stays on the server", () => {
    assert.equal(expiryNote(null), "")
    assert.equal(expiryNote(1000 + 40 * 60, 1000 * 1000), "about 40 minutes left on the server")
    assert.equal(expiryNote(1000 + 120 * 60, 1000 * 1000), "about 2 hours left on the server")
    assert.equal(expiryNote(900, 1000 * 1000), "about to be removed from the server")
  })
})

describe("downloads on the user's own NCBI key", () => {
  const KEY = "0123456789abcdef0123456789abcdef0123"
  const asked = { action: "cds" as const, query: { names: ["tp53"] } }

  it("sends the key with the request and never remembers it", async () => {
    const storage = new MemoryStorage()
    let sent: string | null | undefined
    const store = createDownloadJobStore(
      deps({ ncbiKey: () => KEY, request: (_b, o) => ((sent = o.ncbiKey), new Promise(() => {})) }, storage),
    )
    void store.getState().start(asked)
    await tick()
    assert.equal(sent, KEY)
    assert.equal(store.getState().jobs[0].ownKey, true)
    const kept = storage.getItem(JOBS_STORAGE_KEY) ?? ""
    assert.ok(kept.includes('"ownKey":true') && !kept.includes(KEY))
  })

  it("does not resend a keyed request without its key", async () => {
    const storage = new MemoryStorage()
    createDownloadJobStore(deps({ ncbiKey: () => KEY, request: () => new Promise(() => {}) }, storage)).getState().start(asked)
    let submitted = 0
    const later = createDownloadJobStore(deps({ submit: async () => (submitted++, status({ id: "x" })) }, storage))
    later.getState().resume()
    await tick()
    assert.equal(submitted, 0)
    const job = later.getState().jobs[0].job
    assert.ok(job.phase === "error" && job.message.includes("NCBI key"))
  })

  it("does not run a keyed download again without a key", async () => {
    let key: string | null = KEY
    let requests = 0
    const store = createDownloadJobStore(
      deps({
        ncbiKey: () => key,
        request: async () => {
          requests++
          throw new Error("boom")
        },
      }),
    )
    await store.getState().start(asked)
    key = null
    store.getState().rerun(store.getState().jobs[0].key)
    await tick()
    assert.equal(requests, 1)
    const job = store.getState().jobs[0].job
    assert.ok(job.phase === "error" && job.message.includes("NCBI key"))
    key = KEY
    store.getState().rerun(store.getState().jobs[0].key)
    await tick()
    assert.equal(requests, 2)
  })

  it("moves a waiting download to the key when it is asked for again with one", async () => {
    let key: string | null = null
    const submitted: (string | null | undefined)[] = []
    const store = createDownloadJobStore(
      deps({
        ncbiKey: () => key,
        request: (_b, o) => (o.onProgress?.(status({ state: "queued" })), new Promise(() => {})),
        submit: async (_b, k) => (submitted.push(k), status({ state: "queued", own_ncbi_key: true })),
      }),
    )
    void store.getState().start(asked)
    await tick()
    await store.getState().start(asked)
    assert.deepEqual(submitted, [])
    key = KEY
    await store.getState().start(asked)
    assert.deepEqual(submitted, [KEY])
    assert.equal(store.getState().jobs.length, 1)
    assert.equal(store.getState().jobs[0].ownKey, true)
  })

  it("says so when the key added to a waiting download could not be used", async () => {
    for (const submit of [async () => { throw new Error("down") }, async () => status({ state: "queued" })]) {
      let key: string | null = null
      const store = createDownloadJobStore(
        deps({ ncbiKey: () => key, request: (_b, o) => (o.onProgress?.(status({ state: "queued" })), new Promise(() => {})), submit }),
      )
      void store.getState().start(asked)
      await tick()
      key = KEY
      await store.getState().start(asked)
      assert.equal(store.getState().jobs[0].ownKey, false)
      assert.match(store.getState().jobs[0].keyNote ?? "", /NCBI key/)
    }
  })
  it("drops the key note once the download is no longer queued", async () => {
    let key: string | null = null
    let progress: ((s: DownloadStatus) => void) | undefined
    let finish: (() => void) | undefined
    const store = createDownloadJobStore(
      deps({
        ncbiKey: () => key,
        request: (_b, o) => {
          progress = o.onProgress
          o.onProgress?.(status({ state: "queued" }))
          return new Promise((_, reject) => (finish = () => reject(new Error("boom"))))
        },
        submit: async () => status({ state: "queued" }),
      }),
    )
    void store.getState().start(asked)
    await tick()
    key = KEY
    await store.getState().start(asked)
    assert.ok(store.getState().jobs[0].keyNote)
    progress?.(status({ state: "queued" }))
    assert.ok(store.getState().jobs[0].keyNote, "still queued: the note stays")
    progress?.(status({ state: "running" }))
    assert.equal(store.getState().jobs[0].keyNote, undefined)
    finish?.()
  })
})

describe("isJustStarted", () => {
  it("is true for the first seconds after Start, then false", () => {
    assert.equal(isJustStarted(1000, 1000), true)
    assert.equal(isJustStarted(1000, 1000 + JUST_STARTED_MS - 1), true)
    assert.equal(isJustStarted(1000, 1000 + JUST_STARTED_MS), false)
  })
})
