import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { postSequences, XrefsApiError } from "./xrefs"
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

describe("postSequences", () => {
  it("POSTs JSON and returns a FASTA blob with metadata", async () => {
    const fasta = ">tx1\nATGC\n"
    withFetchHandler(() =>
      mockBlobResponse(new Blob([fasta], { type: "text/x-fasta" }), {
        headers: {
          "Content-Type": "text/x-fasta",
          "X-Sequence-Count": "1",
          "X-Skipped-Count": "2",
          "X-Result-Id": "abc123",
          "Content-Disposition": 'attachment; filename="seqs.fa"',
        },
      }),
    )

    const result = await postSequences({
      action: "cds",
      loci: [{ locus_ref: "ann-1:7", transcript_id: "tx1" }],
      buffer_bp: 0,
      include_exon_coords: false,
    })

    assert.equal(result.sequenceCount, 1)
    assert.equal(result.skippedCount, 2)
    assert.equal(result.resultId, "abc123")
    assert.equal(result.filename, "seqs.fa")
    assert.equal(await result.blob.text(), fasta)

    const call = getFetchCalls()[0]!
    assert.equal(call.method, "POST")
    assert.match(call.url, /\/sequences$/)
    assert.deepEqual(JSON.parse(String(call.body)), {
      action: "cds",
      loci: [{ locus_ref: "ann-1:7", transcript_id: "tx1" }],
      buffer_bp: 0,
      include_exon_coords: false,
    })
  })

  it("throws XrefsApiError on failure", async () => {
    withFetchHandler(() =>
      mockJsonResponse(
        { detail: { code: "missing_fasta", message: "Genome FASTA missing" } },
        { status: 404 },
      ),
    )

    await assert.rejects(
      () =>
        postSequences({
          action: "transcript",
          loci: [{ locus_ref: "ann-1:1", transcript_id: "tx1" }],
        }),
      (err: unknown) => {
        assert.ok(err instanceof XrefsApiError)
        assert.equal(err.message, "Genome FASTA missing")
        assert.equal(err.status, 404)
        return true
      },
    )
  })

  it("polls a 202 job until done, then downloads the result", async () => {
    const job = (state: string, done: number) => ({
      job_id: "r1",
      result_id: "r1",
      status_url: "http://x/sequence-jobs/r1",
      result_url: "http://x/sequences/results/r1",
      manifest_url: "http://x/sequences/results/r1/manifest.tsv",
      state,
      done,
      total: 80,
    })
    let polls = 0
    withFetchHandler((url, init) => {
      if (init?.method === "POST") return mockJsonResponse(job("queued", 0), { status: 202 })
      if (url.endsWith("/sequence-jobs/r1")) {
        polls += 1
        return mockJsonResponse(job(polls < 2 ? "running" : "done", polls < 2 ? 40 : 80))
      }
      assert.match(url, /\/sequences\/results\/r1$/)
      return mockBlobResponse(new Blob([">a\nA\n"]), {
        headers: { "X-Sequence-Count": "80", "X-Skipped-Count": "0" },
      })
    })
    const seen: number[] = []
    const result = await postSequences(
      { action: "cds", loci: [{ locus_ref: "a:1" }] },
      { pollMs: 1, onProgress: (j) => seen.push(j.done ?? 0) },
    )
    assert.equal(result.sequenceCount, 80)
    assert.deepEqual(seen, [0, 40, 80])
  })

  it("throws when the job fails", async () => {
    withFetchHandler((_url, init) =>
      init?.method === "POST"
        ? mockJsonResponse(
            { job_id: "r2", result_id: "r2", status_url: "", result_url: "", manifest_url: "", state: "running" },
            { status: 202 },
          )
        : mockJsonResponse({
            job_id: "r2", result_id: "r2", status_url: "", result_url: "", manifest_url: "",
            state: "failed", error: { code: "ncbi_error", message: "NCBI unavailable" },
          }),
    )
    await assert.rejects(
      () => postSequences({ action: "cds", loci: [{ locus_ref: "a:1" }] }, { pollMs: 1 }),
      (err: unknown) => err instanceof XrefsApiError && err.message === "NCBI unavailable",
    )
  })

  it("exposes Retry-After on a 429", async () => {
    withFetchHandler(() =>
      mockJsonResponse(
        { detail: { code: "export_rate_limited", message: "slow down" } },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    )
    await assert.rejects(
      () => postSequences({ action: "cds", loci: [{ locus_ref: "a:1" }] }),
      (err: unknown) =>
        err instanceof XrefsApiError && err.retryAfter === 30 && err.code === "export_rate_limited",
    )
  })
})
