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
          "Content-Disposition": 'attachment; filename="seqs.fa"',
        },
      }),
    )

    const result = await postSequences({
      action: "cds",
      items: [
        {
          annotation_id: "ann-1",
          local_id: 7,
          transcript_id: "tx1",
        },
      ],
      buffer_bp: 0,
      include_exon_coords: false,
    })

    assert.equal(result.sequenceCount, 1)
    assert.equal(result.filename, "seqs.fa")
    assert.equal(await result.blob.text(), fasta)

    const call = getFetchCalls()[0]!
    assert.equal(call.method, "POST")
    assert.match(call.url, /\/sequences$/)
    assert.deepEqual(JSON.parse(String(call.body)), {
      action: "cds",
      items: [
        {
          annotation_id: "ann-1",
          local_id: 7,
          transcript_id: "tx1",
        },
      ],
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
          items: [
            {
              annotation_id: "ann-1",
              local_id: 1,
              transcript_id: "tx1",
            },
          ],
        }),
      (err: unknown) => {
        assert.ok(err instanceof XrefsApiError)
        assert.equal(err.message, "Genome FASTA missing")
        assert.equal(err.status, 404)
        return true
      },
    )
  })
})
