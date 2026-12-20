import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import {
  cancelDownload,
  estimateDownload,
  getDownloadQuota,
  requestDownload,
  XrefsApiError,
} from "./xrefs"
import {
  downloadErrorMessage,
  ncbiNotice,
} from "@/lib/genes/sequences-download"
import type { DownloadStatus } from "./xrefs-types"
import {
  getFetchCalls,
  mockBlobResponse,
  mockJsonResponse,
  uninstallFetchMock,
  withFetchHandler,
} from "@/lib/test/mock-fetch"

afterEach(() => {
  uninstallFetchMock()
})

function status(state: string, extra: Partial<DownloadStatus> = {}): DownloadStatus {
  return {
    id: "d1d1d1d1d1d1d1d1d1d1",
    output: "fasta",
    state: state as DownloadStatus["state"],
    created_at: 1,
    queue_position: null,
    progress: { genes_done: 0, genes_total: 80 },
    n_sequences: null,
    n_genes: null,
    n_skipped: null,
    reasons: null,
    size_bytes: null,
    data_version: "v1",
    error: null,
    links: { self: "http://x/downloads/d1d1d1d1d1d1d1d1d1d1" },
    ...extra,
  }
}

const BODY = { action: "cds" as const, loci: [{ locus_ref: "a:1" }] }

describe("requestDownload", () => {
  it("queues, polls until done, then fetches the gzipped FASTA", async () => {
    let polls = 0
    withFetchHandler((url, init) => {
      if (init?.method === "POST") {
        assert.match(url, /\/downloads$/)
        return mockJsonResponse(status("queued", { queue_position: 2 }), { status: 202 })
      }
      if (url.endsWith("/fasta")) {
        return mockBlobResponse(new Blob(["gz"]), {
          headers: {
            "X-Sequence-Count": "80",
            "X-Skipped-Count": "3",
            "Content-Disposition": 'attachment; filename="annotrieve-d1d1d1d1.fa.gz"',
          },
        })
      }
      polls += 1
      return mockJsonResponse(
        polls < 2
          ? status("running", { progress: { genes_done: 40, genes_total: 80 } })
          : status("done", {
              progress: { genes_done: 80, genes_total: 80 },
              links: { self: "s", fasta: "f", report: "r" },
            }),
      )
    })
    const seen: string[] = []
    const out = await requestDownload(BODY, {
      pollMs: 1,
      onProgress: (s) => seen.push(`${s.state}:${s.progress.genes_done}`),
    })
    assert.deepEqual(seen, ["queued:0", "running:40", "done:80"])
    assert.equal(out.sequenceCount, 80)
    assert.equal(out.skippedCount, 3)
    assert.equal(out.filename, "annotrieve-d1d1d1d1.fa.gz")
    assert.equal(out.downloadId, "d1d1d1d1d1d1d1d1d1d1")
    assert.match(out.reportUrl ?? "", /\/downloads\/d1d1d1d1d1d1d1d1d1d1\/report$/)
    assert.deepEqual(JSON.parse(String(getFetchCalls()[0]!.body)), BODY)
  })

  it("goes straight to the file when the same request is already done (200)", async () => {
    withFetchHandler((url, init) => {
      if (init?.method === "POST") {
        return mockJsonResponse(status("done", { n_sequences: 5, n_skipped: 0, links: { self: "s", fasta: "f" } }))
      }
      assert.match(url, /\/fasta$/)
      return mockBlobResponse(new Blob(["gz"]), { headers: { "X-Sequence-Count": "5" } })
    })
    const out = await requestDownload(BODY, { pollMs: 1 })
    assert.equal(out.sequenceCount, 5)
    assert.equal(out.reportUrl, null)
    assert.equal(out.filename, "annotrieve-d1d1d1d1.fa.gz")
  })

  it("throws the server's error when the download fails", async () => {
    withFetchHandler((_url, init) =>
      init?.method === "POST"
        ? mockJsonResponse(status("running"), { status: 202 })
        : mockJsonResponse(
            status("failed", { error: { code: "ncbi_error", message: "NCBI unavailable", status: 502 } }),
          ),
    )
    await assert.rejects(
      () => requestDownload(BODY, { pollMs: 1 }),
      (err: unknown) =>
        err instanceof XrefsApiError && err.message === "NCBI unavailable" && err.status === 502,
    )
  })

  it("exposes the quota refusal with Retry-After", async () => {
    withFetchHandler(() =>
      mockJsonResponse(
        { detail: { code: "daily_quota_exceeded", message: "at most 10 new downloads" } },
        { status: 429, headers: { "Retry-After": "7200" } },
      ),
    )
    await assert.rejects(
      () => requestDownload(BODY),
      (err: unknown) => {
        assert.ok(err instanceof XrefsApiError)
        assert.equal(err.code, "daily_quota_exceeded")
        assert.equal(err.retryAfter, 7200)
        assert.match(downloadErrorMessage(err), /next one is free in about 2 hours/)
        return true
      },
    )
  })

  it("says NCBI is down, not that the server is busy, when a new download is refused", async () => {
    const ncbi = { status: "down", reason: "timeout", retry_after_s: 120, affects: ["downloads"] }
    withFetchHandler(() =>
      mockJsonResponse(
        { detail: { code: "ncbi_unavailable", message: "NCBI is down", ncbi } },
        { status: 503, headers: { "Retry-After": "120" } },
      ),
    )
    await assert.rejects(
      () => requestDownload(BODY),
      (err: unknown) => {
        const text = downloadErrorMessage(err)
        assert.match(text, /NCBI is not answering, so new FASTA downloads are paused/)
        assert.match(text, /Try again in about 2 minutes/)
        assert.doesNotMatch(text, /busy/)
        return true
      },
    )
  })

  it("shows a banner only for down and degraded, and keeps the server's own limits mild", () => {
    assert.equal(ncbiNotice({ status: "ok" }), null)
    assert.equal(ncbiNotice({ status: "unknown" }), null)
    assert.equal(ncbiNotice(null), null)
    assert.equal(ncbiNotice(undefined), null)
    const down = ncbiNotice({ status: "down", retry_after_s: 10 })
    assert.equal(down?.level, "down")
    assert.doesNotMatch(down!.text, /Try again in/)
    assert.equal(ncbiNotice({ status: "degraded", reason: "rate_limited" })?.level, "degraded")
    assert.match(ncbiNotice({ status: "degraded", reason: "rate_limited" })!.text, /limiting this server's requests/)
    assert.match(ncbiNotice({ status: "degraded", reason: "api_key_rejected" })!.text, /not accepting the server's key/)
    assert.match(ncbiNotice({ status: "degraded", reason: "timeout" })!.text, /slow or returning errors/)
  })

  it("cancels the download on the server when aborted while waiting", async () => {
    const ctrl = new AbortController()
    withFetchHandler((_url, init) => {
      if (init?.method === "POST") return mockJsonResponse(status("queued", { queue_position: 3 }), { status: 202 })
      if (init?.method === "DELETE") return new Response(null, { status: 204 })
      return mockJsonResponse(status("queued", { queue_position: 3 }))
    })
    await assert.rejects(
      () =>
        requestDownload(BODY, {
          pollMs: 5,
          signal: ctrl.signal,
          onProgress: () => ctrl.abort(),
        }),
      (err: unknown) => (err as { name?: string }).name === "AbortError",
    )
    await new Promise((r) => setTimeout(r, 10))
    const del = getFetchCalls().find((c) => c.method === "DELETE")
    assert.ok(del, "DELETE sent")
    assert.match(del.url, /\/downloads\/d1d1d1d1d1d1d1d1d1d1$/)
  })
})

describe("downloads helpers", () => {
  it("estimateDownload posts to ?dry_run=true", async () => {
    withFetchHandler(() => mockJsonResponse({ n_genes: 3, over_limit: false }))
    await estimateDownload({ action: "cds", query: { names: ["tp53"] } })
    const call = getFetchCalls()[0]!
    assert.equal(call.method, "POST")
    assert.match(call.url, /\/downloads\?dry_run=true$/)
  })

  it("getDownloadQuota and cancelDownload use the documented routes", async () => {
    withFetchHandler((_url, init) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : mockJsonResponse({ limit: 10, used: 1, remaining: 9 }),
    )
    const q = await getDownloadQuota()
    assert.equal(q.remaining, 9)
    await cancelDownload("abc")
    const calls = getFetchCalls()
    assert.match(calls[0]!.url, /\/downloads\/quota$/)
    assert.equal(calls[1]!.method, "DELETE")
  })
})
