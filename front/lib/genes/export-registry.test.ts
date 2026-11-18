import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import { useExportRegistry } from "@/lib/genes/export-registry"
import { annotationsTsv } from "@/lib/genes/annotations-export"
import { GENES_TSV_DOWNLOAD_CAP } from "@/lib/genes/ui"

beforeEach(() => useExportRegistry.setState({ exports: {} }))

describe("export registry", () => {
  it("registers and clears an export by id", () => {
    const { set, clear } = useExportRegistry.getState()
    set("heatmap", { formats: ["svg"], run: () => {} })
    assert.deepEqual(Object.keys(useExportRegistry.getState().exports), ["heatmap"])
    clear("heatmap")
    assert.deepEqual(useExportRegistry.getState().exports, {})
    clear("heatmap") // clearing twice is harmless
  })
})

describe("annotationsTsv", () => {
  const ann = (i: number) => ({
    k: 1,
    row: {
      annotationId: `a${i}`, taxid: 9606, source: 1, matchedTerms: [0],
      releaseDate: null, assemblyName: null,
    },
  })

  it("caps the rows and says so", () => {
    const annotations = Array.from({ length: GENES_TSV_DOWNLOAD_CAP + 3 }, (_, i) => ann(i))
    const adapter = { terms: [{ input: "TP53", name: "tp53", namespaces: ["symbol"], n_hits: 1 }] }
    const out = annotationsTsv({ annotations } as never, adapter as never)
    assert.equal(out.rows, GENES_TSV_DOWNLOAD_CAP)
    assert.equal(out.truncated, true)
    assert.equal(out.tsv.split("\n")[0]!.startsWith("annotation_id"), true)
  })
})
